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
