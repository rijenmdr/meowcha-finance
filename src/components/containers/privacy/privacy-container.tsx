import { LegalHeading, LegalPage } from "@/components/shared/legal-page";

export function PrivacyContainer() {
  const contact = process.env.PRIVACY_CONTACT_EMAIL;

  return (
    <LegalPage title="Privacy Policy" updated="2026-12-11">
      <p>
        Meowcha Finance is a private dashboard used by Meowcha, a small bookbinding business, to manage its
        finances and to read and reply to messages sent to its own Facebook Page and Instagram professional
        account. It is not offered to the public.
      </p>

      <LegalHeading>What we collect</LegalHeading>
      <ul className="list-disc pl-6">
        <li>The name and ID of the connected Facebook Page and Instagram account, and the access token granted to us.</li>
        <li>
          Messages sent to or from the business on Messenger and Instagram: the text, the time, and the sender&apos;s
          name, ID and profile picture as provided by Meta.
        </li>
        <li>Daily aggregate Page and Instagram statistics such as followers, reach, impressions, engagement and top posts.</li>
      </ul>

      <LegalHeading>How we use it</LegalHeading>
      <p>
        Only to show the business owner an inbox, let them send replies, and display performance statistics. We do
        not sell data, share it with third parties, use it for advertising or use it to train models. Access tokens
        are stored encrypted. Data is stored in a managed Postgres database that only the business owner&apos;s
        server can read.
      </p>

      <LegalHeading>Retention and deletion</LegalHeading>
      <p>
        Messages are kept until the owner disconnects the account, which deletes all conversations, messages and
        the access token. Daily aggregate statistics contain no personal data and are kept. To have your messages
        removed without waiting, follow the steps on the{" "}
        <a className="underline" href="/data-deletion">
          data deletion page
        </a>
        .
      </p>

      <LegalHeading>Contact</LegalHeading>
      <p>
        {contact ? (
          <>
            Questions or requests: <a className="underline" href={`mailto:${contact}`}>{contact}</a>.
          </>
        ) : (
          "Contact the business through its Facebook Page or Instagram account."
        )}
      </p>
    </LegalPage>
  );
}
