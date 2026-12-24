import { inflateRawSync, inflateSync } from "node:zlib";

export type GmAssetKind =
  | "map-background"
  | "world-map"
  | "document"
  | "handout-image"
  | "npc-portrait";

export const MAX_IMAGE_ASSET_BYTES = 4 * 1024 * 1024; // 4 MB (seguro abaixo do limite de body da Vercel)
export const MAX_DOCUMENT_ASSET_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_TEXT_ASSET_BYTES = 512 * 1024; // 512 KB
const MAX_EXTRACTED_TEXT_CHARS = 40_000;
const MAX_DOCX_XML_BYTES = 2 * 1024 * 1024; // guarda contra zip-bomb

export interface ValidatedAssetBinary {
  mimeType: string;
  extension: string;
  sanitizedFilename: string;
  extractedText: string | null;
  dimensions: { width: number; height: number } | null;
}

/**
 * Lê dimensões intrínsecas (width × height) diretamente do cabeçalho binário de PNG, JPEG ou WebP.
 * Sem dependências externas; retorna null se o cabeçalho estiver incompleto ou inválido.
 */
export function readImageDimensions(
  buf: Uint8Array,
): { width: number; height: number } | null {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  // PNG: assinatura 8 bytes + chunk length (4) + "IHDR" (4) + width (4) + height (4)
  if (
    buf.length >= 24 &&
    matchesBytes(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) &&
    matchesBytes(buf, [0x49, 0x48, 0x44, 0x52], 12)
  ) {
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    if (width > 0 && height > 0) return { width, height };
    return null;
  }

  // WebP: RIFF....WEBP + chunk VP8 / VP8L / VP8X
  if (
    buf.length >= 30 &&
    matchesBytes(buf, [0x52, 0x49, 0x46, 0x46], 0) &&
    matchesBytes(buf, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    // VP8X (extended)
    if (matchesBytes(buf, [0x56, 0x50, 0x38, 0x58], 12)) {
      const width = 1 + (buf[24]! | (buf[25]! << 8) | (buf[26]! << 16));
      const height = 1 + (buf[27]! | (buf[28]! << 8) | (buf[29]! << 16));
      if (width > 0 && height > 0) return { width, height };
      return null;
    }
    // VP8L (lossless)
    if (matchesBytes(buf, [0x56, 0x50, 0x38, 0x4c], 12) && buf[20] === 0x2f) {
      const bits = view.getUint32(21, true);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      if (width > 0 && height > 0) return { width, height };
      return null;
    }
    // VP8 (lossy)
    if (
      matchesBytes(buf, [0x56, 0x50, 0x38, 0x20], 12) &&
      buf[23] === 0x9d &&
      buf[24] === 0x01 &&
      buf[25] === 0x2a
    ) {
      const width = view.getUint16(26, true) & 0x3fff;
      const height = view.getUint16(28, true) & 0x3fff;
      if (width > 0 && height > 0) return { width, height };
      return null;
    }
    return null;
  }

  // JPEG: percorre marcadores até encontrar SOF0..SOF15 (exceto DHT/DAC/JPG)
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      while (offset < buf.length && buf[offset] === 0xff) {
        offset += 1;
      }
      if (offset >= buf.length) break;
      const marker = buf[offset]!;
      offset += 1;
      if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > buf.length) break;
      const segmentLen = view.getUint16(offset, false);
      if (segmentLen < 2 || offset + segmentLen > buf.length) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 <= buf.length) {
        const height = view.getUint16(offset + 3, false);
        const width = view.getUint16(offset + 5, false);
        if (width > 0 && height > 0) return { width, height };
        return null;
      }
      offset += segmentLen;
    }
  }

  return null;
}

