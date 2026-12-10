/**
 * Admin notification email for new agency applications ("Start agency" signups).
 *
 * Titan SMTP rejects mail with localhost links, ALL-CAPS banners, or raw external
 * domains (550 5.7.1 spam). This template therefore:
 *  - always links to a public HTTPS CallsFlow origin,
 *  - uses sentence-case copy,
 *  - shows the submitted agency website as non-clickable defanged text.
 */

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveAdminSignupNotifyEmail() {
  return String(process.env.ADMIN_SIGNUP_NOTIFY_EMAIL || 'admin@callsflow.io').trim();
}

/** Public HTTPS web origin for links in emails (never localhost). */
function resolveWebOrigin() {
  const candidates = [
    ...String(process.env.CLIENT_URLS || '').split(',').map((v) => v.trim()),
    String(process.env.CLIENT_URL || '').trim(),
    String(process.env.APP_DASHBOARD_URL || '').trim(),
  ].filter(Boolean);

  for (const raw of candidates) {
    try {
      const parsed = new URL(raw);
      const host = String(parsed.hostname || '').toLowerCase();
      if (
        parsed.protocol === 'https:'
        && host !== 'localhost'
        && host !== '127.0.0.1'
      ) {
        return parsed.origin;
      }
    } catch {
      // try next candidate
    }
  }
  return 'https://www.callsflow.io';
}

function formatSignupProvider(rawProvider) {
  const v = String(rawProvider || '').trim().toLowerCase();
  if (!v) return 'Unknown';
  if (v === 'google.com' || v === 'google') return 'Google';
  if (v === 'password' || v === 'email') return 'Email/Password';
  if (v === 'phone') return 'Phone';
  if (v === 'apple.com') return 'Apple';
  return v;
}

