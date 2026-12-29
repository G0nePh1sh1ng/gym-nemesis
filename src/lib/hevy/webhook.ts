import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/** Checks Hevy-Signature against the raw request body. */
export function isSignedByHevy(
  rawBody: string,
  signature: string | null,
  clientSecret: string,
): boolean {
  const expected = Buffer.from(
    `sha256=${createHmac("sha256", clientSecret).update(rawBody).digest("hex")}`,
  );
  const received = Buffer.from(signature ?? "");
  return expected.length === received.length && timingSafeEqual(expected, received);
}
