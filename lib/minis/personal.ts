export const personalLimit = 10;
export const rawLimit = 12 * 1024 * 1024;
export const wireLimit = 4_100_000;
export type PersonalToken = {
  id: string;
  name: string;
  scale: number;
  yaw: number;
  clips: string[];
};
export function isPersonal(id?: string) {
  return (
    typeof id === "string" && /^personal-[a-f0-9]{32}-[a-f0-9]{32}$/.test(id)
  );
}
export function personalUrl(id: string) {
  return "/api/personal-tokens?id=" + encodeURIComponent(id);
}
export function tokenLabel(id: string) {
  return isPersonal(id) ? "Token pessoal" : id;
}
