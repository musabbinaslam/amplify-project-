const rateLimit = require('express-rate-limit');
const twilio = require('twilio');

function envInt(name, fallback) {
    const raw = process.env[name];
    const parsed = Number.parseInt(String(raw ?? ''), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getRequestKey(req, prefix) {
    const uid = req.user?.uid ? `uid:${req.user.uid}` : null;
    const identity = req.body?.identity ? `identity:${String(req.body.identity).trim().toLowerCase()}` : null;
    const from = req.body?.From ? `from:${String(req.body.From).trim()}` : null;
    const ip = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    return `${prefix}|${uid || identity || from || `ip:${ip}`}`;
}

const LIMIT_GLOBAL_WINDOW_MS = envInt('RATE_LIMIT_GLOBAL_WINDOW_MS', 60 * 1000);
const LIMIT_GLOBAL_MAX = envInt('RATE_LIMIT_GLOBAL_MAX', 2000);
const LIMIT_AI_READ_WINDOW_MS = envInt('RATE_LIMIT_AI_READ_WINDOW_MS', 60 * 1000);
const LIMIT_AI_READ_MAX = envInt('RATE_LIMIT_AI_READ_MAX', 60);
const LIMIT_AI_WRITE_WINDOW_MS = envInt('RATE_LIMIT_AI_WRITE_WINDOW_MS', 60 * 1000);
const LIMIT_AI_WRITE_MAX = envInt('RATE_LIMIT_AI_WRITE_MAX', 20);
const LIMIT_SUPPORT_EMAIL_WINDOW_MS = envInt('RATE_LIMIT_SUPPORT_EMAIL_WINDOW_MS', 10 * 60 * 1000);
const LIMIT_SUPPORT_EMAIL_MAX = envInt('RATE_LIMIT_SUPPORT_EMAIL_MAX', 5);
const LIMIT_SUPPORT_LIVE_WINDOW_MS = envInt('RATE_LIMIT_SUPPORT_LIVE_WINDOW_MS', 60 * 1000);
const LIMIT_SUPPORT_LIVE_MAX = envInt('RATE_LIMIT_SUPPORT_LIVE_MAX', 60);
const LIMIT_VOICE_TOKEN_WINDOW_MS = envInt('RATE_LIMIT_VOICE_TOKEN_WINDOW_MS', 60 * 1000);
const LIMIT_VOICE_TOKEN_MAX = envInt('RATE_LIMIT_VOICE_TOKEN_MAX', 30);
const LIMIT_TWILIO_WEBHOOK_WINDOW_MS = envInt('RATE_LIMIT_TWILIO_WEBHOOK_WINDOW_MS', 60 * 1000);
const LIMIT_TWILIO_WEBHOOK_MAX = envInt('RATE_LIMIT_TWILIO_WEBHOOK_MAX', 600);

const globalRateLimiter = rateLimit({
    windowMs: LIMIT_GLOBAL_WINDOW_MS,
    max: LIMIT_GLOBAL_MAX,
    standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
    legacyHeaders: false, // Disable the `X-RateLimit-*` headers
    message: { error: 'Too many requests from this IP, please try again after a minute' }
});

const aiTrainingReadLimiter = rateLimit({
    windowMs: LIMIT_AI_READ_WINDOW_MS,
    max: LIMIT_AI_READ_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getRequestKey(req, 'ai-read'),
    message: { error: 'AI training requests are temporarily rate-limited. Please try again shortly.' }
});

const aiTrainingWriteLimiter = rateLimit({
    windowMs: LIMIT_AI_WRITE_WINDOW_MS,
    max: LIMIT_AI_WRITE_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getRequestKey(req, 'ai-write'),
    message: { error: 'Too many AI training updates. Please wait a minute before retrying.' }
});

const supportEmailLimiter = rateLimit({
    windowMs: LIMIT_SUPPORT_EMAIL_WINDOW_MS,
    max: LIMIT_SUPPORT_EMAIL_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getRequestKey(req, 'support-email'),
    message: { error: 'Too many support emails in a short period. Please try again in a few minutes.' }
});

const supportLiveLimiter = rateLimit({
    windowMs: LIMIT_SUPPORT_LIVE_WINDOW_MS,
    max: LIMIT_SUPPORT_LIVE_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getRequestKey(req, 'support-live'),
    message: { error: 'Too many chat messages. Please slow down and retry in a minute.' }
});

const voiceTokenLimiter = rateLimit({
    windowMs: LIMIT_VOICE_TOKEN_WINDOW_MS,
    max: LIMIT_VOICE_TOKEN_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getRequestKey(req, 'voice-token'),
    message: { error: 'Too many token requests. Please wait before requesting a new token.' }
});

const webhookCallLimiter = rateLimit({
    windowMs: LIMIT_TWILIO_WEBHOOK_WINDOW_MS,
    max: LIMIT_TWILIO_WEBHOOK_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getRequestKey(req, 'twilio-webhook'),
    message: 'Too many webhook requests',
});

// Reuse referral resolve window/max for public agency invite lookups.
const LIMIT_REFERRAL_RESOLVE_WINDOW_MS = envInt('RATE_LIMIT_REFERRAL_RESOLVE_WINDOW_MS', 60 * 1000);
const LIMIT_REFERRAL_RESOLVE_MAX = envInt('RATE_LIMIT_REFERRAL_RESOLVE_MAX', 10);

const agencyInviteResolveLimiter = rateLimit({
    windowMs: LIMIT_REFERRAL_RESOLVE_WINDOW_MS,
    max: LIMIT_REFERRAL_RESOLVE_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many invite code lookups. Please try again later.' },
});

const LIMIT_AGENCY_CLAIM_WINDOW_MS = envInt('RATE_LIMIT_AGENCY_CLAIM_WINDOW_MS', 15 * 60 * 1000);
const LIMIT_AGENCY_CLAIM_MAX = envInt('RATE_LIMIT_AGENCY_CLAIM_MAX', 10);

const agencyInviteClaimLimiter = rateLimit({
    windowMs: LIMIT_AGENCY_CLAIM_WINDOW_MS,
    max: LIMIT_AGENCY_CLAIM_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getRequestKey(req, 'agency-claim'),
    message: { error: 'Too many invite claim attempts. Please try again later.' },
});

const LIMIT_AGENCY_REGISTER_WINDOW_MS = envInt('RATE_LIMIT_AGENCY_REGISTER_WINDOW_MS', 60 * 60 * 1000);
const LIMIT_AGENCY_REGISTER_MAX = envInt('RATE_LIMIT_AGENCY_REGISTER_MAX', 5);

const agencyRegisterLimiter = rateLimit({
    windowMs: LIMIT_AGENCY_REGISTER_WINDOW_MS,
    max: LIMIT_AGENCY_REGISTER_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getRequestKey(req, 'agency-register'),
    message: { error: 'Too many agency applications. Please try again later.' },
});

const LIMIT_AGENCY_REAPPLY_WINDOW_MS = envInt('RATE_LIMIT_AGENCY_REAPPLY_WINDOW_MS', 60 * 60 * 1000);
const LIMIT_AGENCY_REAPPLY_MAX = envInt('RATE_LIMIT_AGENCY_REAPPLY_MAX', 5);

const agencyReapplyLimiter = rateLimit({
    windowMs: LIMIT_AGENCY_REAPPLY_WINDOW_MS,
    max: LIMIT_AGENCY_REAPPLY_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getRequestKey(req, 'agency-reapply'),
    message: { error: 'Too many re-apply attempts. Please try again later.' },
});

const LIMIT_PASSWORD_RESET_WINDOW_MS = envInt('RATE_LIMIT_PASSWORD_RESET_WINDOW_MS', 15 * 60 * 1000);
const LIMIT_PASSWORD_RESET_MAX = envInt('RATE_LIMIT_PASSWORD_RESET_MAX', 8);

const passwordResetLimiter = rateLimit({
    windowMs: LIMIT_PASSWORD_RESET_WINDOW_MS,
    max: LIMIT_PASSWORD_RESET_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => getRequestKey(req, 'password-reset'),
    message: { error: 'Too many password reset requests. Please wait a few minutes and try again.' },
});

const validateTwilioWebhook = (req, res, next) => {
    // Bypass validation in local dev unless explicitly enabled (so ngrok testing works seamlessly)
    if (process.env.NODE_ENV !== 'production' && process.env.TWILIO_VALIDATE_WEBHOOKS !== 'true') {
        return next();
    }

    const twilioSignature = req.headers['x-twilio-signature'];
    
    // In production, Twilio signatures MUST exist
    if (!twilioSignature) {
        console.warn(`[Security] Dropping unsigned webhook request to ${req.originalUrl}`);
        return res.status(403).send('Forbidden: Missing Twilio Signature');
    }

    // Mathematically construct the absolute URL that Twilio POSTed to
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.headers.host;
    const url = `${protocol}://${host}${req.originalUrl}`;

    try {
        const isValid = twilio.validateRequest(
            process.env.TWILIO_AUTH_TOKEN,
            twilioSignature,
            url,
            req.body || {}
        );

        if (isValid) {
            next();
        } else {
            console.error(`[Security] Invalid Twilio Signature detected for URL: ${url}`);
            res.status(403).send('Forbidden: Invalid Signature');
        }
    } catch (e) {
        console.error(`[Security] Twilio Signature validation crashed:`, e.message);
        res.status(500).send('Internal Server Error: Signature Validation Error');
    }
};

module.exports = {
    globalRateLimiter,
    aiTrainingReadLimiter,
    aiTrainingWriteLimiter,
    supportEmailLimiter,
    supportLiveLimiter,
    voiceTokenLimiter,
    webhookCallLimiter,
    agencyInviteResolveLimiter,
    agencyInviteClaimLimiter,
    agencyRegisterLimiter,
    agencyReapplyLimiter,
    passwordResetLimiter,
    validateTwilioWebhook
};
