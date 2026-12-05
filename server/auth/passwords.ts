/**
 * Passwords are stored only as scrypt hashes (Node's built-in, memory-hard
 * hashing; no extra library). Format: scrypt$N$r$p$<salt b64>$<hash b64>.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "crypto";

const N = 16384, R = 8, P = 1, KEYLEN = 64;

function scrypt(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password, salt, KEYLEN, { N: n, r, p, maxmem: 128 * n * r * 2 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, N, R, P);
  return ["scrypt", N, R, P, salt.toString("base64"), key.toString("base64")].join("$");
}

/** True if `password` matches `stored`. Constant-time comparison; false for anything malformed. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [n, r, p] = parts.slice(1, 4).map(Number);
  const salt = Buffer.from(parts[4], "base64"), expected = Buffer.from(parts[5], "base64");
  if (!(n > 1 && r > 0 && p > 0) || expected.length !== KEYLEN) return false;
  const key = await scrypt(password, salt, n, r, p);
  return timingSafeEqual(key, expected);
}

/** A random password to hand to a new tester (about 120 bits, easy to copy). */
export function generatePassword(): string {
  return randomBytes(15).toString("base64url");
}

/** Minimum rules for a chosen password. Returns a reason, or null if fine. */
export function passwordProblem(password: string): string | null {
  if (password.length < 12) return "Use at least 12 characters.";
  if (password.length > 200) return "Use at most 200 characters.";
  return null;
}

/** Sign-in names: 3-40 letters, digits, dot, dash or underscore. */
export const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,40}$/;

/** Rules for a sign-in name. Returns a reason, or null if fine. */
export function usernameProblem(name: string): string | null {
  return USERNAME_PATTERN.test(name) ? null : "Use 3-40 letters, digits, dots, dashes or underscores.";
}
