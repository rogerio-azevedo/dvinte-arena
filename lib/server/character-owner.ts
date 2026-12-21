export function ownsCharacter(ownerId: string, userId: string): boolean {
  return ownerId === userId;
}
