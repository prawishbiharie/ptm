import { Suspense } from "react";
import { connection } from "next/server";
import { LegalList, LegalSection, LegalTitle } from "@/components/ui/legal-text";
import { LEGAL_UPDATED, getLegalContact } from "@/server/legal";

export const metadata = { title: "Privacy Policy · PTM" };

async function Privacy() {
  await connection();
  const { operator, email } = getLegalContact();
  return (
    <article>
      <LegalTitle updated={LEGAL_UPDATED}>Privacy Policy</LegalTitle>
      <p className="text-sm leading-relaxed text-fg-2">
        {operator} (“we”) runs PTM and is responsible for the personal data described here. We keep it short and plain: what we store, why, who can see it and what you can do
        about it.
      </p>

      <LegalSection title="What we store">
        <LegalList>
          <li><strong className="font-medium text-fg">Your account:</strong> your name, your email address and a one-way scrambled form of your password (we cannot read your password). An optional picture if you add one.</li>
          <li><strong className="font-medium text-fg">Your work:</strong> everything you put in PTM, such as projects, tasks, descriptions, comments, labels, and the history of who changed what and when.</li>
          <li><strong className="font-medium text-fg">Sign-in records:</strong> for each device you are signed in on, the browser type, the network address and the time, so you can see and end your sessions in Account settings.</li>
          <li><strong className="font-medium text-fg">Invitations and notifications:</strong> the email addresses people invite, and the notifications we create for you (mentions, assignments).</li>
        </LegalList>
        <p>We do not use advertising or analytics trackers, and we do not sell personal data.</p>
      </LegalSection>

      <LegalSection title="Why we use it">
        <p>
          To provide PTM: to sign you in, show your work to the people you share it with, send the emails you ask for, keep the service secure and prevent abuse (for example
          by limiting repeated sign-in attempts), and to fix problems. We process this data because it is needed to run the service you asked for, and for our legitimate
          interest in keeping it secure.
        </p>
      </LegalSection>

      <LegalSection title="Cookies and local storage">
        <p>
          PTM sets one cookie that keeps you signed in (strictly necessary, removed when you sign out or it expires after 30 days). Your browser’s local storage also holds
          your theme and whether the sidebar is open. There are no tracking or advertising cookies, so there is no cookie banner.
        </p>
      </LegalSection>

      <LegalSection title="Who can see your data">
        <LegalList>
          <li>
            <strong className="font-medium text-fg">People in your Workspaces</strong> see your name, picture and email address, and your tasks, comments and activity in that
            Workspace. Owners and Admins can also export the Workspace’s data, which includes it.
          </li>
          <li>
            <strong className="font-medium text-fg">Email:</strong> invitations, password resets, verification links and notification emails are sent through the mail server
            that an Owner or Admin set up for the Workspace (or for this installation). That server’s provider handles the address and the message.
          </li>
          <li>
            <strong className="font-medium text-fg">Hosting:</strong> PTM runs on servers we control or rent. The provider hosts the data and the backups but does not use it for
            its own purposes.
          </li>
          <li>We share data with authorities only when the law requires it.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <p>
          Your account and work stay until you or your Workspace’s Owner delete them. Deleted tasks, projects and comments stay in the Trash for 30 days (tasks and projects can be restored from there); after
          that they are erased permanently. When you delete your account, the login, sessions and password are removed and your name and email are replaced, so what you wrote in
          shared Workspaces reads “Deleted user”. A Workspace with no one else in it is deleted with you. When an Owner deletes a Workspace, it disappears for everyone at once and can be restored by that Owner for
          30 days; after that it is erased permanently. Backups made before a deletion are overwritten as they rotate, within about two weeks.
        </p>
      </LegalSection>

      <LegalSection title="Security">
        <p>
          Connections use HTTPS, passwords are stored only as one-way hashes, every request is checked against the Workspaces you belong to, and sign-in attempts are
          rate limited. No system is perfectly secure; if we learn of a breach that affects you, we will tell you.
        </p>
      </LegalSection>

      <LegalSection title="Your choices and rights">
        <LegalList>
          <li>Change your name or password, see and end your sessions, and choose whether you get notification emails, in Account settings.</li>
          <li>Delete your account yourself in Account settings.</li>
          <li>
            Ask us for a copy of your personal data, to correct it, or to delete it, and object to or limit how we use it, by contacting us below. Workspace Owners and Admins
            can export their Workspace’s data themselves.
          </li>
          <li>You may complain to your local data protection authority.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>
          We may update this policy; the date at the top shows the latest version, and we will tell you about changes that matter.
          {email ? (
            <>
              {" "}To contact us about your data: <a href={`mailto:${email}`} className="text-accent-text hover:underline">{email}</a>.
            </>
          ) : (
            " To contact us about your data, ask the person who invited you or runs this installation."
          )}
        </p>
      </LegalSection>
    </article>
  );
}

export default function PrivacyPage() {
  return (
    <Suspense>
      <Privacy />
    </Suspense>
  );
}
