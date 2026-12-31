import { createHash, randomBytes, randomInt } from 'node:crypto';

/** O banco guarda só o hash de convites e códigos: quem lê a tabela não consegue usá-los. */
export function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

/** Token do link de convite: 256 bits, em base64url (cabe na URL sem escapar). */
export function newInviteToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Código de 6 dígitos que a criança digita ("042917"). */
export function newPairingCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}
