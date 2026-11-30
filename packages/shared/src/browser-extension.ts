// pass1's browser extension talks to the API like the phone and desktop apps: with a bearer
// token, never the web's cookie. Browsers send its requests with an Origin like
// "chrome-extension://abcdefghijklmnopabcdefghijklmnop", which no web page can send, so the server
// recognizes it by that. Firefox gives every install its own random ID, so the scheme is what
// counts, not one ID.

const EXTENSION_ORIGIN = /^(chrome-extension|moz-extension|safari-web-extension):\/\/[a-z0-9-]{1,64}$/;

/** Input: an Origin header, e.g. "moz-extension://1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed". Output: true for a browser extension's. */
export function isExtensionOrigin(origin: string): boolean {
  return EXTENSION_ORIGIN.test(origin);
}
