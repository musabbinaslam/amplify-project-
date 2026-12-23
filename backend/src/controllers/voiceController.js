const twilio = require('twilio');
const { VoiceGrant, TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET, TWILIO_TWIML_APP_SID } = require('../config/twilio');
const { VoiceResponse } = twilio.twiml;
const agentManager = require('../services/agentManager');
const callLogService = require('../services/callLogService');
const callContestService = require('../services/callContestService');
const contestProofStorage = require('../services/contestProofStorage');
const { getUserDoc } = require('../services/userDataService');
const phoneRouteService = require('../services/phoneRouteService');
const { normalizeCallerState } = require('../utils/phoneUtils');
const { dispatchQaAudioReviewJob } = require('../queues/qaQueue');
const { parseRecordingSid, recordingMp3Url } = require('../utils/recordingSid');
const twilioClientObj = require('../config/twilio').twilioClient;
const { redisClient } = require('../config/redis');
const { isCampaignPaused, notifyAgent } = require('../services/notificationService');
const socketRegistry = require('../sockets/socketRegistry');
const { normalizeAgencyId, isAgencyAdminRole } = require('../utils/tenancy');
const integrationService = require('../services/integrationService');
const callTrace = require('../services/callTraceService');
const { isAcaTransferCampaign } = require('../config/pricing');
const { pushCredentialSidFor, dialTimeoutForAgent } = require('../utils/mobileApp');

/** Absolute URL for Twilio webhooks (relative URLs break statusCallback on some hosts). */
function voiceWebhookUrl(req, pathWithQuery) {
    const configured = String(process.env.VOICE_WEBHOOK_BASE_URL || process.env.API_BASE_URL || '').trim().replace(/\/$/, '');
    if (configured) return `${configured}${pathWithQuery.startsWith('/') ? pathWithQuery : `/${pathWithQuery}`}`;
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    return `${proto}://${host}${pathWithQuery.startsWith('/') ? pathWithQuery : `/${pathWithQuery}`}`;
}

exports.generateToken = (req, res) => {
    const { identity } = req.body;

    if (!identity) {
        return res.status(400).json({ error: 'identity is required' });
    }
    const normalizedIdentity = String(identity).trim();
    if (!/^[a-zA-Z0-9:_-]{3,128}$/.test(normalizedIdentity)) {
        return res.status(400).json({ error: 'identity format is invalid' });
    }
    if (req.user?.uid && normalizedIdentity !== req.user.uid) {
        return res.status(403).json({ error: 'identity must match authenticated user' });
    }

    // Create an access token
    const token = new twilio.jwt.AccessToken(
        TWILIO_ACCOUNT_SID,
        TWILIO_API_KEY_SID,
        TWILIO_API_KEY_SECRET,
        { identity: normalizedIdentity }
    );

    // The native app receives calls by push, so its token must carry the Twilio
    // push credential for its platform. The web dialer sends no platform.
    const platform = String(req.body.platform || '').trim().toLowerCase();
    let pushCredentialSid = null;
    if (platform === 'ios' || platform === 'android') {
        pushCredentialSid = pushCredentialSidFor(platform);
        if (!pushCredentialSid) {
            return res.status(503).json({
                error: 'Calling in the mobile app is not set up on the server yet.',
                code: 'PUSH_NOT_CONFIGURED',
            });
        }
    } else if (platform) {
        return res.status(400).json({ error: 'platform must be ios or android' });
    }

    // Grant access to Voice using our TwiML App
    const voiceGrant = new VoiceGrant({
        outgoingApplicationSid: TWILIO_TWIML_APP_SID,
        incomingAllow: true, // Critical: Allows React to RECEIVE calls
        ...(pushCredentialSid ? { pushCredentialSid } : {}),
    });

    token.addGrant(voiceGrant);

    // Serialize the token to a JWT string
    res.json({ token: token.toJwt(), identity: normalizedIdentity });
};

