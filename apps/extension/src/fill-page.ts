// The function that fills a login form. The popup runs it inside the page with
// chrome.scripting.executeScript, only after the person clicks Fill, and only in the top frame.
// It's sent to the page as source text, so it must not use anything from outside its own body.

export const FILL_RESULT = { FILLED: "filled", NO_PASSWORD_FIELD: "noPasswordField", PAGE_CHANGED: "pageChanged" } as const;
export type FillResult = (typeof FILL_RESULT)[keyof typeof FILL_RESULT];

/**
 * Fills the visible password field and the username field before it.
 * Input: the login, and the page the popup checked it against ("https:", "github.com").
 * Output: "filled", "noPasswordField", or "pageChanged" when the tab moved to another site after
 * the check: then nothing is filled, so a redirect can't collect the password.
 */
export function fillLoginForm(username: string, password: string, expectedProtocol: string, expectedHost: string): FillResult {
  const host = location.hostname.toLowerCase().replace(/^www\./, "");
  if (location.protocol !== expectedProtocol || host !== expectedHost) return "pageChanged";

  const isUsable = (input: HTMLInputElement) => !input.disabled && !input.readOnly && input.getClientRects().length > 0;
  const passwordField = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="password"]')).find(isUsable);
  if (!passwordField) return "noPasswordField";

  // The username is the field marked as one, or else the last text field before the password.
  const scope = passwordField.form ?? document;
  const textFields = Array.from(scope.querySelectorAll<HTMLInputElement>('input[type="text"], input[type="email"], input[type="tel"], input:not([type])')).filter(isUsable);
  const marked = textFields.find((input) => input.autocomplete === "username" || input.autocomplete === "email");
  const before = textFields.filter((input) => input.compareDocumentPosition(passwordField) & Node.DOCUMENT_POSITION_FOLLOWING);
  const usernameField = marked ?? before.at(-1);

  // Through the value setter and real events, so sites built with React and the like notice.
  const setValue = (input: HTMLInputElement, value: string) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  if (usernameField && username) setValue(usernameField, username);
  setValue(passwordField, password);
  return "filled";
}
