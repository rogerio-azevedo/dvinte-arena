export function newId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function newCode(): string {
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}
