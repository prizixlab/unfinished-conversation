import { createHash, randomBytes, timingSafeEqual } from "crypto";

export function createBearerToken() {
  return randomBytes(32).toString("base64url");
}

export function hashBearerToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function bearerTokenMatches(token: string, expectedHash: string) {
  const actual = Buffer.from(hashBearerToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function constantTimeStringEqual(a: string, b: string) {
  const left = createHash("sha256").update(a, "utf8").digest();
  const right = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(left, right);
}
