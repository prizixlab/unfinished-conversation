import {
  TrustPage,
  TrustSection,
  supportEmail,
} from "@/components/TrustPage";

export default function RefundPage() {
  return (
    <TrustPage eyebrow="Refunds" title="Unused credits can be refunded.">
      <TrustSection title="30-day unused-credit rule">
        <p>
          Unused letter credits are refundable within 30 days of purchase.
          Credits themselves do not expire, but refund requests must be made
          within that 30-day window.
        </p>
      </TrustSection>
      <TrustSection title="Three-letter bundle">
        <p>
          If part of a bundle is unused, we refund the unused portion. For
          example, one used letter from a $19 three-letter purchase leaves
          about $12.67 refundable within 30 days.
        </p>
      </TrustSection>
      <TrustSection title="Used letters">
        <p>
          Once a letter is submitted and a reply is generated, that credit is
          final. The exception is technical failure, non-delivery, or a
          clearly broken or offensive reply; contact support for a retry or
          refund of that credit.
        </p>
      </TrustSection>
      <TrustSection title="How to request">
        <p>
          Email {supportEmail()} from your purchase or access email and tell
          us whether you want all unused credits refunded. Approved refunds
          go back through Stripe to the original payment method.
        </p>
      </TrustSection>
    </TrustPage>
  );
}
