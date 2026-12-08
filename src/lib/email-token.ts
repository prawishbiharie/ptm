/**
 * Reads what an emailed verification link is for, so the confirm page can say it before the person
 * clicks. This only DECODES the token (it is signed JSON); it proves nothing, and the server checks the
 * signature again when the link is confirmed.
 */
export type EmailTokenKind =
  /** Confirms that the person owns this address. */
  | "verify"
  /** Sent to the current address: approves a change to `email`. */
  | "change-approve"
  /** Sent to the new address: finishes the change to `email`. */
  | "change-finish";

export type EmailTokenInfo = { kind: EmailTokenKind; email: string };

export function peekEmailToken(token: string): EmailTokenInfo | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as {
      email?: unknown;
      updateTo?: unknown;
      requestType?: unknown;
    };
    if (typeof payload.email !== "string") return null;
    if (typeof payload.updateTo === "string") {
      return { kind: payload.requestType === "change-email-confirmation" ? "change-approve" : "change-finish", email: payload.updateTo };
    }
    return { kind: "verify", email: payload.email };
  } catch {
    return null;
  }
}
