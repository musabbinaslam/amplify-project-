/**
 * Helpers for the native mobile app (mobile/ in this repo).
 *
 * Stripe Checkout and Persona's hosted flow both finish by redirecting the
 * browser to an https URL. The app cannot own an https URL without universal
 * links, so those flows return to /api/public/app-return/:target, which
 * bounces to the app's own URL scheme with a fixed, validated set of params.
 */

const DEFAULT_SCHEME = 'callsflow';
const DEFAULT_MOBILE_DIAL_TIMEOUT = 15;
const WEB_DIAL_TIMEOUT = 10;

function mobileAppScheme() {
    const raw = String(process.env.MOBILE_APP_SCHEME || '').trim().toLowerCase();
    return /^[a-z][a-z0-9+.-]{1,31}$/.test(raw) ? raw : DEFAULT_SCHEME;
}

function apiBaseUrl(req) {
    const configured = String(process.env.API_BASE_URL || process.env.VOICE_WEBHOOK_BASE_URL || '')
        .trim()
        .replace(/\/$/, '');
    if (configured) return configured;
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    return `${proto}://${host}`;
}

/** https URL that Stripe / Persona redirect to; it bounces into the app. */
function appReturnUrl(req, target) {
    return `${apiBaseUrl(req)}/api/public/app-return/${target}`;
}

const first = (value) => String(Array.isArray(value) ? value[0] : value ?? '').trim();

/**
 * Builds the app deep link for a return target from untrusted query params.
 * Only known targets and well-formed values pass through. Returns null for an
 * unknown target.
 */
function buildAppReturnDeepLink(target, query = {}) {
    const scheme = mobileAppScheme();
    const params = new URLSearchParams();

    if (target === 'billing') {
        const payment = first(query.payment).toLowerCase();
        params.set('payment', payment === 'success' ? 'success' : 'cancelled');
        const sessionId = first(query.session_id);
        if (/^cs_[A-Za-z0-9_]{8,200}$/.test(sessionId)) params.set('session_id', sessionId);
        return `${scheme}://billing?${params.toString()}`;
    }

    if (target === 'persona') {
        const inquiryId = first(query['inquiry-id'] || query.inquiryId);
        if (/^inq_[A-Za-z0-9]{8,64}$/.test(inquiryId)) params.set('inquiryId', inquiryId);
        const status = first(query.status).toLowerCase();
        if (/^[a-z_]{1,32}$/.test(status)) params.set('status', status);
        return `${scheme}://persona?${params.toString()}`;
    }

    return null;
}

/**
 * Twilio push credential for the app platform, or null when not configured.
 * Without one the native Voice SDK cannot receive calls at all.
 */
function pushCredentialSidFor(platform) {
    const key = platform === 'ios'
        ? 'TWILIO_PUSH_CREDENTIAL_SID_IOS'
        : platform === 'android'
            ? 'TWILIO_PUSH_CREDENTIAL_SID_ANDROID'
            : null;
    if (!key) return null;
    const sid = String(process.env[key] || '').trim();
    return /^CR[0-9a-fA-F]{32}$/.test(sid) ? sid : null;
}

/**
 * Seconds to ring an agent. A phone has to be woken by push and unlocked, so
 * mobile agents get longer than the web dialer. Kept under the 20 s stale-
 * RINGING sweep in agentManager.
 */
function dialTimeoutForAgent(agent) {
    if (agent?.client !== 'mobile') return WEB_DIAL_TIMEOUT;
    const raw = Number(process.env.MOBILE_DIAL_TIMEOUT_SECONDS);
    if (!Number.isFinite(raw)) return DEFAULT_MOBILE_DIAL_TIMEOUT;
    return Math.min(18, Math.max(WEB_DIAL_TIMEOUT, Math.round(raw)));
}

module.exports = {
    mobileAppScheme,
    appReturnUrl,
    buildAppReturnDeepLink,
    pushCredentialSidFor,
    dialTimeoutForAgent,
};