exports.handleIncomingCall = async (req, res) => {
    // Safety timeout — if routing logic takes > 10s, respond immediately with a
    // pause+redirect so Twilio never hits its 15s webhook timeout and retries.
    // Without this, slow Redis/Firestore under load causes the 41-retry storms.
    let responded = false;
    const safetyTimer = setTimeout(() => {
        if (!responded) {
            responded = true;
            console.warn(`[Router] ⚠️  Routing safety timeout fired for ${req.body?.From} — sending pause+redirect to prevent Twilio retry`);
            const fallback = new VoiceResponse();
            fallback.pause({ length: 2 });
            fallback.redirect({ method: 'POST' }, voiceWebhookUrl(req, req.originalUrl));
            res.set('Content-Type', 'text/xml');
            res.send(fallback.toString());
        }
    }, 10000);

    const twiml = new VoiceResponse();

    const fromNumber = (req.body && req.body.From) || 'Unknown Caller';
    let callerState = normalizeCallerState(req.body?.FromState, fromNumber);
    const queryCampaign = req.query && req.query.campaign;
    const bodyCampaign = req.body && req.body.campaign;
    let campaign = queryCampaign || bodyCampaign;
    const toNumber = req.body && req.body.To;
    let routeAgencyId = normalizeAgencyId(req.query?.agencyId);
    // retryCount tracks how many re-routing attempts have been made for this call.
    // Passed as a query param from the Redirect TwiML in handleCallCompleted.
    const retryCount = Math.min(Number(req.query.retryCount || 0), 5);


    if (!campaign && toNumber) {
        try {
            const mapped = await phoneRouteService.getRouteByToNumber(toNumber);
            if (mapped) {
                campaign = mapped.campaignId;
                routeAgencyId = mapped.agencyId;
            }
        } catch (e) {
            console.warn('[Twilio Webhook] phone route lookup failed:', e.message);
        }
    }
    if (!campaign) campaign = 'fe_inbounds_short';

    console.log(`[Twilio Webhook] 🔔 Incoming call from: ${fromNumber} | Guaranteed Area Code State Lookup: ${callerState || 'Unknown'} | To: ${toNumber}`);
    console.log(`[Twilio Webhook] 🎯 Resolved Campaign: ${campaign} | Agency: ${routeAgencyId || 'platform'}`);
    callTrace.trace({
      type: 'incoming',
      phone: fromNumber,
      state: callerState,
      to: toNumber,
      campaignId: campaign,
      agencyId: routeAgencyId || 'platform',
      callSid: req.body?.CallSid || null,
    });
    callTrace.trace({
      type: 'campaign_resolved',
      phone: fromNumber,
      state: callerState,
      to: toNumber,
      campaignId: campaign,
      agencyId: routeAgencyId || 'platform',
      callSid: req.body?.CallSid || null,
    });

    try {
        if (await isCampaignPaused(campaign)) {
            console.warn(`[Router] Campaign "${campaign}" is paused — rejecting inbound route`);
            twiml.say('This campaign is temporarily paused. Please try again shortly.');
            twiml.hangup();
            clearTimeout(safetyTimer);
            responded = true;
            res.set('Content-Type', 'text/xml');
            res.send(twiml.toString());
            return;
        }
        const parentCallSid = req.body?.CallSid || req.body?.CallSidInbound || '';

        // ── Two-Phase Confirmation: check for a pre-existing reservation ──────────
        // If Ringba hit /api/public/confirm before dialing, an agent is already
        // atomically locked and stored under the caller's phone number. Consume that
        // reservation first so we don't run findAndLockAvailableAgent on an agent
        // that's no longer in the pool (they were ZREM'd at confirm time).
        let available = null;
        const reservation = await agentManager.consumeReservation(fromNumber);

        if (reservation) {
            // Agent was pre-locked at confirmation — fetch their current data
            const rawAgentStr = await redisClient.hGet('agents:data', reservation.agentId);
            if (rawAgentStr) {
                try {
                    available = { id: reservation.agentId, ...JSON.parse(rawAgentStr) };
                    console.log(`[Router] 🎯 Using pre-confirmed reservation → agent ${reservation.agentId}`);
                } catch {
                    // Malformed data — fall through to normal routing
                    console.warn(`[Router] ⚠️  Reservation agent data parse failed for ${reservation.agentId} — falling back`);
                }
            } else {
                console.warn(`[Router] ⚠️  Reserved agent ${reservation.agentId} has no data — falling back`);
            }
        }

        // ── Fallback: no reservation, run normal atomic routing ───────────────────
        if (!available) {
            available = await agentManager.findAndLockAvailableAgent(campaign, callerState, parentCallSid, {
                agencyId: routeAgencyId,
            });
        }

        if (available) {
            // Stay RINGING until the browser receives the Twilio leg (agent:call_incoming).
            // Marking IN_CALL/busy before dial caused ghosts when 2+ agents were online.
            await agentManager.markAgentDialing(available.id, {
                callSid: parentCallSid,
                from: fromNumber,
                to: toNumber,
                campaignId: campaign,
                agencyId: routeAgencyId,
                startedAt: new Date().toISOString(),
                retryCount,
            });
            callTrace.setLiveSoon(fromNumber, {
                agentId: available.id,
                callSid: parentCallSid,
                campaignId: campaign,
                to: toNumber,
                startedAt: new Date().toISOString(),
            });
            callTrace.trace({
                type: 'active_snapshot',
                phone: fromNumber,
                to: toNumber,
                campaignId: campaign,
                agencyId: routeAgencyId || 'platform',
                agentId: available.id,
                callSid: parentCallSid,
                state: callerState,
            });
            if (parentCallSid) {
                await agentManager.releaseStaleRingingForCall(parentCallSid, available.id);
            }
            const dialStatusQs = new URLSearchParams({
                campaign: String(campaign),
                agentId: String(available.id),
                retryCount: String(retryCount),
                parentCallSid: String(parentCallSid),
            });
            const completedQs = new URLSearchParams({
                campaign: String(campaign),
                agentId: String(available.id),
                retryCount: String(retryCount),
            });

            const recordingQs = new URLSearchParams({
                campaign: String(campaign),
                agentId: String(available.id),
                parentCallSid: String(parentCallSid || ''),
            });
            const recordingCallbackUrl = voiceWebhookUrl(req, `/api/voice/recording-complete?${recordingQs.toString()}`);

            if (isAcaTransferCampaign(campaign)) {
                // ── ACA Transfers: Conference-From-Start Routing ──
                const confName = `aca_conf_${parentCallSid}`;

                const dial = twiml.dial({
                    action: voiceWebhookUrl(req, `/api/voice/call-completed?${completedQs.toString()}`),
                    method: 'POST',
                    record: 'record-from-start',
                    recordingStatusCallback: recordingCallbackUrl,
                    recordingStatusCallbackEvent: 'completed',
                    recordingStatusCallbackMethod: 'POST',
                });
                dial.conference({
                    startConferenceOnEnter: false,
                    endConferenceOnExit: true, // Caller hangup ends the conference
                    waitUrl: 'http://twimlets.com/holdmusic?Bucket=com.twilio.music.classical',
                    beep: false,
                    record: 'record-from-start',
                    recordingStatusCallback: recordingCallbackUrl,
                    recordingStatusCallbackEvent: 'completed',
                    recordingStatusCallbackMethod: 'POST',
                }, confName);

                // Store conference mapping so transfer API can find it
                await redisClient.setEx(`aca:conf:${available.id}`, 3600, confName);

                const fromNum = process.env.TWILIO_ACA_PHONE_NUMBER || process.env.TWILIO_PHONE_NUMBER || '+10000000000';
                dialStatusQs.set('isOutboundAgent', 'true'); // Flag to handle retries on REST failure

                twilioClientObj.calls.create({
                    to: `client:${available.id}`,
                    from: fromNum,
                    timeout: dialTimeoutForAgent(available),
                    statusCallback: voiceWebhookUrl(req, `/api/voice/dial-status?${dialStatusQs.toString()}`),
                    statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed'],
                    statusCallbackMethod: 'POST',
                    twiml: `<Response><Dial><Conference startConferenceOnEnter="true" endConferenceOnExit="false" beep="false">${confName}</Conference></Dial></Response>`
                }).catch(err => console.error('[Twilio] Failed to dial agent for ACA conference:', err.message));

            } else {
                // ── All other campaigns: Direct Client Dial ──
                const dial = twiml.dial({
                    action: voiceWebhookUrl(req, `/api/voice/call-completed?${completedQs.toString()}`),
                    method: 'POST',
                    timeout: dialTimeoutForAgent(available),
                    answerOnBridge: true,
                    record: 'record-from-answer',
                    recordingStatusCallback: recordingCallbackUrl,
                    recordingStatusCallbackEvent: 'completed',
                    recordingStatusCallbackMethod: 'POST',
                });

                dial.client({
                    statusCallback: voiceWebhookUrl(req, `/api/voice/dial-status?${dialStatusQs.toString()}`),
                    statusCallbackEvent: 'initiated ringing answered completed',
                    statusCallbackMethod: 'POST',
                }, available.id);
            }
        } else {
            const waitCount = Number(req.query.waitCount || 0);
            const MAX_QUEUE_WAIT_ATTEMPTS = Number(process.env.CALL_QUEUE_MAX_ATTEMPTS || 12);

            if (waitCount < MAX_QUEUE_WAIT_ATTEMPTS) {
                const callQueueService = require('../services/callQueueService');
                if (parentCallSid) {
                    await callQueueService.enqueueCall(parentCallSid, {
                        campaignId: campaign,
                        agencyId: routeAgencyId,
                        callerState: callerState,
                    });
                }
                twiml.pause({ length: 5 });
                const waitQs = new URLSearchParams({
                    campaign: String(campaign),
                    waitCount: String(waitCount + 1),
                });
                if (routeAgencyId) waitQs.set('agencyId', String(routeAgencyId));
                twiml.redirect({ method: 'POST' }, voiceWebhookUrl(req, `/api/voice/incoming-call?${waitQs.toString()}`));
            } else {
                twiml.reject({ reason: 'busy' });
            }
        }
    } catch (error) {
        console.error('Routing Error:', error);
        twiml.say('An error occurred in the routing logic.');
        twiml.hangup();
    }

    clearTimeout(safetyTimer);
    if (!responded) {
        responded = true;
        res.set('Content-Type', 'text/xml');
        res.send(twiml.toString());
    }
};

