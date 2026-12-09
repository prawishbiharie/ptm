import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { LegalList, LegalSection, LegalTitle } from "@/components/ui/legal-text";
import { LEGAL_UPDATED, getLegalContact } from "@/server/legal";

export const metadata = { title: "Terms of Use · PTM" };

async function Terms() {
  await connection();
  const { operator, email } = getLegalContact();
  return (
    <article>
      <LegalTitle updated={LEGAL_UPDATED}>Terms of Use</LegalTitle>
      <p className="text-sm leading-relaxed text-fg-2">
        These terms are the agreement between you and {operator} (“we”) about PTM, the project and task management service we run. By creating an account or using PTM
        you agree to them. If you do not agree, do not use PTM.
      </p>

      <LegalSection title="Your account">
        <LegalList>
          <li>You must be at least 16 years old, and give us a real name and an email address you control.</li>
          <li>You are responsible for your password and for what happens under your account. Tell us if you think someone else has access to it.</li>
          <li>One account is for one person. Do not share it.</li>
        </LegalList>
      </LegalSection>

      <LegalSection title="Workspaces and who can see what">
        <p>
          Your work lives in Workspaces. The people in a Workspace can see its projects, tasks, comments and activity, according to their role (Owner, Admin, Member). Owners
          and Admins also manage the Workspace: they can invite and remove people, change roles, export the Workspace’s data and delete the Workspace. Be sure you are
          comfortable with who you invite and what you put in a shared Workspace.
        </p>
      </LegalSection>

      <LegalSection title="Your content">
        <p>
          What you put into PTM (tasks, descriptions, comments and so on) stays yours. You give us permission to store it and show it to the people in your Workspace, only
          as needed to run PTM for you. You promise you have the right to put it there.
        </p>
      </LegalSection>

      <LegalSection title="What you may not do">
        <LegalList>
          <li>Break the law, or use PTM to harm, harass or deceive others.</li>
          <li>Upload malware, or try to get into accounts, Workspaces or systems that are not yours.</li>
          <li>Overload or disrupt PTM, or work around its limits and security (for example by automated sign-ups or scraping).</li>
          <li>Resell or sublicense PTM, or pretend to be someone else.</li>
        </LegalList>
        <p>If you break these rules we may limit or close your account, and we will tell you why when we can.</p>
      </LegalSection>

      <LegalSection title="Availability and changes">
        <p>
          PTM is provided “as is” and “as available”. We work to keep it running and your data safe and we keep backups, but we cannot promise it will always be available
          or free of mistakes. Keep your own copy of anything you cannot afford to lose: Owners and Admins can export a Workspace at any time from Workspace settings. We may
          change or remove features, and we will try to warn you about changes that matter.
        </p>
      </LegalSection>

      <LegalSection title="Ending your use">
        <p>
          You can delete your account at any time in Account settings. We may end the service or an account with reasonable notice, or immediately for serious or repeated
          breaches of these terms.
        </p>
      </LegalSection>

      <LegalSection title="Our responsibility">
        <p>
          To the extent the law allows, we are not liable for indirect or consequential losses, lost profits or lost data, and our total liability for anything arising from
          PTM is limited to the amount you paid us for it in the 12 months before the problem (which is nothing while PTM is free). Nothing here limits liability that cannot
          be limited by law.
        </p>
      </LegalSection>

      <LegalSection title="Changes to these terms">
        <p>
          We may update these terms. The date at the top shows the latest version. If a change is significant we will tell you in PTM or by email before it applies; using
          PTM after that means you accept the new terms.
        </p>
      </LegalSection>

      <LegalSection title="Privacy and contact">
        <p>
          How we handle personal data is described in the <Link href="/privacy" className="text-accent-text hover:underline">Privacy Policy</Link>.
          {email ? (
            <>
              {" "}Questions about these terms: <a href={`mailto:${email}`} className="text-accent-text hover:underline">{email}</a>.
            </>
          ) : (
            " Questions about these terms: ask the person who invited you or runs this installation."
          )}
        </p>
      </LegalSection>
    </article>
  );
}

export default function TermsPage() {
  return (
    <Suspense>
      <Terms />
    </Suspense>
  );
}
