import {
  TrustPage,
  TrustSection,
  supportEmail,
} from "@/components/TrustPage";

export default function TermsPage() {
  return (
    <TrustPage eyebrow="Terms" title="What you are buying.">
      <TrustSection title="Letter credits">
        <p>
          One letter costs $9. Three letters cost $19. Each submitted letter
          uses one credit. Credits do not expire and there is no subscription.
          Credits belong to the purchase and access email shown on your
          private page.
        </p>
      </TrustSection>
      <TrustSection title="Reply timing">
        <p>
          Replies are prepared in batches and delivered by email link within
          24 hours after a letter is submitted. Timing can vary during
          outages or payment review.
        </p>
      </TrustSection>
      <TrustSection title="AI-generated reply">
        <p>
          Your message is sent to OpenAI and the reply is AI-generated. It is
          a reflective writing experience, not contact with the deceased,
          therapy, medical care, legal advice, or emergency support. If you
          are in immediate danger, contact local emergency services.
        </p>
      </TrustSection>
      <TrustSection title="Your content">
        <p>
          You keep ownership of your letter. You give us permission to store
          and process it only to generate, deliver, and support your reply.
          Do not submit content you do not have the right to share, or
          sensitive identifiers that are not needed for the letter.
        </p>
      </TrustSection>
      <TrustSection title="Retention and deletion">
        <p>
          Letters and replies remain on your private page until you delete
          them. Deletion removes the content and result access but does not
          restore a used credit.
        </p>
      </TrustSection>
      <TrustSection title="Refunds">
        <p>
          Unused credits are refundable within 30 days of purchase. A used or
          generated letter is final except for technical failure or a clearly
          broken reply. See the refund page for details.
        </p>
      </TrustSection>
      <TrustSection title="Contact">
        <p>Support: {supportEmail()}.</p>
      </TrustSection>
    </TrustPage>
  );
}