/**
 * Twilio Dial statusCallback — promotes agent to IN_CALL when the client leg is answered.
 * Without this, agents stay in Redis RINGING if the browser socket never emits call_incoming.
 */
exports.handleDialStatus = async (req, res) => {
    const { campaign, agentId } = req.query;
    const event = String(req.body.StatusCallbackEvent || '').toLowerCase();
    const callStatus = String(req.body.CallStatus || '').toLowerCase();
    const callSid = String(req.body.CallSid || req.query.parentCallSid || '').trim();

    if (!agentId) {
        return res.sendStatus(200);
    }

    const parentSid = String(req.query.parentCallSid || callSid || '').trim();
    const ownerId = parentSid
        ? await agentManager.resolveCallOwner(parentSid, agentId)
        : agentId;

    console.log(
        `[Twilio] Dial status: agent=${agentId} owner=${ownerId || 'n/a'} event=${event || 'n/a'} callStatus=${callStatus || 'n/a'} sid=${callSid || 'n/a'}`,
    );

    if (parentSid && ownerId && ownerId !== agentId) {
        console.warn(`[Twilio] Dial status ignored for ${agentId} — call:route owner is ${ownerId}`);
        return res.sendStatus(200);
    }

    if (parentSid && !(await agentManager.wasDialedForCall(agentId, parentSid))) {
        console.warn(`[Twilio] Dial status ignored for ${agentId} — not dialed for ${parentSid}`);
        return res.sendStatus(200);
    }

    try {
        if (event === 'ringing' || callStatus === 'ringing') {
            await agentManager.setAgentRinging(agentId);
        }

        const isAnswered =
            (event === 'answered' || callStatus === 'answered' || callStatus === 'in-progress') &&
            event !== 'ringing' && event !== 'initiated';

        if (isAnswered) {
            await agentManager.confirmCallDelivered(agentId, {
                callSid,
                parentCallSid: parentSid !== callSid ? parentSid : null,
                from: req.body.From,
                to: req.body.To,
                campaignId: campaign,
            });
        } else {
            const terminal =
                ['completed', 'busy', 'no-answer', 'failed', 'canceled', 'cancelled'].includes(event) ||
                ['completed', 'busy', 'no-answer', 'failed', 'canceled', 'cancelled'].includes(callStatus);
            if (terminal) {
                const active = await agentManager.getActiveCall(agentId);
                if (!active) {
                    // Before releasing, check if the agent is in WRAP_UP (filling disposition).
                    // This happens when a call was routed to them during the race window and
                    // their device rejected it as 'busy'. Releasing them would put them back
                    // into the routing pool mid-disposition and cause an infinite re-route loop.
                    const agentState = await agentManager.getAgentState(agentId);
                    if (agentState?.status === 'WRAP_UP') {
                        console.log(`[Twilio] Dial status ${event || callStatus} ignored for WRAP_UP agent ${agentId} — keeping in WRAP_UP`);
                        return res.sendStatus(200);
                    }

                    await agentManager.clearActiveCall(agentId);
                    await agentManager.releaseAgent(agentId, agentState?.sessionId || null);
                    console.log(`[Twilio] Dial status released agent ${agentId} (${event || callStatus}) — never bridged`);

                    // Mark this agent as having rejected/missed this specific call.
                    // This prevents the router from immediately dialing them again on the next retry.
                    if (parentSid) {
                        await agentManager.markAgentRejectedCall(agentId, parentSid);
                    }

                    // If this was an ACA outbound agent leg that failed, hang up the waiting caller
                    if (req.query.isOutboundAgent === 'true' && parentSid) {
                        await twilioClientObj.calls(parentSid).update({
                            twiml: '<Response><Say>The agent is currently unavailable. Please try again later.</Say><Hangup/></Response>'
                        }).catch(err => console.warn('[Router] Failed to hangup parent call for ACA:', err.message));
                    }
                } else {
                    // Agent was IN_CALL but their leg terminated (they clicked End Call or hung up).
                    // For ACA: directly kill the customer's call so they aren't left in the conference.
                    // For other campaigns: the customer leg ends naturally when the agent disconnects.
                    console.log(`[Twilio] Agent ${agentId} leg terminated (${event || callStatus}). Moving to wrap-up.`);

                    const customerSid = active.parentCallSid || parentSid;
                    console.log(`[Twilio] DEBUG kill check: customerSid=${customerSid}, campaign=${campaign}, active=`, JSON.stringify(active));
                    callTrace.trace({
                        type: 'active_snapshot',
                        phone: active.from,
                        to: active.to,
                        campaignId: campaign || active.campaignId,
                        agentId,
                        callSid: customerSid || active.callSid,
                        detail: 'leg_ended',
                    });
                    callTrace.trace({
                        type: 'agent_leg_ended',
                        phone: active.from,
                        to: active.to,
                        campaignId: campaign || active.campaignId,
                        agentId,
                        callSid: customerSid || active.callSid,
                        detail: String(event || callStatus || 'completed'),
                    });
                    if (customerSid && customerSid !== callSid && isAcaTransferCampaign(campaign)) {
                        console.log(`[Twilio] Auto-killing ACA customer call ${customerSid} after agent disconnect.`);
                        await twilioClientObj.calls(customerSid).update({ status: 'completed' })
                            .then(() => console.log(`[Twilio] ✅ ACA customer call ${customerSid} terminated.`))
                            .catch(err => console.warn(`[Twilio] Could not kill ACA customer call ${customerSid}:`, err.message));
                    }

                    await agentManager.setAgentWrapUp(agentId);
                }
            }
        }
    } catch (err) {
        console.warn('[Twilio] handleDialStatus:', err.message);
    }

    return res.sendStatus(200);
};

