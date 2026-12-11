import "server-only";

export type EmailContent = { subject: string; text: string; html: string };

const escape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** One plain, readable layout for every email: a heading, a paragraph, one button and a note. */
function layout({ heading, paragraphs, button, note }: { heading: string; paragraphs: string[]; button?: { label: string; url: string }; note?: string }) {
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f6f7;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1c1c1f">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:8px;padding:28px">
<h1 style="font-size:18px;font-weight:600;margin:0 0 16px">${escape(heading)}</h1>
${paragraphs.map((p) => `<p style="font-size:14px;line-height:1.5;margin:0 0 14px">${escape(p)}</p>`).join("\n")}
${button ? `<p style="margin:22px 0"><a href="${escape(button.url)}" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;font-size:14px;font-weight:500;padding:10px 16px;border-radius:6px">${escape(button.label)}</a></p>
<p style="font-size:12px;line-height:1.5;color:#6b6b73;margin:0 0 14px;word-break:break-all">Or open this link: ${escape(button.url)}</p>` : ""}
${note ? `<p style="font-size:12px;line-height:1.5;color:#6b6b73;margin:0">${escape(note)}</p>` : ""}
</div></body></html>`;
  const text = [heading, "", ...paragraphs.flatMap((p) => [p, ""]), ...(button ? [`${button.label}: ${button.url}`, ""] : []), ...(note ? [note] : [])].join("\n").trim();
  return { html, text };
}

export function inviteEmail(input: { workspaceName: string; invitedBy: string; roleLabel: string; url: string; validDays: number }): EmailContent {
  const { html, text } = layout({
    heading: `Join ${input.workspaceName} on PTM`,
    paragraphs: [`${input.invitedBy} invited you to the Workspace “${input.workspaceName}” as ${input.roleLabel}.`],
    button: { label: "Accept the invitation", url: input.url },
    note: `The link works for ${input.validDays} days. If you were not expecting this, you can ignore the email.`,
  });
  return { subject: `${input.invitedBy} invited you to ${input.workspaceName}`, text, html };
}

export function passwordResetEmail(input: { name: string; url: string; validMinutes: number }): EmailContent {
  const { html, text } = layout({
    heading: "Reset your password",
    paragraphs: [`Hi ${input.name}, someone asked to reset the password for your PTM account. Use the button below to choose a new one.`],
    button: { label: "Choose a new password", url: input.url },
    note: `The link works for ${input.validMinutes} minutes and only once. If you did not ask for this, ignore the email: your password stays as it is.`,
  });
  return { subject: "Reset your PTM password", text, html };
}

/** Sent when something about two-factor authentication changed, or a recovery code was used, so a stranger's change is noticed. */
export function securityNoticeEmail(input: { name: string; what: string }): EmailContent {
  const { html, text } = layout({
    heading: "A security setting on your account changed",
    paragraphs: [`Hi ${input.name}, ${input.what}.`],
    note: "If this was you, nothing more is needed. If it was not, change your password now in Account settings and sign out of the devices you do not recognize.",
  });
  return { subject: "PTM security notice", text, html };
}

export function notificationEmail(input: {
  kind: "mention" | "assignment" | "reminder";
  actorName: string;
  taskKey: string;
  taskTitle: string;
  projectName: string;
  snippet: string;
  url: string;
  accountUrl: string;
}): EmailContent {
  if (input.kind === "reminder") {
    const { html, text } = layout({
      heading: "Reminder",
      paragraphs: [`You asked to be reminded about ${input.taskKey} “${input.taskTitle}” in ${input.projectName}.`],
      button: { label: "Open the task", url: input.url },
      note: `You get these emails for your own reminders, mentions and assignments. To stop them, turn them off in your account settings: ${input.accountUrl}`,
    });
    return { subject: `Reminder: ${input.taskKey} ${input.taskTitle}`, text, html };
  }
  const what =
    input.kind === "mention"
      ? `${input.actorName} mentioned you in a comment on ${input.taskKey} “${input.taskTitle}” in ${input.projectName}.`
      : `${input.actorName} assigned you ${input.taskKey} “${input.taskTitle}” in ${input.projectName}.`;
  const { html, text } = layout({
    heading: input.kind === "mention" ? `${input.actorName} mentioned you` : `${input.actorName} assigned you a task`,
    paragraphs: [what, ...(input.snippet ? [`“${input.snippet}”`] : [])],
    button: { label: "Open the task", url: input.url },
    note: `You get these emails when someone mentions you or assigns you a task. To stop them, turn them off in your account settings: ${input.accountUrl}`,
  });
  const subject = input.kind === "mention" ? `${input.actorName} mentioned you on ${input.taskKey}: ${input.taskTitle}` : `${input.actorName} assigned you ${input.taskKey}: ${input.taskTitle}`;
  return { subject, text, html };
}

export function verifyEmailEmail(input: { name: string; url: string }): EmailContent {
  const { html, text } = layout({
    heading: "Confirm your email address",
    paragraphs: [`Hi ${input.name}, confirm that this is your email address for PTM.`],
    button: { label: "Confirm my email", url: input.url },
    note: "The link works for 24 hours. If you did not ask for this, ignore the email.",
  });
  return { subject: "Confirm your PTM email address", text, html };
}

/** Sent to the current address when someone asks to change it: the change only goes ahead if this is confirmed. */
export function changeEmailConfirmEmail(input: { name: string; newEmail: string; url: string }): EmailContent {
  const { html, text } = layout({
    heading: "Confirm the change of your email address",
    paragraphs: [`Hi ${input.name}, a request was made to change the email address of your PTM account to ${input.newEmail}. Confirm it to go ahead; we then send a link to the new address to finish.`],
    button: { label: "Confirm the change", url: input.url },
    note: "The link works for 24 hours. If this was not you, ignore the email and your address stays as it is. You may want to change your password.",
  });
  return { subject: "Confirm your PTM email address change", text, html };
}
