/**
 * Feature flag servidor fail-closed para Companheiros Animais (D&D 3.5).
 * Permanece desligada em TODOS os ambientes até ativação explícita via
 * `ANIMAL_COMPANIONS_ENABLED=true` após revisão de migration e homologação.
 */
export function isAnimalCompanionsEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = env.ANIMAL_COMPANIONS_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}

/**
 * Permite homologação controlada por allowlist (`ANIMAL_COMPANIONS_ALLOWLIST`, userId ou e-mail).
 * Nunca substitui validação de ownership (`ownerId`) ou política da campanha.
 */
export function isAnimalCompanionsAllowedForUser(
  userId: string,
  email?: string | null,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isAnimalCompanionsEnabled(env)) return false;
  const allowlist = env.ANIMAL_COMPANIONS_ALLOWLIST?.trim();
  if (!allowlist) return true;
  const entries = new Set(
    allowlist
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  );
  if (entries.has(userId.toLowerCase())) return true;
  if (email && entries.has(email.toLowerCase())) return true;
  return false;
}
