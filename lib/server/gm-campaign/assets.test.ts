import { deflateRawSync, deflateSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { getR2Config, signR2Request } from "@/lib/server/storage/r2";
import {
  MAX_IMAGE_ASSET_BYTES,
  extractTextFromDocx,
  extractTextFromPdf,
  sanitizeFilename,
  validateAssetBinary,
} from "./asset-validation";

/** Monta um arquivo ZIP mínimo válido contendo entradas nomeadas (método 0 ou 8). */
function buildMinimalZip(entries: Array<{ name: string; content: string; deflate?: boolean }>): Uint8Array {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf-8");
    const rawBuf = Buffer.from(entry.content, "utf-8");
    const dataBuf = entry.deflate ? deflateRawSync(rawBuf) : rawBuf;
    const method = entry.deflate ? 8 : 0;

    // Local file header (30 bytes)
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(0, 14); // crc32 (não exigido pelo extrator)
    lh.writeUInt32LE(dataBuf.length, 18);
    lh.writeUInt32LE(rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);

    localParts.push(lh, nameBuf, dataBuf);

    // Central directory header (46 bytes)
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(0, 16);
    cd.writeUInt32LE(dataBuf.length, 20);
    cd.writeUInt32LE(rawBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt32LE(offset, 42);

    centralParts.push(cd, nameBuf);
    offset += lh.length + nameBuf.length + dataBuf.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return new Uint8Array(Buffer.concat([...localParts, centralDir, eocd]));
}

describe("Onda C2 · Cloudflare R2 SigV4 e validação/extração de anexos", () => {
  const envBackup = {
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_ACCESS_SECRET_KEY: process.env.R2_ACCESS_SECRET_KEY,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME: process.env.R2_BUCKET_NAME,
  };

  afterEach(() => {
    for (const [k, v] of Object.entries(envBackup)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("lê env vars do padrão legado dvinte-server (R2_ACCESS_SECRET_KEY) e assina AWS SigV4 deterministicamente", () => {
    process.env.R2_ACCOUNT_ID = "acc123456";
    process.env.R2_ACCESS_KEY_ID = "key-id-demo";
    process.env.R2_ACCESS_SECRET_KEY = "secret-key-demo";
    delete process.env.R2_SECRET_ACCESS_KEY;
    process.env.R2_BUCKET_NAME = "dvinte-assets";

    const cfg = getR2Config();
    expect(cfg).toEqual({
      accountId: "acc123456",
      accessKeyId: "key-id-demo",
      secretAccessKey: "secret-key-demo",
      bucketName: "dvinte-assets",
    });

    const signed = signR2Request({
      config: cfg!,
      method: "PUT",
      key: "gm-campaigns/camp-1/map-background/file 1.png",
      contentType: "image/png",
      payloadHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      date: new Date("2026-12-23T15:30:00.000Z"),
    });

    expect(signed.url).toBe(
      "https://acc123456.r2.cloudflarestorage.com/dvinte-assets/gm-campaigns/camp-1/map-background/file%201.png",
    );
    expect(signed.headers["x-amz-date"]).toBe("20261223T153000Z");
    expect(signed.headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=key-id-demo\/20261223\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
  });

  it("aceita PNG/JPEG/WebP válidos e bloqueia SVG, HTML, extensão falsa e arquivos acima de 4 MB", () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);

    expect(
      validateAssetBinary({ kind: "map-background", filename: "mapa.png", bytes: pngBytes })
        .mimeType,
    ).toBe("image/png");
    expect(
      validateAssetBinary({ kind: "handout-image", filename: "carta.jpg", bytes: jpegBytes })
        .mimeType,
    ).toBe("image/jpeg");
    expect(
      validateAssetBinary({ kind: "map-background", filename: "torre.webp", bytes: webpBytes })
        .mimeType,
    ).toBe("image/webp");
    expect(
      validateAssetBinary({ kind: "npc-portrait", filename: "caelum.png", bytes: pngBytes })
        .mimeType,
    ).toBe("image/png");
    expect(() =>
      validateAssetBinary({
        kind: "npc-portrait",
        filename: "retrato.svg",
        bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
      }),
    ).toThrow(/não autorizado/i);

    const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(() =>
      validateAssetBinary({ kind: "map-background", filename: "mapa.svg", bytes: svgBytes }),
    ).toThrow(/não autorizado/i);

    const htmlAsPng = new TextEncoder().encode("<html><body><script>alert(1)</script></body></html>");
    expect(() =>
      validateAssetBinary({ kind: "handout-image", filename: "falso.png", bytes: htmlAsPng }),
    ).toThrow(/não autorizado/i);

    const oversized = new Uint8Array(MAX_IMAGE_ASSET_BYTES + 1);
    oversized.set(pngBytes);
    expect(() =>
      validateAssetBinary({ kind: "map-background", filename: "gigante.png", bytes: oversized }),
    ).toThrow(/4 MB/i);
  });

  it("valida e extrai texto localmente de DOCX (DEFLATE) e rejeita ZIP arbitrário sem word/document.xml", () => {
    const docxXml =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      "<w:document><w:body>" +
      "<w:p><w:r><w:t>## Prólogo &amp; Início</w:t></w:r></w:p>" +
      "<w:p><w:r><w:t>Os heróis chegaram às Ruínas de Cinza.</w:t></w:r></w:p>" +
      "</w:body></w:document>";

    const validDocx = buildMinimalZip([
      { name: "[Content_Types].xml", content: "<Types/>", deflate: false },
      { name: "word/document.xml", content: docxXml, deflate: true },
    ]);

    const res = validateAssetBinary({
      kind: "document",
      filename: "campanha/Notas da Mesa.docx",
      bytes: validDocx,
    });
    expect(res.extension).toBe("docx");
    expect(res.sanitizedFilename).toBe("Notas da Mesa.docx");
    expect(res.extractedText).toContain("## Prólogo & Início");
    expect(res.extractedText).toContain("Os heróis chegaram às Ruínas de Cinza.");

    const randomZip = buildMinimalZip([{ name: "evil.exe", content: "MZ...", deflate: false }]);
    expect(extractTextFromDocx(randomZip).validDocx).toBe(false);
    expect(() =>
      validateAssetBinary({ kind: "document", filename: "malicioso.docx", bytes: randomZip }),
    ).toThrow(/word\/document\.xml/i);
  });

  it("valida PDF e extrai texto de stream FlateDecode sem chamadas externas", () => {
    const pdfStreamContent = "BT /F1 12 Tf (Capitulo 1 - O Santuario das Cinzas) Tj ET";
    const compressed = deflateSync(Buffer.from(pdfStreamContent, "latin1"));
    const header = Buffer.from(
      "%PDF-1.4\n1 0 obj\n<< /Length " + compressed.length + " /Filter /FlateDecode >>\nstream\n",
      "latin1",
    );
    const footer = Buffer.from("\nendstream\nendobj\n%%EOF", "latin1");
    const pdfBytes = new Uint8Array(Buffer.concat([header, compressed, footer]));

    const text = extractTextFromPdf(pdfBytes);
    expect(text).toContain("Capitulo 1 - O Santuario das Cinzas");

    const validated = validateAssetBinary({
      kind: "document",
      filename: "aventura.pdf",
      bytes: pdfBytes,
    });
    expect(validated.mimeType).toBe("application/pdf");
    expect(validated.extractedText).toContain("Capitulo 1 - O Santuario das Cinzas");
  });

  it("sanitiza nomes de arquivo removendo caminhos relativos e caracteres perigosos", () => {
    expect(sanitizeFilename("../../segredo/Mapa #1 (Final)!.png")).toBe("Mapa _1 _Final__.png");
  });
});