/** Show the submitted website as plain, non-clickable text (avoids SMTP URI filters). */
function formatSubmittedWebsite(rawWebsite) {
  const raw = String(rawWebsite || '').trim();
  if (!raw) return 'Not provided';
  const stripped = raw.replace(/^https?:\/\//i, '').replace(/\/+$/, '').slice(0, 120);
  return stripped.replace(/\./g, ' . ');
}

/**
 * Render a user-supplied email address so Titan's URI blocklist doesn't scan its
 * domain (e.g. "jane @ example . com"). Raw applicant domains in the body caused
 * 550 5.7.1 "Mail contain spam content" rejections.
 */
function formatEmailForAlert(rawEmail) {
  const raw = String(rawEmail || '').trim();
  if (!raw) return 'N/A';
  const at = raw.lastIndexOf('@');
  if (at <= 0) return raw.replace(/\./g, ' . ');
  const local = raw.slice(0, at);
  const domain = raw.slice(at + 1).replace(/\./g, ' . ');
  return `${local} @ ${domain}`;
}

function formatList(value) {
  if (Array.isArray(value)) return value.filter(Boolean).join(', ');
  return String(value || '').trim();
}

function buildAgencySignupSubject({ agencyName }) {
  const name = String(agencyName || '').trim() || 'Unnamed agency';
  return `New agency application: ${name}`;
}

function buildRows(payload) {
  const agencyRows = [
    ['Agency name', payload.agencyName || 'N/A'],
    ['Submitted website', formatSubmittedWebsite(payload.website)],
    ['Status', 'Pending approval'],
    ...(payload.agencyId ? [['Agency ID', payload.agencyId]] : []),
  ];
  const founderRows = [
    ['Founder name', payload.founderName || 'N/A'],
    ['Email', formatEmailForAlert(payload.founderEmail)],
    ['Phone', payload.phone || 'N/A'],
    ['Sign-in method', payload.provider || 'Unknown'],
    ['Selected vertical', formatList(payload.verticals) || 'N/A'],
    ['Weekly spend', payload.weeklySpend || 'N/A'],
    ['Used inbound before', payload.usedInbound || 'N/A'],
    ['Heard about us', payload.hearAbout || 'N/A'],
    ['Submitted', payload.submittedAt || new Date().toISOString()],
    ...(payload.founderUid ? [['UID', payload.founderUid]] : []),
  ];
  return { agencyRows, founderRows };
}

function renderRows(rows, { INK, MUTED, BORDER }) {
  return rows
    .map(([label, value], idx) => `
      <tr>
        <td style="padding:${idx === 0 ? '0' : '12px'} 0 4px 0; font-size:11px; font-weight:700; letter-spacing:0.6px; color:${MUTED};${idx === 0 ? '' : ` border-top:1px solid ${BORDER};`}">
          ${escapeHtml(label)}
        </td>
      </tr>
      <tr>
        <td style="padding:0 0 2px 0; font-size:14px; font-weight:600; color:${INK}; word-break:break-word;">
          ${escapeHtml(value)}
        </td>
      </tr>`)
    .join('');
}

function buildAgencySignupHtml(payload) {
  const BRAND = '#25f425';
  const ACCENT = '#8b5cf6';
  const BG = '#f4f6f5';
  const CARD = '#ffffff';
  const INK = '#0e0e0e';
  const INK_SOFT = '#4b5563';
  const MUTED = '#6b7280';
  const BORDER = '#e5e7eb';
  const HEADER_BG = '#0e0e0e';
  const reviewUrl = escapeHtml(payload.reviewUrl || `${resolveWebOrigin()}/app/admin/agencies`);
  const { agencyRows, founderRows } = buildRows(payload);
  const agencyName = escapeHtml(payload.agencyName || 'A new agency');
  const founderName = escapeHtml(payload.founderName || 'Someone');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>New agency application</title>
</head>
<body style="margin:0; padding:0; background:${BG}; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; color:${INK}; -webkit-font-smoothing:antialiased;">
  <div style="display:none; font-size:0; line-height:0; max-height:0; max-width:0; opacity:0; overflow:hidden;">
    ${founderName} applied to start ${agencyName} on CallsFlow. Review it in the admin panel.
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
                    <div style="font-size:12px; font-weight:700; letter-spacing:1.4px; color:${ACCENT}; margin-bottom:12px;">
                      Agency application
                    </div>
                    <div style="font-size:26px; line-height:1.25; font-weight:700; color:#ffffff; margin-bottom:6px;">
                      ${agencyName} wants to join
                    </div>
                    <div style="font-size:14px; line-height:1.55; color:#adaaaa;">
                      ${founderName} submitted a new agency application. It is waiting for your review.
                    </div>
                  </td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                <tr>
                  <td style="padding:28px 40px 0 40px;">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="border-radius:10px; background:${BRAND};">
                          <a href="${reviewUrl}" style="display:inline-block; padding:12px 20px; color:${INK}; text-decoration:none; font-size:14px; font-weight:800;">
                            Review application
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:22px 40px 0 40px;">
                    <p style="margin:0 0 10px 0; font-size:13px; font-weight:700; color:${INK};">Agency details</p>
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:#f5f3ff; border:1px solid #ddd6fe; border-left:3px solid ${ACCENT}; border-radius:10px;">
                      <tr>
                        <td style="padding:16px 20px;">
                          <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                            ${renderRows(agencyRows, { INK, MUTED, BORDER: '#ddd6fe' })}
                          </table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:20px 40px 0 40px;">
                    <p style="margin:0 0 10px 0; font-size:13px; font-weight:700; color:${INK};">Founder details</p>
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background:${BG}; border:1px solid ${BORDER}; border-left:3px solid ${ACCENT}; border-radius:10px;">
                      <tr>
                        <td style="padding:16px 20px;">
                          <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%">
                            ${renderRows(founderRows, { INK, MUTED, BORDER })}
                          </table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:24px 40px 36px 40px; font-size:13px; line-height:1.6; color:${INK_SOFT};">
                    This is an automated agency application alert from CallsFlow.<br/>
                    <strong style="color:${INK};">— CallsFlow System</strong>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 8px 0 8px; text-align:center; font-size:12px; line-height:1.6; color:${MUTED};">
              You are receiving this because you're configured for CallsFlow signup alerts.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildAgencySignupText(payload) {
  const { agencyRows, founderRows } = buildRows(payload);
  const reviewUrl = payload.reviewUrl || `${resolveWebOrigin()}/app/admin/agencies`;
  return [
    'New CallsFlow agency application',
    '',
    ...agencyRows.map(([k, v]) => `${k}: ${v}`),
    '',
    ...founderRows.map(([k, v]) => `${k}: ${v}`),
    '',
    `Review in admin: ${reviewUrl}`,
  ].join('\n');
}

module.exports = {
  resolveAdminSignupNotifyEmail,
  resolveWebOrigin,
  formatSignupProvider,
  formatSubmittedWebsite,
  formatEmailForAlert,
  buildAgencySignupSubject,
  buildAgencySignupHtml,
  buildAgencySignupText,
};
