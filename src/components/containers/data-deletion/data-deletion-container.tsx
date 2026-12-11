import { LegalHeading, LegalPage } from "@/components/shared/legal-page";

export function DataDeletionContainer() {
  const contact = process.env.PRIVACY_CONTACT_EMAIL;

  return (
    <LegalPage title="User Data Deletion" updated="2026-12-11">
      <p>
        Meowcha Finance stores messages you sent to the Meowcha Facebook Page or Instagram account so the business
        can reply to you. You can ask us to delete them at any time.
      </p>

      <LegalHeading>How to request deletion</LegalHeading>
      <ol className="list-decimal pl-6">
        <li>
          {contact ? (
            <>
              Email <a className="underline" href={`mailto:${contact}`}>{contact}</a>
            </>
          ) : (
            "Send a message to the Meowcha Facebook Page or Instagram account"
          )}{" "}
          with the subject &quot;Delete my data&quot; and the name of the Facebook or Instagram profile you wrote from.
        </li>
        <li>We delete the matching conversations and messages and confirm by reply.</li>
      </ol>

      <LegalHeading>If you connected the app</LegalHeading>
      <p>
        The business owner can disconnect Meta from the Social page of the dashboard, which immediately deletes all
        stored conversations, messages and the access token. You can also remove the app in Facebook under Settings
        &amp; privacy &rarr; Settings &rarr; Apps and websites.
      </p>
    </LegalPage>
  );
}
