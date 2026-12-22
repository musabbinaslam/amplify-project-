import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { api, ApiError } from '@/lib/api';
import { API_URL, APP_SCHEME, DEMO, persona } from '@/lib/config';

/**
 * Whether this build can run the identity check itself. The hosted flow returns
 * through the app's URL scheme, which a browser tab cannot receive.
 */
export const personaAvailable = DEMO || (Platform.OS !== 'web' && Boolean(persona.templateId && persona.environmentId));

export type PersonaOutcome =
  | { status: 'verified' }
  /** Finished in Persona but not approved yet (still in review). */
  | { status: 'pending'; message: string }
  | { status: 'failed'; message: string }
  | { status: 'cancelled' };

const param = (url: string, key: string) => {
  const match = url.match(new RegExp(`[?&]${key}=([^&#]+)`));
  return match ? decodeURIComponent(match[1]) : null;
};

/** Persona's hosted flow. It finishes on the API, which bounces back into the app (callsflow://persona?inquiryId=…&status=…). */
function hostedFlowUrl(uid: string) {
  const redirect = `${API_URL}/api/public/app-return/persona`;
  return (
    'https://withpersona.com/verify' +
    `?inquiry-template-id=${encodeURIComponent(persona.templateId)}` +
    `&environment-id=${encodeURIComponent(persona.environmentId)}` +
    `&reference-id=${encodeURIComponent(uid)}` +
    `&redirect-uri=${encodeURIComponent(redirect)}`
  );
}

/**
 * Runs the identity check in the system browser sheet, then asks the server to
 * confirm the result with Persona. Only the server can mark an account verified.
 */
export async function runIdentityCheck(uid: string): Promise<PersonaOutcome> {
  let inquiryId: string | null = 'inq_demo0000000001';
  if (!DEMO) {
    const result = await WebBrowser.openAuthSessionAsync(hostedFlowUrl(uid), `${APP_SCHEME}://persona`);
    if (result.type !== 'success' || !result.url) return { status: 'cancelled' };
    inquiryId = param(result.url, 'inquiryId');
    if (!inquiryId) {
      return { status: 'pending', message: 'The check closed before it finished. Start it again to complete it.' };
    }
  }
  return confirmInquiry(inquiryId);
}

const confirmed = new Map<string, Promise<PersonaOutcome>>();

/**
 * Asks the server to confirm one finished check. Also used when the app is opened by the
 * return link itself (callsflow://persona?inquiryId=…), so the same check is only sent once.
 */
export function confirmInquiry(inquiryId: string): Promise<PersonaOutcome> {
  const running = confirmed.get(inquiryId);
  if (running) return running;
  const attempt = sendConfirm(inquiryId);
  confirmed.set(inquiryId, attempt);
  attempt.catch(() => confirmed.delete(inquiryId));
  return attempt;
}

async function sendConfirm(inquiryId: string): Promise<PersonaOutcome> {
  try {
    await api('/api/persona/confirm', { method: 'POST', body: { inquiryId } });
    return { status: 'verified' };
  } catch (err) {
    // 409 = Persona has not approved the check: either still in review or it did not pass.
    if (err instanceof ApiError && err.status === 409) {
      const failed = (err.data as { personaStatus?: string } | undefined)?.personaStatus === 'failed';
      return failed
        ? { status: 'failed', message: 'The identity check didn’t pass. Check that your ID is valid and the photos are clear, then try again.' }
        : { status: 'pending', message: 'Your check is being reviewed. This usually takes a few minutes. Pull down to refresh your status.' };
    }
    throw err;
  }
}
