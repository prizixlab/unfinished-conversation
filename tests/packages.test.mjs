import assert from "node:assert/strict";
import test from "node:test";
import {
  PACKAGES,
  unusedCreditRefundCents,
  validatePackageSession,
} from "../lib/packages.ts";

function session(overrides = {}) {
  return {
    payment_status: "paid",
    amount_total: 1900,
    currency: "usd",
    livemode: false,
    metadata: {
      product: "verba-non-dicta",
      package: "bundle",
      credits: "3",
    },
    ...overrides,
  };
}

test("package prices are exact", () => {
  assert.equal(PACKAGES.single.amountTotal, 900);
  assert.equal(PACKAGES.single.credits, 1);
  assert.equal(PACKAGES.bundle.amountTotal, 1900);
  assert.equal(PACKAGES.bundle.credits, 3);
});

test("valid paid bundle session creates three credits", () => {
  assert.deepEqual(
    validatePackageSession(session(), { requirePaid: true, expectedLivemode: false }),
    { packageCode: "bundle", credits: 3, amountTotal: 1900, currency: "usd" }
  );
});

test("wrong product, amount, credits, currency, or livemode is rejected", () => {
  assert.equal(validatePackageSession(session({ metadata: { product: "other", package: "bundle", credits: "3" } })), null);
  assert.equal(validatePackageSession(session({ amount_total: 900 })), null);
  assert.equal(validatePackageSession(session({ metadata: { product: "verba-non-dicta", package: "bundle", credits: "1" } })), null);
  assert.equal(validatePackageSession(session({ currency: "eur" })), null);
  assert.equal(validatePackageSession(session(), { expectedLivemode: true }), null);
  assert.equal(validatePackageSession(session({ payment_status: "unpaid" }), { requirePaid: true }), null);
});

test("unused bundle refund is proportional within 30 days only", () => {
  const purchasedAt = new Date("2026-12-01T00:00:00Z");
  assert.equal(unusedCreditRefundCents({
    packageCode: "bundle",
    amountTotal: 1900,
    creditsTotal: 3,
    creditsUsed: 1,
    purchasedAt,
    now: new Date("2026-12-20T00:00:00Z"),
  }), 1267);
  assert.equal(unusedCreditRefundCents({
    packageCode: "bundle",
    amountTotal: 1900,
    creditsTotal: 3,
    creditsUsed: 1,
    purchasedAt,
    now: new Date("2027-01-15T00:00:00Z"),
  }), 0);
});
