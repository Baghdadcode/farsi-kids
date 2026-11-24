/** Tillbaka från Google/Apple: servern skickar hit med `#token=…` eller `#oauth_error=…`. */
export interface OAuthReturn {
  token: string | null;
  error: string | null;
}

/** Läser och tar bort fragmentet (så att token inte ligger kvar i adressfältet eller historiken). */
export function takeOAuthReturn(loc: Location = window.location, hist: History = window.history): OAuthReturn {
  const params = new URLSearchParams(loc.hash.replace(/^#/, ''));
  const token = params.get('token');
  const error = params.get('oauth_error');
  if (token || error) hist.replaceState(hist.state, '', loc.pathname + loc.search);
  return { token, error };
}
