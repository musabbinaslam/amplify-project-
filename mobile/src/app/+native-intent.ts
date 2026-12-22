/**
 * Links that open the app from outside. Stripe and the identity check come back to
 * callsflow://billing?… and callsflow://persona?… (through the backend's
 * /api/public/app-return page); those are not screens, so send them to the ones that
 * finish the job. Everything else is left to the router.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const match = path.match(/^(?:[a-z][a-z0-9+.-]*:\/\/)?\/?(billing|persona)\/?(\?.*)?$/i);
    if (!match) return path;
    const query = match[2] ?? '';
    return match[1].toLowerCase() === 'billing' ? `/wallet${query}` : `/verify${query}`;
  } catch {
    return path;
  }
}
