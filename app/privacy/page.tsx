import {
  TrustPage,
  TrustSection,
  supportEmail,
} from "@/components/TrustPage";

export default function PrivacyPage() {
  return (
    <TrustPage eyebrow="Privacy" title="Private by design, plainly stated.">
      <TrustSection title="What we collect">
        <p>
          We collect your purchase email, the names you provide, your letter,
          the generated reply, and payment records needed to provide letter
          credits, refunds, and support. Stripe processes payment details; we
          do not receive your full card number.
        </p>
      </TrustSection>
      <TrustSection title="AI processing">
        <p>
          Your letter and the names and language you provide are sent to
          OpenAI to generate the reply. The reply is AI-generated. It is not a
          message from the person you wrote to, and it is not therapy,
          medical care, or emergency support.
        </p>
      </TrustSection>
      <TrustSection title="Storage and deletion">
        <p>
          Letters and replies are stored in our database and kept until you
          delete them from your private page. Deleting removes the letter,
          reply, names, and result access. The used credit remains used.
          Transaction records may be kept separately for accounting, refunds,
          disputes, and legal obligations. Deleted content may remain in
          encrypted backups for a limited period before routine overwrite.
        </p>
      </TrustSection>
      <TrustSection title="Access links">
        <p>
          Your private page uses fresh, revocable email sign-in links rather
          than a password. Anyone with a current sign-in link or signed-in
          browser session may be able to read your letters, so keep your
          email account secure and sign out on shared devices.
        </p>
      </TrustSection>
      <TrustSection title="Sharing and marketing">
        <p>
          We do not sell your letters or use them for marketing. Service
          providers such as Stripe, Supabase, Resend, Vercel, and OpenAI
          process data only as needed to operate the service.
        </p>
      </TrustSection>
      <TrustSection title="Contact">
        <p>Questions or deletion help: {supportEmail()}.</p>
      </TrustSection>
    </TrustPage>
  );
}
