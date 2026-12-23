import { API_URL, DEMO } from './config';
import { currentAuth } from './firebase';
import { demoFetch } from '@/demo';
import { ApiError } from './errors';

export { ApiError };

/** Fresh Firebase ID token for the signed-in user, or null when signed out. */
export async function getIdToken(forceRefresh = false): Promise<string | null> {
  if (DEMO) return 'demo-token';
  const user = currentAuth()?.currentUser;
  if (!user) return null;
  return user.getIdToken(forceRefresh);
}

type Options = Omit<RequestInit, 'body'> & {
  body?: unknown;
  /** Query params; empty values are dropped. */
  query?: Record<string, string | number | boolean | null | undefined>;
  /** Skip the Authorization header (public endpoints). */
  anonymous?: boolean;
};

export function apiUrl(path: string, query?: Options['query']) {
  const url = `${API_URL}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return qs ? `${url}${url.includes('?') ? '&' : '?'}${qs}` : url;
}

/** Adds ?token= for URLs that a media player or browser opens directly. */
export async function withToken(pathOrUrl: string) {
  const url = /^https?:\/\//.test(pathOrUrl) ? pathOrUrl : apiUrl(pathOrUrl);
  const token = await getIdToken();
  return token ? `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}` : url;
}

async function send(url: string, options: Options, token: string | null) {
  const headers = new Headers(options.headers as HeadersInit | undefined);
  if (token && !options.anonymous) headers.set('Authorization', `Bearer ${token}`);
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.body);
  }
  const { query: _query, anonymous: _anonymous, ...init } = options;
  return fetch(url, { ...init, headers, body });
}

/**
 * Calls the CallsFlow API with the user's token. Retries once with a refreshed
 * token on 401. Throws ApiError with the server's message otherwise.
 */
export async function api<T = unknown>(path: string, options: Options = {}): Promise<T> {
  if (DEMO) return demoFetch<T>(path, options);
  const url = apiUrl(path, options.query);
  let res: Response;
  try {
    res = await send(url, options, options.anonymous ? null : await getIdToken());
    if (res.status === 401 && !options.anonymous) {
      res = await send(url, options, await getIdToken(true));
    }
  } catch {
    throw new ApiError('No connection. Check your internet and try again.', 0);
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const message = (data as { error?: string } | null)?.error || res.statusText || `Request failed (${res.status})`;
    throw new ApiError(message, res.status, data);
  }
  return data as T;
}

/** Same as api() but also returns response headers (for cursor pagination). */
export async function apiWithHeaders<T = unknown>(path: string, options: Options = {}): Promise<{ data: T; headers: Headers }> {
  if (DEMO) return { data: await demoFetch<T>(path, options), headers: new Headers() };
  const url = apiUrl(path, options.query);
  let res = await send(url, options, await getIdToken());
  if (res.status === 401) res = await send(url, options, await getIdToken(true));
  const data = (await res.json().catch(() => null)) as T;
  if (!res.ok) throw new ApiError((data as { error?: string } | null)?.error || `Request failed (${res.status})`, res.status, data);
  return { data, headers: res.headers };
}

export const errorMessage = (err: unknown, fallback = 'Something went wrong. Try again.') =>
  err instanceof Error && err.message ? err.message : fallback;
