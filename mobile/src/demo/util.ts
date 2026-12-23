export type DemoRequest = {
  method: string;
  path: string;
  /** Regex capture groups from the matched pattern. */
  params: string[];
  query: Record<string, string>;
  body: any;
};

/**
 * One fake endpoint for sample-data mode. `path` is matched against the URL
 * path without the query string; a string must match exactly.
 */
export type DemoHandler = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string | RegExp;
  handle: (req: DemoRequest) => unknown;
};

/** ISO timestamp `minutes` ago, for fixtures that should always look recent. */
export const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
export const daysAgo = (days: number, hour = 14, minute = 5) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};
