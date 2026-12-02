import { beforeEach, describe, expect, it } from "vitest";

import { decryptSecret, encryptSecret } from "@/lib/aws/crypto";

describe("secret encryption", () => {
  beforeEach(() => {
    process.env.INFRACLOUD_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  });

  it("round-trips a secret", () => {
    const payload = encryptSecret("super-secret-value");
    expect(decryptSecret(payload)).toBe("super-secret-value");
  });

  it("never stores the plaintext in the payload", () => {
    const payload = encryptSecret("super-secret-value");
    expect(JSON.stringify(payload)).not.toContain("super-secret-value");
  });

  it("uses a fresh IV for every encryption", () => {
    const first = encryptSecret("value");
    const second = encryptSecret("value");
    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });
});
