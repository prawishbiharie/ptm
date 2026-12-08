/** Email (SMTP) settings shared by the server and the settings form. */

export const smtpSecurityOptions = [
  { value: "starttls", label: "STARTTLS", port: 587, hint: "Usual port 587" },
  { value: "tls", label: "SSL/TLS", port: 465, hint: "Usual port 465" },
  { value: "none", label: "None", port: 25, hint: "Not encrypted; only for a trusted local server" },
] as const;

export type SmtpSecurityValue = (typeof smtpSecurityOptions)[number]["value"];

/** What the settings page may know about the saved settings. The password never leaves the server. */
export type EmailSettingsView = {
  host: string;
  port: number;
  security: SmtpSecurityValue;
  username: string;
  hasPassword: boolean;
  fromEmail: string;
  fromName: string;
  enabled: boolean;
};

export type EmailSettingsInput = {
  host: string;
  port: number;
  security: string;
  username: string;
  /** Empty keeps the saved password (and clears it when the username is empty). */
  password: string;
  fromEmail: string;
  fromName: string;
  enabled: boolean;
};

export type EmailSettingsResult = { ok: true } | { ok: false; error: string };
