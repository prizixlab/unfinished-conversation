export const PRODUCT_CODE = "verba-non-dicta";

export const PACKAGES = {
  single: {
    code: "single",
    name: "One letter",
    credits: 1,
    amountTotal: 900,
    currency: "usd",
    priceLabel: "$9",
  },
  bundle: {
    code: "bundle",
    name: "Three letters",
    credits: 3,
    amountTotal: 1900,
    currency: "usd",
    priceLabel: "$19",
  },
} as const;

export type PackageCode = keyof typeof PACKAGES;

export function isPackageCode(value: unknown): value is PackageCode {
  return value === "single" || value === "bundle";
}

export type StripeSessionLike = {
  payment_status?: string | null;
  amount_total?: number | null;
  currency?: string | null;
  livemode?: boolean | null;
  metadata?: Record<string, string | undefined> | null;
};

export type ValidatedPackageSession = {
  packageCode: PackageCode;
  credits: number;
  amountTotal: number;
  currency: string;
};

export function expectedLivemodeFromStripeKey(key: string | undefined) {
  if (!key) return null;
  if (key.startsWith("sk_live_") || key.startsWith("rk_live_")) return true;
  if (key.startsWith("sk_test_") || key.startsWith("rk_test_")) return false;
  return null;
}

/**
 * Strictly validates that a Stripe Checkout Session is one of our two
 * credit packages. A paid session for another product, a tampered amount,
 * or inconsistent metadata must never create credits.
 */
export function validatePackageSession(
  session: StripeSessionLike,
  options: { requirePaid?: boolean; expectedLivemode?: boolean | null } = {}
): ValidatedPackageSession | null {
  const metadata = session.metadata ?? {};
  const packageCode = metadata.package;

  if (!isPackageCode(packageCode)) return null;
  if (metadata.product !== PRODUCT_CODE) return null;

  const definition = PACKAGES[packageCode];

  if (metadata.credits !== String(definition.credits)) return null;
  if (session.amount_total !== definition.amountTotal) return null;
  if ((session.currency ?? "").toLowerCase() !== definition.currency) {
    return null;
  }
  if (options.requirePaid && session.payment_status !== "paid") return null;
  if (
    options.expectedLivemode !== null &&
    options.expectedLivemode !== undefined &&
    session.livemode !== options.expectedLivemode
  ) {
    return null;
  }

  return {
    packageCode,
    credits: definition.credits,
    amountTotal: definition.amountTotal,
    currency: definition.currency,
  };
}

export function unusedCreditRefundCents(input: {
  packageCode: string;
  amountTotal: number | null;
  creditsTotal: number;
  creditsUsed: number;
  purchasedAt: string | Date;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const purchasedAt = new Date(input.purchasedAt);
  const ageMs = now.getTime() - purchasedAt.getTime();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > thirtyDaysMs) return 0;
  if (!input.amountTotal || input.creditsTotal <= 0) return 0;

  const unused = Math.max(0, input.creditsTotal - input.creditsUsed);
  if (unused === 0) return 0;
  if (unused === input.creditsTotal) return input.amountTotal;

  return Math.round((input.amountTotal * unused) / input.creditsTotal);
}
