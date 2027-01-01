import assert from "node:assert";
import { randomBytes } from "node:crypto";

process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");

async function main() {
  const { encryptToken, decryptToken } = await import("../lib/crypto");

  const secret = "EAAB-token-rahasia-contoh-1234567890";
  const encrypted = encryptToken(secret);
  assert.notStrictEqual(encrypted, secret, "ciphertext tidak boleh sama dengan plaintext");
  assert.ok(!encrypted.includes(secret), "ciphertext tidak boleh memuat plaintext");
  assert.strictEqual(decryptToken(encrypted), secret, "dekripsi harus mengembalikan token asli");

  // IV acak: enkripsi yang sama menghasilkan ciphertext berbeda.
  assert.notStrictEqual(encryptToken(secret), encrypted);

  // Tamper detection (auth tag GCM).
  const parts = encrypted.split(".");
  const tampered = [...parts.slice(0, 3), Buffer.from("diubah").toString("base64url")].join(".");
  assert.throws(() => decryptToken(tampered), "ciphertext yang diubah harus ditolak");

  console.log("✓ Tes enkripsi/dekripsi token AES-256-GCM lulus");
}

void main();