/**
 * Handle call completion metadata from Twilio.
 *
 * DialCallStatus values from Twilio (Dial action callback):
 *   'completed'  → dialed party connected and the dial ended normally
 *   'answered'   → seen on ACA conference teardown after we force-complete the
 *                  parent call; NOT a miss when the agent already bridged
 *   'busy'       → agent rejected the call via .reject()
 *   'no-answer'  → agent didn't pick up within the timeout
 *   'cancel'     → caller hung up before agent answered
 *   'failed'     → Twilio could not reach the client endpoint
 */
exports.handleCallCompleted = async (req, res) => {
    const { campaign, agentId } = req.query;
    // retryCount: number of re-routing attempts already made for this call leg
    const retryCount = Math.min(Number(req.query.retryCount || 0), 5);
    const { From, To, DialCallDuration, DialCallStatus, DialCallSid, CallSid, FromState, RecordingUrl } = req.body;

    // ── Missed Call Handling ────────────────────────────────────────────────
    // If the agent dial failed, wasn't answered, or agent rejected the call,
    // we must kick them offline. We no longer re-route the call; it will naturally drop.
    const MISSED_DIAL_STATUSES = ['busy', 'no-answer', 'failed', 'cancel', 'canceled', 'cancelled'];
    const dialStatus = String(DialCallStatus || '').toLowerCase();
    const isRejectedOrMissed = MISSED_DIAL_STATUSES.includes(dialStatus);
    const isRerouteable = ['failed', 'no-answer', 'busy'].includes(dialStatus);
    
    let responseSent = false;

    if (isRerouteable) {
        // Drop the call IMMEDIATELY on Twilio's end so the caller isn't kept waiting
        const earlyTwiml = new VoiceResponse();
        earlyTwiml.hangup();
        res.set('Content-Type', 'text/xml');
        res.send(earlyTwiml.toString());
        responseSent = true;

        // Kick the agent offline if they missed the call, rejected it, or their browser failed.
        // We do NOT want to put them back into the AVAILABLE pool if they are asleep.
        if (agentId) {
            if (CallSid) {
                await agentManager.markAgentRejectedCall(agentId, CallSid);
            }
            try {
                const active = await agentManager.getActiveCall(agentId);
                const agentState = await agentManager.getAgentState(agentId);
                if (!active && agentState?.status === 'WRAP_UP') {
                    console.log(`[Twilio] Call complete missed but ignored kick for WRAP_UP agent ${agentId}`);
                } else {
                    await agentManager.clearActiveCall(agentId);
                    // Kick them entirely out of the pool so they stop receiving ghost routes
                    await agentManager.removeAgent(agentId, agentState?.sessionId || null);
                    console.log(`[Router] 🥾 Kicked agent ${agentId} offline due to missed/failed call.`);

                    // Notify the agent's browser immediately so the UI shows "Offline"
                    await socketRegistry.emitToAgent(agentId, 'agent:forced_offline', {
                        reason: 'missed_call',
                        message: 'You missed a call and have been taken offline. Please go live again when ready.'
                    });
                }
            } catch (e) {
                console.warn('[Router] Kick failed:', e.message);
            }
        }
    }

    console.log(`[Twilio] Call Completed: ${CallSid}. DialSid: ${DialCallSid}. Duration: ${DialCallDuration}s. Status: ${DialCallStatus}${isRejectedOrMissed ? ' (agent rejected/missed)' : ''}. Recording: ${RecordingUrl ? 'Yes' : 'No'}`);

    let savedLog = null;
    let effectiveStatus = 'missed';
    let resolvedAgentId = await agentManager.resolveCallOwner(CallSid, agentId);

    const recordingSid = parseRecordingSid(RecordingUrl);
    const callInfo = CallSid ? await agentManager.getCallInfo(CallSid) : null;
    const effectiveCampaign = campaign || callInfo?.campaignId || 'fe_inbounds_short';
    const effectiveFrom = From || callInfo?.from || '';
    const effectiveTo = To || callInfo?.to || '';

    try {
        if (!resolvedAgentId && CallSid) {
            resolvedAgentId = await agentManager.findAgentIdByCallSid(CallSid);
        }
        if (!resolvedAgentId && callInfo?.agentId) {
            resolvedAgentId = callInfo.agentId;
        }
        if (!resolvedAgentId && agentId) {
            resolvedAgentId = agentId;
        }

        const wasDialed = (resolvedAgentId && CallSid)
            ? await agentManager.wasDialedForCall(resolvedAgentId, CallSid)
            : false;
        const isConfirmedTarget = Boolean(resolvedAgentId && (wasDialed || (agentId && resolvedAgentId === agentId)));

        if (resolvedAgentId && CallSid && !isConfirmedTarget) {
            console.warn(
                `[Twilio] Skip call log for ${resolvedAgentId} — never dialed for ${CallSid} (phantom missed)`,
            );
            await agentManager.releaseStaleRingingForCall(CallSid, null);
            resolvedAgentId = null;
        } else if (resolvedAgentId) {
            let computedDuration = 0;
            let activeRowForDuration = null;
            let agentStateForStatus = null;
            try {
                activeRowForDuration = await agentManager.getActiveCall(resolvedAgentId);
                if (activeRowForDuration && activeRowForDuration.startedAt) {
                    const startMs = new Date(activeRowForDuration.startedAt).getTime();
                    if (Date.now() > startMs) {
                        computedDuration = Math.round((Date.now() - startMs) / 1000);
                    }
                }
                agentStateForStatus = await agentManager.getAgentState(resolvedAgentId);
            } catch (e) {
                console.warn('[Router] Failed to compute duration fallback:', e.message);
            }

            // For conference calls or forcefully killed calls, Twilio might omit duration.
            let effectiveDuration = DialCallDuration || req.body.CallDuration || computedDuration || 0;

            if (isRejectedOrMissed) {
                effectiveDuration = 0;
                effectiveStatus = 'missed';
            } else {
                // If we still have 0 duration but the call theoretically completed, fetch true duration from Twilio API directly
                if (Number(effectiveDuration) === 0 && CallSid) {
                    try {
                        const twilioCall = await twilioClientObj.calls(CallSid).fetch();
                        if (twilioCall && twilioCall.duration) {
                            effectiveDuration = twilioCall.duration;
                            console.log(`[Twilio] Fetched true duration from REST API for ${CallSid}: ${effectiveDuration}s`);
                        }
                    } catch (apiErr) {
                        console.warn(`[Twilio] Failed to fetch true duration from API for ${CallSid}:`, apiErr.message);
                    }
                }

                // Proof the agent actually bridged (not just reserved/ringing).
                // call:owner is set only in confirmCallDelivered; active call + WRAP_UP
                // remain after ACA agent-leg teardown / force-kill of the parent.
                const activeMatchesCall = Boolean(
                    activeRowForDuration && CallSid && (
                        String(activeRowForDuration.callSid || '') === String(CallSid) ||
                        String(activeRowForDuration.parentCallSid || '') === String(CallSid)
                    ),
                );
                let bridgedOwner = false;
                if (CallSid) {
                    try {
                        const owner = await redisClient.get(`call:owner:${CallSid}`);
                        bridgedOwner = Boolean(owner && String(owner) === String(resolvedAgentId));
                    } catch (ownerErr) {
                        console.warn('[Twilio] call:owner lookup failed:', ownerErr.message);
                    }
                }
                // Require call-scoped proof only (never promote on WRAP_UP alone).
                const bridgedEvidence = bridgedOwner || activeMatchesCall;

                // ACA conference force-kill often returns DialCallStatus=answered with no
                // DialCallSid/Duration. Only promote answered→completed when bridged.
                const isCompleted = dialStatus === 'completed'
                    || (dialStatus === 'answered' && bridgedEvidence)
                    || (!dialStatus && Number(effectiveDuration) > 0);

                if (dialStatus === 'answered' && bridgedEvidence) {
                    console.log(
                        `[Twilio] DialCallStatus=answered treated as completed (bridged) for ${CallSid} — owner=${bridgedOwner} activeMatch=${activeMatchesCall} wrapUp=${agentStateForStatus?.status === 'WRAP_UP'}`,
                    );
                } else if (dialStatus === 'answered' && !bridgedEvidence) {
                    console.log(
                        `[Twilio] DialCallStatus=answered kept as missed (no bridge evidence) for ${CallSid}`,
                    );
                }

                effectiveStatus = isCompleted ? 'completed' : 'missed';
            }

            let finalRecordingUrl = RecordingUrl || null;

            // Wait slightly and attempt to fetch the conference recording if it's missing (for ACA transfers)
            if (!finalRecordingUrl && effectiveDuration > 0 && isAcaTransferCampaign(effectiveCampaign)) {
                setTimeout(async () => {
                    try {
                        const recordings = await twilioClientObj.recordings.list({ callSid: CallSid, limit: 1 });
                        if (recordings && recordings.length > 0) {
                            const recSid = recordings[0].sid || parseRecordingSid(recordings[0].uri);
                            const recUrl = recordingMp3Url(recSid) || `https://api.twilio.com${String(recordings[0].uri || '').replace('.json', '.mp3')}`;
                            await callLogService.updateCallLogBySid(resolvedAgentId, [CallSid], {
                                recordingUrl: recUrl,
                                recordingSid: recSid || null,
                            });
                            const latestLog = await callLogService.findCallLogByCallSid(resolvedAgentId, CallSid);
                            if (latestLog?.id && latestLog.status === 'completed') {
                                dispatchQaAudioReviewJob({
                                    savedLog: { ...latestLog, recordingUrl: recUrl, recordingSid: recSid },
                                    agentId: resolvedAgentId,
                                    FromState: FromState || null,
                                });
                            }
                        }
                    } catch (e) {
                        console.error('[Twilio] Failed to fetch conference recording in background:', e.message);
                    }
                }, 8000); // Wait 8 seconds to allow Twilio to finish processing
            }

            savedLog = await callLogService.logCall({
                callSid: CallSid,
                dialCallSid: DialCallSid || null,
                agentId: resolvedAgentId,
                campaignId: effectiveCampaign,
                from: effectiveFrom,
                to: effectiveTo,
                duration: effectiveDuration,
                status: effectiveStatus,
                recordingUrl: finalRecordingUrl,
                recordingSid,
                disposition: '',
                isBillable: effectiveStatus === 'completed' && (Number(effectiveDuration) >= (process.env.BILLING_DURATION_THRESHOLD || 60)),
                agencyId: callInfo?.agencyId || null,
            });
        }
    } catch (err) {
        console.error('[Twilio] Failed to persist call log:', err.message);
    } finally {
        if (CallSid) {
            await agentManager.releaseStaleRingingForCall(CallSid, resolvedAgentId || null);
        }
        if (resolvedAgentId) {
            try {
                const activeRow = await agentManager.getActiveCall(resolvedAgentId);
                const isMatch = activeRow && (String(activeRow.callSid) === String(CallSid) || String(activeRow.parentCallSid) === String(CallSid));
                if (activeRow && !isMatch) {
                    console.warn(
                        `[Router] Skip stale completion release for ${resolvedAgentId}: callback sid ${CallSid} != active sid ${activeRow.callSid} / ${activeRow.parentCallSid || 'none'}`,
                    );
                } else {
                    if (effectiveStatus === 'completed') {
                        // Fallback if browser never emitted agent:call_incoming before hangup.
                        if (!activeRow) {
                            await agentManager.upsertActiveCall(resolvedAgentId, {
                                callSid: CallSid,
                                from: effectiveFrom,
                                to: effectiveTo,
                                campaignId: effectiveCampaign,
                                startedAt: new Date().toISOString(),
                                state: 'in_call',
                            });
                        }
                        await agentManager.setAgentWrapUp(resolvedAgentId);
                    } else {
                        // Call missed/failed/cancelled.
                        await agentManager.clearActiveCall(resolvedAgentId);
                        const agentState = await agentManager.getAgentState(resolvedAgentId);
                        if (!agentState) {
                            // Agent was already removed (kicked offline for missing a call).
                            // Do NOT call releaseAgent — that would resurrect a ghost agent back
                            // into the routing pool, which is the root cause of false-positive pings.
                            console.log(`[Router] Agent ${resolvedAgentId} no longer in Redis — skipping release to prevent ghost resurrection.`);
                        } else {
                            await agentManager.releaseAgent(resolvedAgentId, agentState?.sessionId || null);
                        }
                    }
                }
            } catch (e) {
                console.warn('[Router] release/wrapup after completion failed:', e.message);
            }
        } else if (CallSid) {
            // resolvedAgentId is still null (agentId param was missing AND no activecall record
            // matched this CallSid). Scan activecalls:data as a last-resort safety net so we
            // never leave a ghost record behind.
            try {
                const fallbackAgentId = await agentManager.findAgentIdByCallSid(CallSid);
                if (fallbackAgentId) {
                    console.warn(`[Router] resolvedAgentId was null — fallback cleared ghost for agent ${fallbackAgentId} via CallSid ${CallSid}`);
                    await agentManager.clearActiveCall(fallbackAgentId);
                    const agentState = await agentManager.getAgentState(fallbackAgentId);
                    await agentManager.releaseAgent(fallbackAgentId, agentState?.sessionId || null);
                }
            } catch (e) {
                console.warn('[Router] fallback ghost-clear failed:', e.message);
            }
        }
    }

    // Non-blocking AI Flags audio review — runs in-process with exponential backoff retries.
    // Dispatched AFTER the HTTP response is already sent, so call handling is never delayed.
    if (resolvedAgentId && savedLog?.id && !isRejectedOrMissed && recordingSid) {
        dispatchQaAudioReviewJob({
            savedLog,
            agentId: resolvedAgentId,
            FromState: FromState || null,
        });
        console.log(`[Twilio] AI Flags audio review dispatched (async) for Call ${savedLog.id}`);
    }

    // ── Referral Stage 3: Check if this agent just "went live" ──────────────
    // "Goes live" = first completed call with duration ≥ 30 seconds
    if (resolvedAgentId && savedLog?.status === 'completed' && Number(savedLog?.duration || 0) >= 30) {
        try {
            const referralService = require('../services/referralService');
            await referralService.advanceToLive(resolvedAgentId);
        } catch (err) {
            console.warn('[Referral] Stage 3 advance failed (non-blocking):', err.message);
        }
    }

    // IMPORTANT: Always return <Hangup/> so Twilio terminates the caller leg.
    // Without this, rejected/no-answer calls can loop back and re-ring the agent.
    if (!responseSent) {
        const twiml = new VoiceResponse();
        twiml.hangup();
        res.set('Content-Type', 'text/xml');
        res.send(twiml.toString());
    }
};

