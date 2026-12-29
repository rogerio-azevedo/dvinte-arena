import { createHash, randomUUID } from "node:crypto";
import { isPersonal, type PersonalToken } from "@/lib/minis/personal";
import { getR2Config, signR2Request } from "./storage/r2";

export type StoredToken = PersonalToken & { key: string };
export function libraryOwner(userId: string) {
  return createHash("sha256")
    .update("dvinte/personal/" + userId)
    .digest("hex")
    .slice(0, 32);
}
export function newTokenId(owner: string) {
  return "personal-" + owner + "-" + randomUUID().replaceAll("-", "");
}

// Compare-and-swap keeps concurrent uploads from overwriting the user's list.
async function indexRequest(
  owner: string,
  data?: string,
  etag?: string | null,
) {
  const config = getR2Config();
  if (!config) throw new Error("R2 indisponível");
  const method = data ? "PUT" : "GET";
  const { url, headers } = signR2Request({
    config,
    method,
    key: "personal-tokens/" + owner + "/index.json",
    contentType: data ? "application/json" : undefined,
    payloadHash: createHash("sha256")
      .update(data ?? "")
      .digest("hex"),
  });
  // A compressed R2 JSON response has a weak ETag, which fails If-Match.
  // Request the stored representation so concurrent edits remain protected.
  if (!data) headers["Accept-Encoding"] = "identity";
  else headers[etag ? "If-Match" : "If-None-Match"] = etag ?? "*";
  return fetch(url, { method, headers, body: data, cache: "no-store" });
}
export async function library(owner: string) {
  const res = await indexRequest(owner);
  if (res.status === 404) return { items: [] as StoredToken[], etag: null };
  if (!res.ok || !res.headers.get("etag"))
    throw new Error("Falha ao abrir biblioteca");
  return {
    items: (await res.json()) as StoredToken[],
    etag: res.headers.get("etag"),
  };
}
export async function saveLibrary(
  owner: string,
  items: StoredToken[],
  etag: string | null,
) {
  const res = await indexRequest(owner, JSON.stringify(items), etag);
  if (res.status === 412 || res.status === 409) return false;
  if (!res.ok) throw new Error("Falha ao salvar biblioteca");
  return true;
}
export async function canEquip(userId: string, id: string) {
  const owner = libraryOwner(userId);
  return (
    isPersonal(id) &&
    id.startsWith("personal-" + owner + "-") &&
    (await library(owner)).items.some((t) => t.id === id)
  );
}
