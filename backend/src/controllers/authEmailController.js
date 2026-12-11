const admin = require('../config/firebaseAdmin');
const { sendMail, SMTP_USER } = require('../config/mailer');
const { getUserDoc } = require('../services/userDataService');
const { expandOrigins } = require('../utils/corsOrigins');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_COOLDOWN_WINDOW_MS = 15 * 60 * 1000;
const EMAIL_COOLDOWN_MAX = 4;
const emailResetTracker = new Map();

function pruneEmailTracker(now) {
  if (emailResetTracker.size < 500) return;
  for (const [key, entry] of emailResetTracker.entries()) {
    if (now - entry.windowStart > EMAIL_COOLDOWN_WINDOW_MS) {
      emailResetTracker.delete(key);
    }
  }
}

function checkEmailRateLimit(email) {
  const now = Date.now();
  pruneEmailTracker(now);
  const existing = emailResetTracker.get(email);
  if (!existing || now - existing.windowStart > EMAIL_COOLDOWN_WINDOW_MS) {
    emailResetTracker.set(email, { count: 1, windowStart: now });
    return true;
  }
  if (existing.count >= EMAIL_COOLDOWN_MAX) {
    return false;
  }
  existing.count += 1;
  return true;
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getAllowedFrontendOrigins() {
  return expandOrigins(
    (process.env.FIREBASE_CONFIG_ALLOWED_ORIGINS || process.env.CLIENT_URLS || process.env.CLIENT_URL || '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
}

function getRequestOrigin(req) {
  const originHeader = req.headers.origin ? String(req.headers.origin).trim() : '';
  if (originHeader) {
    try {
      return new URL(originHeader).origin;
    } catch {
      // fall through
    }
  }
  const refererHeader = req.headers.referer ? String(req.headers.referer).trim() : '';
  if (refererHeader) {
    try {
      return new URL(refererHeader).origin;
    } catch {
      // fall through
    }
  }
  return '';
}

function isSafeHttpsPublicOrigin(origin) {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve a safe HTTPS frontend base URL for outbound Titan SMTP emails.
 * Titan SMTP rejects localhost / non-HTTPS links as spam (550 5.7.1), so outbound
 * emails always use an HTTPS origin while dev also logs a localhost link locally.
 */
function resolveResetEmailOrigins(req) {
  const reqOrigin = getRequestOrigin(req);
  const allowed = getAllowedFrontendOrigins();

  let emailOrigin = '';
  if (reqOrigin && isSafeHttpsPublicOrigin(reqOrigin) && (!allowed.length || allowed.includes(reqOrigin))) {
    emailOrigin = reqOrigin;
  }

  if (!emailOrigin) {
    const candidates = [
      process.env.APP_PUBLIC_ORIGIN,
      ...(process.env.CLIENT_URLS || '').split(','),
      process.env.CLIENT_URL,
      process.env.APP_DASHBOARD_URL,
    ]
      .map((raw) => String(raw || '').trim())
      .filter(Boolean);

    for (const raw of candidates) {
      try {
        const origin = new URL(raw).origin;
        if (isSafeHttpsPublicOrigin(origin)) {
          emailOrigin = origin;
          break;
        }
      } catch {
        // ignore invalid URL
      }
    }
  }

  if (!emailOrigin) {
    emailOrigin = 'https://www.callsflow.io';
  }

  const devOrigin = reqOrigin && !isSafeHttpsPublicOrigin(reqOrigin) ? reqOrigin : '';
  return { emailOrigin, devOrigin };
}

function buildPasswordResetEmailHtml({ name, resetUrl, googleOnly }) {
  const safeName = escapeHtml(name || 'there');
  const safeResetUrl = escapeHtml(resetUrl);
  const BRAND = '#25f425';
  const BRAND_DARK = '#18a818';
  const BG = '#f4f6f5';
  const CARD = '#ffffff';
  const INK = '#0e0e0e';
  const INK_SOFT = '#4b5563';
  const MUTED = '#6b7280';
  const BORDER = '#e5e7eb';
  const HEADER_BG = '#0e0e0e';

  const googleHintHtml = googleOnly
    ? `<p style="margin:0 0 18px 0; font-size:13px; line-height:1.55; color:${INK_SOFT}; background:${BG}; border:1px solid ${BORDER}; border-radius:10px; padding:12px 14px;">
         Your account is currently connected with Google Sign-In. Setting a password below lets you sign in with either Google or your email and password.
       </p>`
    : '';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Reset your CallsFlow password</title>
</head>
<body style="margin:0; padding:0; background:${BG}; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; color:${INK}; -webkit-font-smoothing:antialiased;">
  <div style="display:none; font-size:0; line-height:0; max-height:0; max-width:0; opacity:0; overflow:hidden;">
    Use this secure link to set a new password for your CallsFlow account.
  </div>

  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:${BG}; padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="600" style="max-width:600px; width:100%;">
          <tr>
            <td style="padding:0 4px 18px 4px;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td align="left" style="font-size:0; line-height:0;">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="display:inline-block; vertical-align:middle;">
                      <tr>
                        <td style="width:34px; height:34px; background:${BRAND}; border-radius:9px; vertical-align:middle; text-align:center; line-height:34px;">
                          <span style="display:inline-block; width:0; height:0; border-top:7px solid transparent; border-bottom:7px solid transparent; border-left:11px solid ${INK}; vertical-align:middle; margin-left:2px;"></span>
                        </td>
                        <td style="padding-left:10px; vertical-align:middle; font-size:17px; font-weight:800; letter-spacing:1.2px; color:${INK};">
                          CallsFlow
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="background:${CARD}; border-radius:18px; overflow:hidden; box-shadow:0 4px 24px rgba(14,14,14,0.06); border:1px solid ${BORDER};">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:${HEADER_BG};">
                <tr>
                  <td style="padding:36px 40px 28px 40px; color:#ffffff;">
                    <div style="font-size:12px; font-weight:700; letter-spacing:1.6px; color:${BRAND}; margin-bottom:12px;">
                      Account security
                    </div>
                    <div style="font-size:26px; line-height:1.25; font-weight:700; color:#ffffff; margin-bottom:6px;">
                      Reset your password
                    </div>
                    <div style="font-size:14px; line-height:1.55; color:#adaaaa;">
                      Hi ${safeName}, we received a request to reset your CallsFlow password.
                    </div>
                  </td>
                </tr>
              </table>

              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td style="padding:30px 40px 14px 40px; font-size:15px; line-height:1.6; color:${INK};">
                    <p style="margin:0 0 18px 0; color:${INK_SOFT};">
                      Select the button below to choose a new password. For your security, this link expires in 1 hour and can only be used once.
                    </p>
                    ${googleHintHtml}
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="border-radius:10px; background:${BRAND};">
                          <a href="${safeResetUrl}" style="display:inline-block; padding:13px 22px; color:${INK}; text-decoration:none; font-size:14px; font-weight:800;">
                            Choose new password
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <tr>
                  <td style="padding:12px 40px 0 40px;">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:${BG}; border:1px solid ${BORDER}; border-left:3px solid ${BRAND_DARK}; border-radius:10px;">
                      <tr>
                        <td style="padding:14px 18px; font-size:13px; line-height:1.6; color:${INK_SOFT};">
                          Didn't request this change? You can safely ignore this email — your account remains secure and your current sign-in method won't change.
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <tr>
                  <td style="padding:24px 40px 36px 40px; font-size:13px; line-height:1.6; color:${MUTED};">
                    Need help? Reply directly to this email and our support team will assist you.<br/>
                    <strong style="color:${INK};">— The CallsFlow Team</strong>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildPasswordResetEmailText({ name, resetUrl, googleOnly }) {
  const lines = [
    `Hi ${name || 'there'},`,
    '',
    'We received a request to reset the password for your CallsFlow account.',
    'Open the link below to choose a new password (expires in 1 hour):',
    resetUrl,
    '',
  ];
  if (googleOnly) {
    lines.push(
      'Note: Your account is currently connected with Google Sign-In. Setting a password lets you sign in with either Google or your email and password.',
      '',
    );
  }
  lines.push(
    "If you didn't request this change, you can safely ignore this email.",
    '',
    '— The CallsFlow Team',
  );
  return lines.join('\n');
}

async function postForgotPassword(req, res) {
  if (!admin) {
    return res.status(503).json({ error: 'Authentication service is temporarily unavailable.' });
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }

  if (!checkEmailRateLimit(email)) {
    return res.status(429).json({
      error: 'Too many reset requests for this email. Please check your inbox or try again in a few minutes.',
    });
  }

  try {
    let userRecord = null;
    try {
      userRecord = await admin.auth().getUserByEmail(email);
    } catch (lookupErr) {
      if (lookupErr?.code === 'auth/user-not-found' || lookupErr?.code === 'auth/invalid-email') {
        return res.json({ ok: true });
      }
      throw lookupErr;
    }

    if (!userRecord || userRecord.disabled) {
      return res.json({ ok: true });
    }

    const firebaseLink = await admin.auth().generatePasswordResetLink(email);
    const parsedFirebaseUrl = new URL(firebaseLink);
    const oobCode = parsedFirebaseUrl.searchParams.get('oobCode');
    if (!oobCode) {
      throw new Error('Firebase did not return a password reset action code.');
    }

    const { emailOrigin, devOrigin } = resolveResetEmailOrigins(req);
    const resetPath = `/reset-password?oobCode=${encodeURIComponent(oobCode)}`;
    const resetUrl = `${emailOrigin}${resetPath}`;

    if (process.env.NODE_ENV !== 'production' && devOrigin) {
      console.log(`[AuthEmail] Dev password reset link for ${email}: ${devOrigin}${resetPath}`);
    }

    let profileName = '';
    try {
      const profile = await getUserDoc(userRecord.uid);
      profileName = String(profile?.fullName || profile?.name || profile?.displayName || '').trim();
    } catch {
      // Non-fatal; fall back to Firebase displayName
    }

    const name = profileName || String(userRecord.displayName || '').trim() || email.split('@')[0] || 'there';
    const providers = Array.isArray(userRecord.providerData)
      ? userRecord.providerData.map((p) => p?.providerId).filter(Boolean)
      : [];
    const googleOnly = providers.includes('google.com') && !providers.includes('password');

    if (!SMTP_USER || !process.env.SMTP_PASS) {
      console.warn('[AuthEmail] SMTP not configured; instructing client to use Firebase fallback mailer.');
      return res.json({ ok: true, fallbackClientReset: true });
    }

    await sendMail({
      to: email,
      from: `"CallsFlow" <${SMTP_USER}>`,
      subject: 'Reset your CallsFlow password',
      text: buildPasswordResetEmailText({ name, resetUrl, googleOnly }),
      html: buildPasswordResetEmailHtml({ name, resetUrl, googleOnly }),
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('[AuthEmail] postForgotPassword failed:', err?.message || err);
    return res.status(500).json({
      error: 'Could not send password reset email right now. Please try again in a moment.',
    });
  }
}

function formatChangedAt(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'America/New_York',
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toUTCString();
  }
}

function buildPasswordChangedEmailHtml({ name, changedAt, recoverUrl, method }) {
  const safeName = escapeHtml(name || 'there');
  const safeChangedAt = escapeHtml(changedAt);
  const safeRecoverUrl = escapeHtml(recoverUrl);
  const safeMethod = escapeHtml(method);
  const BRAND = '#25f425';
  const BG = '#f4f6f5';
  const CARD = '#ffffff';
  const INK = '#0e0e0e';
  const INK_SOFT = '#4b5563';
  const MUTED = '#6b7280';
  const BORDER = '#e5e7eb';
  const HEADER_BG = '#0e0e0e';
  const WARN = '#b45309';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Your CallsFlow password was changed</title>
</head>
<body style="margin:0; padding:0; background:${BG}; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; color:${INK}; -webkit-font-smoothing:antialiased;">
  <div style="display:none; font-size:0; line-height:0; max-height:0; max-width:0; opacity:0; overflow:hidden;">
    The password for your CallsFlow account was just changed.
  </div>
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:${BG}; padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="600" style="max-width:600px; width:100%;">
          <tr>
            <td style="padding:0 4px 18px 4px;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="display:inline-block; vertical-align:middle;">
                <tr>
                  <td style="width:34px; height:34px; background:${BRAND}; border-radius:9px; vertical-align:middle; text-align:center; line-height:34px;">
                    <span style="display:inline-block; width:0; height:0; border-top:7px solid transparent; border-bottom:7px solid transparent; border-left:11px solid ${INK}; vertical-align:middle; margin-left:2px;"></span>
                  </td>
                  <td style="padding-left:10px; vertical-align:middle; font-size:17px; font-weight:800; letter-spacing:1.2px; color:${INK};">
                    CallsFlow
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:${CARD}; border-radius:18px; overflow:hidden; box-shadow:0 4px 24px rgba(14,14,14,0.06); border:1px solid ${BORDER};">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:${HEADER_BG};">
                <tr>
                  <td style="padding:36px 40px 28px 40px; color:#ffffff;">
                    <div style="font-size:12px; font-weight:700; letter-spacing:1.6px; color:${BRAND}; margin-bottom:12px;">
                      Account security
                    </div>
                    <div style="font-size:26px; line-height:1.25; font-weight:700; color:#ffffff; margin-bottom:6px;">
                      Your password was changed
                    </div>
                    <div style="font-size:14px; line-height:1.55; color:#adaaaa;">
                      Hi ${safeName}, this is a confirmation that your CallsFlow password was updated.
                    </div>
                  </td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td style="padding:30px 40px 6px 40px;">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:${BG}; border:1px solid ${BORDER}; border-radius:10px;">
                      <tr>
                        <td style="padding:14px 18px; font-size:14px; line-height:1.7; color:${INK_SOFT};">
                          <strong style="color:${INK};">When:</strong> ${safeChangedAt}<br/>
                          <strong style="color:${INK};">How:</strong> ${safeMethod}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:18px 40px 6px 40px; font-size:15px; line-height:1.6; color:${INK_SOFT};">
                    <p style="margin:0 0 12px 0;">If you made this change, no further action is needed. You can now sign in with your new password.</p>
                    <p style="margin:0 0 18px 0; color:${WARN}; font-weight:600;">
                      Didn't change your password? Secure your account right away by resetting it, then reply to this email so our team can help.
                    </p>
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="border-radius:10px; background:${INK};">
                          <a href="${safeRecoverUrl}" style="display:inline-block; padding:12px 20px; color:#ffffff; text-decoration:none; font-size:14px; font-weight:700;">
                            Secure my account
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:24px 40px 36px 40px; font-size:13px; line-height:1.6; color:${MUTED};">
                    This is an automated security notice sent to keep your account safe.<br/>
                    <strong style="color:${INK};">— The CallsFlow Team</strong>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildPasswordChangedEmailText({ name, changedAt, recoverUrl, method }) {
  return [
    `Hi ${name || 'there'},`,
    '',
    'This is a confirmation that the password for your CallsFlow account was changed.',
    `When: ${changedAt}`,
    `How: ${method}`,
    '',
    'If you made this change, no further action is needed.',
    "Didn't change your password? Secure your account right away:",
    recoverUrl,
    'Then reply to this email so our team can help.',
    '',
    '— The CallsFlow Team',
  ].join('\n');
}

/**
 * Sends the "your password was changed" security notice.
 * Never throws — a notification failure must not fail the password change itself.
 */
async function sendPasswordChangedEmail({ req, email, uid, method }) {
  try {
    if (!email || !SMTP_USER || !process.env.SMTP_PASS) return false;

    let name = '';
    if (uid) {
      try {
        const profile = await getUserDoc(uid);
        name = String(profile?.fullName || profile?.name || profile?.displayName || '').trim();
      } catch {
        // non-fatal
      }
    }
    if (!name && admin) {
      try {
        const record = uid ? await admin.auth().getUser(uid) : await admin.auth().getUserByEmail(email);
        name = String(record?.displayName || '').trim();
      } catch {
        // non-fatal
      }
    }
    name = name || email.split('@')[0] || 'there';

    const { emailOrigin } = resolveResetEmailOrigins(req);
    const recoverUrl = `${emailOrigin}/forgot-password?email=${encodeURIComponent(email)}`;
    const payload = { name, changedAt: formatChangedAt(), recoverUrl, method };

    await sendMail({
      to: email,
      from: `"CallsFlow" <${SMTP_USER}>`,
      subject: 'Your CallsFlow password was changed',
      text: buildPasswordChangedEmailText(payload),
      html: buildPasswordChangedEmailHtml(payload),
    });
    return true;
  } catch (err) {
    console.warn('[AuthEmail] Password changed notice failed:', err?.message || err);
    return false;
  }
}

/**
 * Authenticated: send the "password changed" security email to the signed-in user.
 * Called after an in-app change (Settings) or right after completing an emailed reset
 * (the client proves success by signing in with the new password first).
 */
async function postPasswordChangedNotice(req, res) {
  const email = String(req.user?.email || '').trim().toLowerCase();
  if (!email) {
    return res.status(400).json({ error: 'No email address is available for this account.' });
  }
  const method = req.body?.method === 'reset'
    ? 'Password reset via emailed link'
    : 'Changed from account settings';
  const notified = await sendPasswordChangedEmail({
    req,
    email,
    uid: req.user?.uid,
    method,
  });
  return res.json({ ok: true, notified });
}

module.exports = {
  postForgotPassword,
  postPasswordChangedNotice,
};
