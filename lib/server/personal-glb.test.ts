import { expect, test, vi } from "vitest";
import { gzipSync } from "node:zlib";
import { inspectToken } from "./personal-glb";
import { isPersonal } from "@/lib/minis/personal";
import { miniSpec } from "@/lib/minis/manifest";
import { kaykitAttackClip } from "@/lib/minis/kaykit";
import { newTokenId, libraryOwner, canEquip } from "./personal-tokens";

function triangle(extra: Record<string, unknown> = {}) {
  const text = JSON.stringify({
    asset: { version: "2.0" },
    buffers: [{ byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, count: 3, type: "VEC3", componentType: 5126 }],
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    ...extra,
  });
  const size = Math.ceil(text.length / 4) * 4;
  const b = Buffer.alloc(28 + size + 36);
  b.write("glTF");
  b.writeUInt32LE(2, 4);
  b.writeUInt32LE(b.length, 8);
  b.writeUInt32LE(size, 12);
  b.write("JSON", 16);
  b.write(text.padEnd(size), 20);
  b.writeUInt32LE(36, 20 + size);
  b.write("BIN", 24 + size);
  return gzipSync(b);
}
test("modelo estático incorporado e limites estruturais", () => {
  expect(inspectToken(triangle())).toEqual([]);
  for (const extra of [
    { images: [{ uri: "https://example.org/texture.png" }] },
    { nodes: [{ mesh: 0, children: [0] }] },
    { buffers: [{ byteLength: 32 }] },
    { extensions: { custom: {} } },
  ]) {
    expect(() => inspectToken(triangle(extra))).toThrow();
  }
  expect(() => inspectToken(Buffer.alloc(12))).toThrow();
});
test("a conta só equipa IDs próprios e o tabuleiro usa a rota de modelos", async () => {
  const id = newTokenId(libraryOwner("a"));
  expect(isPersonal(id)).toBe(true);
  expect(isPersonal(id + "/file")).toBe(false);
  expect(await canEquip("b", id)).toBe(false);
  expect(miniSpec(id)?.url).toBe("/api/personal-tokens?id=" + id);
  expect(kaykitAttackClip(id, "melee", "greatsword")).toBe("Attack");
});

const session = vi.hoisted(() => ({ id: "a" }));
vi.mock("@/lib/server/session", () => ({
  getSessionUser: async () => (session.id ? session : null),
}));
vi.mock("@/lib/db/client", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: () => [] }) }) }),
  },
}));
test("biblioteca por conta, envio, troca, acesso da mesa e exclusão", async () => {
  const { GET, POST, DELETE } = await import("@/app/api/personal-tokens/route");
  const store = new Map<string, Buffer>();
  const url = "http://localhost/api/personal-tokens";
  for (const key of [
    "R2_BUCKET_NAME",
    "R2_ACCOUNT_ID",
    "R2_ACCESS_KEY_ID",
    "R2_ACCESS_SECRET_KEY",
  ])
    vi.stubEnv(key, "test");
  let revision = 0;
  vi.stubGlobal("fetch", async (key: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    const index = key.endsWith("/index.json");
    // R2 returns a weak validator for a compressed JSON response. A weak
    // validator cannot satisfy If-Match, even for the current version.
    if (index && init.method === "PUT") {
      const current = store.get(key);
      const matches = current
        ? headers.get("if-match") === '"v' + revision + '"'
        : headers.get("if-none-match") === "*";
      if (!matches) return new Response(null, { status: 412 });
      revision++;
    }
    if (init.method === "PUT") store.set(key, Buffer.from(init.body as string));
    if (init.method === "DELETE") store.delete(key);
    const b = store.get(key);
    const weak = index && init.method === "GET" && headers.get("accept-encoding") !== "identity";
    const etag = (weak ? "W/" : "") + '"v' + revision + '"';
    return b
      ? new Response(new Uint8Array(b), { headers: { etag } })
      : new Response(null, { status: 404 });
  });
  try {
    const form = new FormData();
    form.set("file", new Blob([new Uint8Array(triangle())]), "hero.gz");
    form.set("name", "Elmo");
    form.set("scale", "1");
    form.set("yaw", "90");
    const headers = { "x-dvinte-token": "1" };
    const upload = (path: string) =>
      POST(new Request(path, { method: "POST", body: form, headers }));
    const res = await upload(url);
    expect(res.status).toBe(200);
    const {
      items: [token],
    } = await res.json();
    expect(token.key).toBeUndefined();
    expect(await canEquip("a", token.id)).toBe(true);
    const path = url + "?id=" + token.id;
    session.id = "b";
    expect((await (await GET(new Request(url))).json()).items).toEqual([]);
    expect((await upload(path)).status).toBe(404);
    expect((await GET(new Request(path))).headers.get("x-token-yaw")).toBe(
      "90",
    );
    session.id = "a";
    form.set("name", "Guerreiro");
    const second = await upload(url);
    expect(second.status).toBe(200);
    const added = await second.json();
    expect(added.items).toHaveLength(2);
    const other = added.items[0];
    expect(other.id).not.toBe(token.id);
    expect(await canEquip("a", other.id)).toBe(true);
    form.set("name", "Troll");
    const edited = await (await upload(path)).json();
    expect(edited.items[0]).toMatchObject({ id: token.id, name: "Troll" });
    expect(edited.items[1]).toEqual(other);
    expect(store.size).toBe(3);
    expect(
      (await DELETE(new Request(path, { method: "DELETE", headers }))).status,
    ).toBe(200);
    expect((await GET(new Request(path))).status).toBe(404);
    expect((await (await GET(new Request(url))).json()).items).toEqual([other]);
    session.id = "";
    expect((await GET(new Request(url))).status).toBe(401);
  } finally {
    session.id = "a";
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
