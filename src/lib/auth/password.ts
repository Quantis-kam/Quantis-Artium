import { hash, verify, type Algorithm } from '@node-rs/argon2';

// 2 = Algorithm.Argon2id (const enum dans @node-rs/argon2, incompatible avec isolatedModules)
const ARGON2ID_ALGORITHM = 2 as Algorithm.Argon2id;

const ARGON2_OPTIONS = {
  algorithm: ARGON2ID_ALGORITHM,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

// Empreinte factice pré-calculée pour éviter les attaques temporelles lors de la connexion
const DUMMY_ARGON2_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$cXVhbnRpc19kdW1teV9zYWx0$6bN2uP7n6w3m3q0jL6l2H7eS2Q1n4k8v9w0x1y2z3A4';

export async function hashPassword(plainPassword: string): Promise<string> {
  return hash(plainPassword, ARGON2_OPTIONS);
}

export async function verifyPassword(
  storedHash: string,
  plainPassword: string
): Promise<boolean> {
  if (!storedHash.startsWith('$argon2')) {
    return false;
  }
  try {
    return await verify(storedHash, plainPassword);
  } catch {
    return false;
  }
}

export async function verifyPasswordConstantTime(
  storedHash: string | null | undefined,
  plainPassword: string
): Promise<boolean> {
  if (!storedHash || !storedHash.startsWith('$argon2')) {
    await verifyPassword(DUMMY_ARGON2_HASH, plainPassword);
    return false;
  }
  return verifyPassword(storedHash, plainPassword);
}
