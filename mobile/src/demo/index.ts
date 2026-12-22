import { ApiError } from '@/lib/errors';
import { coreHandlers } from './core';
import { agentHandlers } from './agent';
import { agentExtraHandlers } from './agentExtra';
import { adminHandlers } from './admin';
import { adminExtraHandlers } from './adminExtra';
import { authHandlers } from './auth';

import type { DemoHandler } from './util';

export * from './util';

const handlers: DemoHandler[] = [...coreHandlers, ...authHandlers, ...agentHandlers, ...agentExtraHandlers, ...adminHandlers, ...adminExtraHandlers];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Answers an API call from sample data. Unknown endpoints fail loudly so gaps are visible. */
export async function demoFetch<T>(path: string, options: { method?: string; body?: unknown; query?: Record<string, unknown> } = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const [rawPath, rawQuery = ''] = path.split('?');
  const query: Record<string, string> = {};
  new URLSearchParams(rawQuery).forEach((v, k) => (query[k] = v));
  for (const [k, v] of Object.entries(options.query ?? {})) {
    if (v !== undefined && v !== null && v !== '') query[k] = String(v);
  }
  await wait(120);
  for (const h of handlers) {
    if ((h.method ?? 'GET') !== method) continue;
    const match = typeof h.path === 'string' ? (h.path === rawPath ? [rawPath] : null) : rawPath.match(h.path);
    if (!match) continue;
    const result = h.handle({ method, path: rawPath, params: Array.from(match).slice(1), query, body: options.body });
    return JSON.parse(JSON.stringify(result ?? null)) as T;
  }
  throw new ApiError(`No sample data for ${method} ${rawPath}`, 404);
}
