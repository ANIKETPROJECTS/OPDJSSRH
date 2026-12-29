import { createHash, timingSafeEqual } from "node:crypto";

export function recoveryCodeMatches(candidate, expected) {
  if (
    typeof candidate !== "string" ||
    typeof expected !== "string" ||
    Buffer.byteLength(candidate, "utf8") < 32 ||
    Buffer.byteLength(expected, "utf8") < 32
  ) {
    return false;
  }

  const candidateDigest = createHash("sha256").update(candidate, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(candidateDigest, expectedDigest);
}