/**
 * Twilio recordingStatusCallback — recording is ready for playback and audio QA.
 */
exports.handleRecordingComplete = async (req, res) => {
    res.status(200).type('text/plain').send('OK');

    const recordingStatus = String(req.body?.RecordingStatus || '').toLowerCase();
    if (recordingStatus && recordingStatus !== 'completed') {
        return;
    }

    const recordingSid = parseRecordingSid(req.body?.RecordingSid || req.body?.RecordingUrl);
    const recordingUrl = recordingMp3Url(recordingSid) || req.body?.RecordingUrl || null;
    const agentId = String(req.query.agentId || '').trim();
    const parentCallSid = String(req.query.parentCallSid || '').trim();
    const callbackCallSid = String(req.body?.CallSid || '').trim();

    if (!recordingSid || !agentId) {
        console.warn('[Twilio] recording-complete missing RecordingSid or agentId');
        return;
    }

    try {
        const candidateSids = [parentCallSid, callbackCallSid].filter(Boolean);
        let log = null;
        for (const sid of candidateSids) {
            log = await callLogService.findCallLogByCallSid(agentId, sid);
            if (log) break;
        }
        if (!log) {
            log = await callLogService.findCallLogByRecordingSid(recordingSid);
        }
        if (!log?.id) {
            console.warn(`[Twilio] recording-complete: no call log for agent ${agentId} rec=${recordingSid}`);
            return;
        }

        await callLogService.updateCallLogById(agentId, log.id, {
            recordingSid,
            recordingUrl: recordingUrl || log.recordingUrl || null,
        });

        const latest = await callLogService.getCallLog(agentId, log.id);
        if (!latest || latest.status !== 'completed') return;

        dispatchQaAudioReviewJob({
            savedLog: {
                ...latest,
                recordingSid,
                recordingUrl: recordingUrl || latest.recordingUrl || null,
            },
            agentId,
            FromState: req.body?.FromState || null,
        });
        console.log(`[Twilio] QA audio review dispatched from recording-complete for Call ${latest.id}`);

        if (latest.agencyId === 'HvW0TTa2qBMW8B4j968z' && latest.isBillable === true) {
            integrationService.sendToObjectionly({
                ...latest,
                recordingUrl: recordingUrl || latest.recordingUrl || null,
            }).catch(err => console.error('[Objectionly] async handler failed:', err));
        }
    } catch (err) {
        console.error('[Twilio] recording-complete handler failed:', err.message);
    }
};