export function sanitizeFilename(raw: string): string {
  const base = raw
    .replace(/^.*[\\/]/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return base || "arquivo";
}

function matchesBytes(buf: Uint8Array, sig: readonly number[], offset = 0): boolean {
  if (buf.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i += 1) {
    if (buf[offset + i] !== sig[i]) return false;
  }
  return true;
}

function detectImageMime(buf: Uint8Array): { mimeType: string; extension: string } | null {
  // PNG
  if (matchesBytes(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mimeType: "image/png", extension: "png" };
  }
  // JPEG
  if (matchesBytes(buf, [0xff, 0xd8, 0xff])) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }
  // WebP: RIFF....WEBP
  if (
    matchesBytes(buf, [0x52, 0x49, 0x46, 0x46], 0) &&
    matchesBytes(buf, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return { mimeType: "image/webp", extension: "webp" };
  }
  return null;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Extrator local seguro de texto de arquivos DOCX (ZIP + word/document.xml) usando apenas `node:zlib`.
 * Aplica guarda rígida contra zip-bomb (máximo 2 MB descomprimidos) e nunca executa macros/XML externo.
 */
export function extractTextFromDocx(buf: Uint8Array): { validDocx: boolean; text: string | null } {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // Localiza End of Central Directory (EOCD: 0x06054b50) nos últimos 65 KB
  const searchStart = Math.max(0, buf.length - 65_557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= searchStart; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return { validDocx: false, text: null };

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (totalEntries > 2000 || cdOffset >= buf.length) {
    return { validDocx: false, text: null };
  }

  let cursor = cdOffset;
  let xmlBytes: Uint8Array | null = null;
  for (let entry = 0; entry < totalEntries; entry += 1) {
    if (cursor + 46 > buf.length) break;
    if (view.getUint32(cursor, true) !== 0x02014b50) break;

    const method = view.getUint16(cursor + 10, true);
    const compSize = view.getUint32(cursor + 20, true);
    const uncompSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const name = new TextDecoder("utf-8").decode(
      buf.subarray(cursor + 46, cursor + 46 + nameLen),
    );
    cursor += 46 + nameLen + extraLen + commentLen;

    if (name !== "word/document.xml") continue;
    if (uncompSize > MAX_DOCX_XML_BYTES || compSize > MAX_DOCUMENT_ASSET_BYTES) {
      throw new Error("Documento DOCX excede o limite seguro de descompressão.");
    }
    if (localHeaderOffset + 30 > buf.length) return { validDocx: false, text: null };
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      return { validDocx: false, text: null };
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > buf.length) return { validDocx: false, text: null };

    const rawSlice = buf.subarray(dataStart, dataEnd);
    if (method === 0) {
      xmlBytes = rawSlice;
    } else if (method === 8) {
      const inflated = inflateRawSync(rawSlice, { maxOutputLength: MAX_DOCX_XML_BYTES });
      xmlBytes = new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.byteLength);
    } else {
      return { validDocx: true, text: null };
    }
    break;
  }

  if (!xmlBytes) return { validDocx: false, text: null };

  const xml = new TextDecoder("utf-8").decode(xmlBytes);
  const plain = decodeXmlEntities(
    xml
      .replace(/<w:tab\b[^>]*\/>/g, "\t")
      .replace(/<w:br\b[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_EXTRACTED_TEXT_CHARS);

  return { validDocx: true, text: plain || null };
}

function unescapePdfLiteral(str: string): string {
  return str
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}

function extractPdfOperatorsText(chunk: string): string {
  const parts: string[] = [];
  const btRegex = /BT([\s\S]*?)ET/g;
  let block: RegExpExecArray | null;
  while ((block = btRegex.exec(chunk)) !== null) {
    const body = block[1] ?? "";
    const strRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
    let m: RegExpExecArray | null;
    while ((m = strRegex.exec(body)) !== null) {
      if (m[1] !== undefined) {
        parts.push(unescapePdfLiteral(m[1]));
      } else if (m[2] !== undefined) {
        const innerRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
        let im: RegExpExecArray | null;
        const line: string[] = [];
        while ((im = innerRegex.exec(m[2])) !== null) {
          line.push(unescapePdfLiteral(im[1] ?? ""));
        }
        if (line.length > 0) parts.push(line.join(""));
      }
    }
    parts.push("\n");
  }
  return parts.join(" ");
}

/**
 * Extrator local best-effort para PDFs com streams de texto padrão/FlateDecode (sem LLM).
 * Quando o PDF usa fontes customizadas ou é escaneado, retorna `null` sem impedir o armazenamento/visualização.
 */
export function extractTextFromPdf(buf: Uint8Array): string | null {
  const latin = Buffer.from(buf).toString("latin1");
  const pieces: string[] = [];

  // 1) Blocos BT..ET não comprimidos
  const direct = extractPdfOperatorsText(latin).trim();
  if (direct) pieces.push(direct);

  // 2) Streams FlateDecode comuns
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  let inspected = 0;
  while ((match = streamRegex.exec(latin)) !== null && inspected < 40) {
    inspected += 1;
    const rawStream = Buffer.from(match[1] ?? "", "latin1");
    if (rawStream.length < 4 || rawStream.length > 512_000) continue;
    try {
      const inflated = inflateSync(rawStream, { maxOutputLength: 512_000 });
      const text = extractPdfOperatorsText(inflated.toString("latin1")).trim();
      if (text) pieces.push(text);
    } catch {
      // Stream de imagem ou formato não-Flate: ignora silenciosamente.
    }
    if (pieces.join("\n").length >= MAX_EXTRACTED_TEXT_CHARS) break;
  }

  const combined = pieces
    .join("\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_EXTRACTED_TEXT_CHARS);

  // Descarta ruído binário caso a fonte use CMap cifrado
  const printableRatio =
    combined.length > 0
      ? (combined.match(/[a-zA-ZÀ-ÿ0-9\s.,;:!?()\-'"/]/g)?.length ?? 0) / combined.length
      : 0;
  if (combined.length < 10 || printableRatio < 0.72) {
    return null;
  }
  return combined;
}

/**
 * Valida magic bytes, tamanho máximo e segurança do arquivo enviado antes de gravar no R2.
 * Rejeita SVG, HTML, scripts e executáveis.
 */
export function validateAssetBinary(input: {
  kind: GmAssetKind;
  filename: string;
  bytes: Uint8Array;
}): ValidatedAssetBinary {
  const { kind, bytes } = input;
  const sanitizedFilename = sanitizeFilename(input.filename);

  if (bytes.length === 0) {
    throw new Error("O arquivo enviado está vazio.");
  }

  if (
    kind === "map-background" ||
    kind === "world-map" ||
    kind === "handout-image" ||
    kind === "npc-portrait"
  ) {
    if (bytes.length > MAX_IMAGE_ASSET_BYTES) {
      throw new Error("A imagem excede o limite máximo de 4 MB.");
    }
    const img = detectImageMime(bytes);
    if (!img) {
      throw new Error(
        "Formato de imagem não autorizado. Envie apenas PNG, JPEG ou WebP válidos (SVG/HTML bloqueados).",
      );
    }
    return {
      mimeType: img.mimeType,
      extension: img.extension,
      sanitizedFilename,
      extractedText: null,
      dimensions: readImageDimensions(bytes),
    };
  }

  // kind === "document"
  if (bytes.length > MAX_DOCUMENT_ASSET_BYTES) {
    throw new Error("O documento excede o limite máximo de 4 MB.");
  }

  // 1) PDF (%PDF-)
  if (matchesBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return {
      mimeType: "application/pdf",
      extension: "pdf",
      sanitizedFilename,
      extractedText: extractTextFromPdf(bytes),
      dimensions: null,
    };
  }

  // 2) DOCX (PK\x03\x04 contendo word/document.xml)
  if (matchesBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    const docx = extractTextFromDocx(bytes);
    if (!docx.validDocx) {
      throw new Error(
        "Arquivo ZIP não reconhecido como DOCX válido (word/document.xml ausente).",
      );
    }
    return {
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      extension: "docx",
      sanitizedFilename,
      extractedText: docx.text,
      dimensions: null,
    };
  }

  // 3) Markdown / Texto plano UTF-8 (apenas quando extensão é .md / .markdown / .txt)
  const lower = sanitizedFilename.toLowerCase();
  if (lower.endsWith(".md") || lower.endsWith(".markdown") || lower.endsWith(".txt")) {
    if (bytes.length > MAX_TEXT_ASSET_BYTES) {
      throw new Error("Arquivo de texto excede o limite máximo de 512 KB.");
    }
    try {
      const text = new TextDecoder("utf-8", { fatal: true })
        .decode(bytes)
        .slice(0, MAX_EXTRACTED_TEXT_CHARS);
      return {
        mimeType: lower.endsWith(".txt") ? "text/plain; charset=utf-8" : "text/markdown; charset=utf-8",
        extension: lower.endsWith(".txt") ? "txt" : "md",
        sanitizedFilename,
        extractedText: text.trim() || null,
        dimensions: null,
      };
    } catch {
      throw new Error("Arquivo de texto deve estar codificado em UTF-8 válido.");
    }
  }

  throw new Error(
    "Formato de documento não permitido. Envie PDF, DOCX, Markdown (.md) ou texto (.txt).",
  );
}
