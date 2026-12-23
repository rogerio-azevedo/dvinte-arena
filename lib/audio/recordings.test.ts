import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { SOUND_CATALOG } from "./sound-catalog";
import manifest from "./recordings.json";
import sources from "../../docs/audio/sources.json";

test("all 48 entries have versioned exports, timing and individual source credits", () => {
  expect(Object.keys(manifest).sort()).toEqual(SOUND_CATALOG.map(({id}) => id).sort());
  const credits = readFileSync("docs/audio/CREDITS.md","utf8");
  for (const entry of SOUND_CATALOG) {
    const item = manifest[entry.id as keyof typeof manifest];
    const loop = entry.layer === "ambience";
    expect(item.group).toBe(loop ? "ambience" : "sfx");
    expect(item.sources.length).toBeGreaterThan(0);
    for (const id of item.sources) {
      const info = sources[String(id) as keyof typeof sources];
      expect(info.license).toBe("https://creativecommons.org/publicdomain/zero/1.0/");
      expect(info.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(info.url.endsWith('/sounds/' + id + '/')).toBe(true);
      for (const value of [info.title,info.author,info.url,item.edit]) {
        expect(value).toBeTruthy();
        expect(credits).toContain(value);
      }
    }
    expect(item.takes[0].mp3.split("?")[0]).toBe(entry.audioPath);
    expect(new Set(item.takes.map(t => t.ogg)).size).toBe(item.takes.length);
    for (const t of item.takes) {
      expect(t.seconds).toBeGreaterThan(loop ? 15 : .1);
      expect(t.seconds).toBeLessThan(loop ? 91 : 15);
      if (loop) expect(t).toMatchObject({loopStart:0,loopEnd:t.seconds});
      for (const ext of ["ogg","mp3"] as const) {
        const [path,hash] = t[ext].split("?v=");
        const data = readFileSync("public"+path);
        expect(data.length).toBeGreaterThan(500);
        expect(createHash("sha256").update(data).digest("hex").slice(0,12)).toBe(hash);
      }
    }
  }
});