/**
 * Get call history logs for the authenticated user
 */
exports.getLogs = async (req, res) => {
    try {
        const requested = Number(req.query.limit);
        const limit = Number.isFinite(requested) && requested > 0 ? Math.min(requested, 1000) : 500;
        let startDate = null;
        let endDate = null;
        let before = null;
        if (req.query.startDate) startDate = new Date(req.query.startDate);
        if (req.query.endDate) endDate = new Date(req.query.endDate);
        if (req.query.before) {
            const parsed = new Date(req.query.before);
            if (!Number.isNaN(parsed.getTime())) before = parsed;
        }

        const logs = await callLogService.getLogsByUser(req.user.uid, limit, startDate, endDate, before);
        
        const { CAMPAIGN_CONFIG } = require('../config/pricing');
        const enrichedLogs = logs.map(log => ({
            ...log,
            allowRefunds: CAMPAIGN_CONFIG[log.campaign]?.allowRefunds !== false
        }));

        if (enrichedLogs.length === limit) {
            const last = enrichedLogs[enrichedLogs.length - 1];
            if (last?.createdAt) res.set('X-Next-Cursor', String(last.createdAt));
        }
        res.json(enrichedLogs);
    } catch (err) {
        console.error('[Voice] getLogs error:', err.message);
        res.status(500).json({ error: 'Failed to load call logs' });
    }
};

