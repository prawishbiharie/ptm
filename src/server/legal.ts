import "server-only";

/** When the Terms and the Privacy Policy last changed. Update it whenever their text changes. */
export const LEGAL_UPDATED = "8 December 2026";

/**
 * Who runs this installation, for the legal pages. Both come from the host's environment (`LEGAL_OPERATOR_NAME`,
 * `LEGAL_CONTACT_EMAIL`), because whoever deploys PTM is the one the pages are about. Read them only while a
 * request is being handled: they are runtime settings, not build-time ones.
 */
export function getLegalContact() {
  const operator = process.env.LEGAL_OPERATOR_NAME?.trim() || "the operator of this PTM installation";
  const email = process.env.LEGAL_CONTACT_EMAIL?.trim() || null;
  return { operator, email };
}

/**
 * Where the "Send feedback" menu item goes: `FEEDBACK_URL` (a form, a board, a mailto: link) if the host set one,
 * else a mail to `LEGAL_CONTACT_EMAIL`, else nothing (the item is hidden). Read per request, like the other settings.
 */
export function getFeedbackHref() {
  const url = process.env.FEEDBACK_URL?.trim();
  if (url && /^(https?:\/\/|mailto:)/i.test(url)) return url;
  const { email } = getLegalContact();
  return email ? `mailto:${email}?subject=${encodeURIComponent("PTM feedback")}` : null;
}
