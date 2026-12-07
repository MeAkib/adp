import { hash, verify } from '@node-rs/argon2';

/**
 * Argon2id with the library defaults (m = 19 MiB, t = 2, p = 1) — the OWASP minimum for Argon2id.
 * @node-rs/argon2 ships prebuilt binaries (no node-gyp), so it installs on Windows and in Docker alike.
 */
export const hashPassword = (password: string) => hash(password);

/** False for a wrong password or a malformed hash; never throws. */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/**
 * A fixed hash to verify against when the email is unknown, so "no such user" takes as long as
 * "wrong password" (no account discovery by timing).
 */
let dummy: Promise<string> | undefined;
export const dummyHash = () => (dummy ??= hashPassword('not-a-real-password-just-for-timing'));