/**
 * Proxy a Twilio recording so the browser doesn't need to authenticate directly.
 * Supports HTTP Range requests for instant playback and audio scrubbing.
 */
exports.proxyRecording = async (req, res) => {
    const rawRecordingSid = String(req.params.recordingSid || '');
    const sidMatch = rawRecordingSid.match(/(RE[0-9a-fA-F]{32})/);
    const recordingSid = sidMatch?.[1] || rawRecordingSid.replace(/\.(json|mp3)$/i, '');

    if (!recordingSid) {
        return res.status(400).json({ error: 'Recording SID is required' });
    }

    try {
        const requesterUid = req.user?.uid;
        const requesterDoc = requesterUid ? await getUserDoc(requesterUid) : null;
        const requesterRole = requesterDoc?.role || 'agent';
        const requesterAgencyId = normalizeAgencyId(requesterDoc?.agencyId);

        const log = await callLogService.findCallLogByRecordingSid(recordingSid);
        const isPlatformAdmin = requesterRole === 'admin';
        const isQa = requesterRole === 'qa';
        if (!log) {
            // Near-buffer drops often have a Twilio recording URL but no recordingSid field yet.
            if (!isPlatformAdmin && !isQa) {
                return res.status(404).json({ error: 'Recording not found' });
            }
        } else {
            const ownsLog = log.agentId === requesterUid;
            const isAgencyAdminForLog = isAgencyAdminRole(requesterRole)
                && requesterAgencyId
                && normalizeAgencyId(log.agencyId) === requesterAgencyId;
            if (!ownsLog && !isPlatformAdmin && !isQa && !isAgencyAdminForLog) {
                return res.status(403).json({ error: 'Forbidden' });
            }
        }

        console.log(`[Proxy] Streaming recording: ${recordingSid}`);

        const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Recordings/${recordingSid}.mp3`;
        const authHeader = 'Basic ' + Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');

        // Forward Range header from browser if present (enables scrubbing)
        const rangeHeader = req.headers['range'];
        const upstreamHeaders = { 'Authorization': authHeader };
        if (rangeHeader) {
            upstreamHeaders['Range'] = rangeHeader;
        }

        // Intercept redirect to prevent forwarding Twilio Basic Auth to AWS S3 (which causes a 400 Bad Request)
        let response = await fetch(twilioUrl, {
            headers: upstreamHeaders,
            redirect: 'manual'
        });

        if (response.status === 302 || response.status === 307) {
            const redirectUrl = response.headers.get('location');
            if (!redirectUrl) throw new Error('Twilio redirect missing location header');

            // Re-fetch from the S3 URL using ONLY the Range header
            const s3Headers = rangeHeader ? { 'Range': rangeHeader } : {};
            response = await fetch(redirectUrl, { headers: s3Headers });
        }

        if (!response.ok && response.status !== 206) {
            throw new Error(`Twilio/S3 returned ${response.status}`);
        }

        // Pass through upstream metadata so the browser can parse duration/scrub correctly.
        const contentLength = response.headers.get('content-length');
        const contentRange = response.headers.get('content-range');
        const contentType = response.headers.get('content-type') || 'audio/mpeg';
        const forceDownload = ['1', 'true', 'yes'].includes(
            String(req.query.download || '').trim().toLowerCase(),
        );

        // Preserve actual upstream status. Some CDNs ignore Range and still return 200.
        // Forcing 206 without Content-Range can make players show 0:00 and fail playback.
        const statusCode = response.status === 206 ? 206 : 200;

        const resHeaders = {
            'Content-Type': contentType,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'private, max-age=3600',
        };
        if (contentLength) resHeaders['Content-Length'] = contentLength;
        if (contentRange) resHeaders['Content-Range'] = contentRange;
        // Without attachment, Chrome plays the stream inline (and ignores <a download> cross-origin).
        if (forceDownload) {
            resHeaders['Content-Disposition'] = `attachment; filename="${recordingSid}.mp3"`;
        }

        res.writeHead(statusCode, resHeaders);

        // Pipe the stream directly — no buffering, instant playback
        const { Readable } = require('stream');
        Readable.fromWeb(response.body).pipe(res);

    } catch (err) {
        console.error(`[Proxy] Failed to stream recording ${recordingSid}:`, err.message);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Failed to load recording' });
        }
    }
};

/**
 * Update call log (e.g., disposition)
 */
function serviceErrorStatus(err) {
    const map = {
        NOT_FOUND: 404,
        ALREADY_REFUNDED: 409,
        NOT_BILLABLE: 400,
        REASON_TOO_SHORT: 400,
        CONTEST_PENDING: 409,
        CONTEST_EXPIRED: 400,
        PROOF_REQUIRED: 400,
        FILE_TOO_LARGE: 413,
        INVALID_CATEGORY: 400,
        UNAVAILABLE: 503,
        STORAGE_UNAVAILABLE: 503,
    };
    return map[err.code] || 500;
}

exports.submitCallContest = async (req, res) => {
    try {
        const { callLogId } = req.params;
        const { reason, category } = req.body || {};
        const files = Array.isArray(req.files) ? req.files : [];
        const result = await callContestService.submitContest(req.user.uid, callLogId, {
            reason,
            category,
            files,
        });
        res.status(201).json(result);
    } catch (err) {
        console.error('[Voice] submitCallContest:', err.message);
        res.status(serviceErrorStatus(err)).json({ error: err.message || 'Failed to submit contest' });
    }
};

exports.serveContestProof = async (req, res) => {
    try {
        const contestId = String(req.query.contestId || '').trim();
        const proofId = String(req.query.proofId || '').trim();
        if (!contestId || !proofId) {
            return res.status(400).json({ error: 'contestId and proofId are required' });
        }

        const ownerId = await contestProofStorage.getContestAgentId(contestId);
        if (!ownerId) {
            return res.status(404).json({ error: 'Contest not found' });
        }

        const userDoc = await getUserDoc(req.user.uid);
        const isAdmin = userDoc?.role === 'admin';
        if (req.user.uid !== ownerId && !isAdmin) {
            return res.status(403).json({ error: 'Forbidden' });
        }

        const { buffer, mimeType } = await contestProofStorage.readProof(contestId, proofId);
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Cache-Control', 'private, max-age=3600');
        res.send(buffer);
    } catch (err) {
        const status = err.code === 'NOT_FOUND' ? 404 : 500;
        if (!res.headersSent) {
            res.status(status).json({ error: err.message || 'Failed to load proof file' });
        }
    }
};

exports.updateCallLog = async (req, res) => {
    try {
        const { callSid } = req.params;
        const { disposition } = req.body;
        const uid = req.user.uid;

        if (!callSid || !disposition) {
            return res.status(400).json({ error: 'callSid and disposition are required' });
        }

        // 1. Update Firestore
        let targetSids = [callSid];
        const activeCall = await agentManager.getActiveCall(uid);
        if (activeCall) {
            if (activeCall.parentCallSid) targetSids.push(activeCall.parentCallSid);
            if (activeCall.callSid) targetSids.push(activeCall.callSid);
        }

        const success = await callLogService.updateCallLogBySid(uid, targetSids, { disposition });
        if (!success) {
            return res.status(404).json({ error: 'Call log not found or failed to update' });
        }

        // 2. Release agent back into the pool (end of WRAP_UP phase)
        const agentState = await agentManager.getAgentState(uid);
        const campaignId = agentState?.campaignId;
        const campaignPaused = campaignId && await isCampaignPaused(campaignId);

        await agentManager.clearActiveCall(uid);

        if (campaignPaused) {
          // Campaign paused while agent was on call / in WRAP_UP — do not re-enter pool
          await agentManager.removeAgent(uid);
          await socketRegistry.emitToAgent(uid, 'agent:forced_offline', {
            reason: 'campaign_paused',
            message: 'This campaign was paused by an admin. You have been taken offline. Go live on another campaign when ready.',
          });
          await notifyAgent(uid, {
            type: 'personal',
            title: 'Campaign paused',
            body: 'Your campaign was paused by an admin. You are now offline.',
            priority: 'high',
          });
        } else {
          // Clear WRAP_UP guard so releaseAgent can put them back in the routing pool
          if (agentState) {
            agentState.status = 'RELEASING';
            await redisClient.hSet('agents:data', uid, JSON.stringify(agentState));
          }
          await agentManager.releaseAgent(uid);
        }

        res.json({ success: true, message: 'Disposition saved' });
    } catch (err) {
        console.error('[Voice] updateCallLog error:', err.message);
        res.status(500).json({ error: 'Failed to update call log' });
    }
};

/**
 * Initiate an ACA transfer — dials the broker into the ongoing conference.
 */
exports.initiateAcaTransfer = async (req, res) => {
    try {
        const agentId = req.user.uid;

        // Find the conference associated with this agent
        const confName = await redisClient.get(`aca:conf:${agentId}`);
        if (!confName) {
            return res.status(404).json({ error: 'Active ACA conference not found for agent' });
        }

        const fromNum = process.env.TWILIO_ACA_PHONE_NUMBER || process.env.TWILIO_PHONE_NUMBER || '+10000000000';
        const brokerNumber = '+18557886275';

        console.log(`[ACA Transfer] Initiating transfer for agent ${agentId} in conf ${confName} to ${brokerNumber}`);

        // Add broker to the existing conference
        const participant = await twilioClientObj.conferences(confName).participants.create({
            to: brokerNumber,
            from: fromNum,
            earlyMedia: true,
            beep: false,
            label: 'marketplace_broker',
        });

        res.json({ success: true, brokerCallSid: participant.callSid, conferenceName: confName });
    } catch (err) {
        console.error('[ACA Transfer] Failed to initiate:', err);
        res.status(500).json({ error: err.message });
    }
};

exports.killCall = async (req, res) => {
    try {
        const agentId = req.user.uid;
        console.log(`[Twilio] kill-call endpoint HIT for agent ${agentId}`);
        const activeCall = await agentManager.getActiveCall(agentId);
        console.log(`[Twilio] kill-call activeCall from Redis:`, JSON.stringify(activeCall));

        if (activeCall) {
            const sid = activeCall.callSid;
            const parentSid = activeCall.parentCallSid;
            console.log(`[Twilio] Killing call(s). Agent sid: ${sid}, Customer sid: ${parentSid || 'none'}`);

            // Strategy 1 (PRIMARY): Kill the customer's call SID directly — most reliable
            if (parentSid) {
                try {
                    await twilioClientObj.calls(parentSid).update({ status: 'completed' });
                    console.log(`[Twilio] ✅ Killed customer call ${parentSid} directly`);
                } catch (err) {
                    console.error(`[Twilio] Failed to kill parent call ${parentSid}:`, err.message);
                }
            }

            // Strategy 2 (BELT-AND-SUSPENDERS): Kill the conference room by name
            const confParent = parentSid || sid;
            if (confParent) {
                const confName = `aca_conf_${confParent}`;
                try {
                    const conferences = await twilioClientObj.conferences.list({ friendlyName: confName, limit: 3 });
                    for (const conf of conferences) {
                        if (conf.status !== 'completed') {
                            await twilioClientObj.conferences(conf.sid).update({ status: 'completed' });
                            console.log(`[Twilio] ✅ Force killed ACA conference ${conf.sid}`);
                        }
                    }
                } catch (err) {
                    console.error('[Twilio] Failed to kill ACA conference:', err.message);
                }
            }

            // Strategy 3 (FALLBACK): Kill agent's own leg too
            if (sid) {
                twilioClientObj.calls(sid).update({ status: 'completed' })
                    .catch(err => console.error(`[Twilio] Failed to kill agent call ${sid}:`, err.message));
            }
        } else {
            console.warn(`[Twilio] kill-call: No activeCall found in Redis for agent ${agentId}`);
        }

        res.json({ success: true });
    } catch (err) {
        console.error('[Twilio] Failed to kill call:', err);
        res.status(500).json({ error: err.message });
    }
};

