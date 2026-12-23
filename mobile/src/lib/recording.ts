import { withToken } from './api';

const SID = /RE[0-9a-f]{32}/i;

/** Twilio recording SID from a log row, or null when the call has no recording. */
export function recordingSidOf(row: { recordingSid?: string | null; recordingUrl?: string | null } | null | undefined) {
  if (!row) return null;
  if (row.recordingSid && SID.test(row.recordingSid)) return row.recordingSid.match(SID)![0];
  return row.recordingUrl?.match(SID)?.[0] ?? null;
}

/** Playable URL for a call recording (served by the backend, never Twilio directly). */
export async function recordingPlaybackUrl(row: { recordingSid?: string | null; recordingUrl?: string | null }) {
  const sid = recordingSidOf(row);
  return sid ? withToken(`/api/voice/recording/${sid}`) : null;
}
