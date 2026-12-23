import { createHash, createHmac } from "node:crypto";

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
}

export function getR2Config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  // Compatível com o legado dvinte-server (R2_ACCESS_SECRET_KEY) e padrão S3/R2 (R2_SECRET_ACCESS_KEY)
  const secretAccessKey =
    process.env.R2_ACCESS_SECRET_KEY?.trim() ||
    process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    return null;
  }
  return { accountId, accessKeyId, secretAccessKey, bucketName };
}

export function isR2Configured(): boolean {
  return getR2Config() !== null;
}

function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

function encodeRfc3986Path(path: string): string {
  return path
    .split("/")
    .map((segment) =>
      encodeURIComponent(segment).replace(
        /[!'()*]/g,
        (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join("/");
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

export function signR2Request(input: {
  config: R2Config;
  method: "GET" | "PUT" | "DELETE" | "HEAD";
  key: string;
  contentType?: string;
  payloadHash: string;
  date?: Date;
}): { url: string; headers: Record<string, string> } {
  const { config, method, key, contentType, payloadHash } = input;
  const { amzDate, dateStamp } = formatAmzDate(input.date ?? new Date());
  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const cleanKey = key.replace(/^\/+/, "");
  const canonicalUri = `/${encodeRfc3986Path(config.bucketName)}/${encodeRfc3986Path(cleanKey)}`;
  const url = `https://${host}${canonicalUri}`;

  const headerEntries: Array<[string, string]> = [
    ["host", host],
    ["x-amz-content-sha256", payloadHash],
    ["x-amz-date", amzDate],
  ];
  if (contentType) {
    headerEntries.push(["content-type", contentType]);
  }
  headerEntries.sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalHeaders = headerEntries.map(([k, v]) => `${k}:${v}\n`).join("");
  const signedHeaders = headerEntries.map(([k]) => k).join(";");

  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const region = "auto";
  const service = "s3";
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    Authorization: authorization,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...(contentType ? { "Content-Type": contentType } : {}),
  };

  return { url, headers };
}

export async function r2PutObject(
  key: string,
  body: Uint8Array,
  contentType: string,
): Promise<{ sha256: string }> {
  const config = getR2Config();
  if (!config) {
    throw new Error(
      "Storage Cloudflare R2 não configurado (defina R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_ACCESS_SECRET_KEY e R2_BUCKET_NAME).",
    );
  }
  const payloadHash = sha256Hex(body);
  const { url, headers } = signR2Request({
    config,
    method: "PUT",
    key,
    contentType,
    payloadHash,
  });
  const res = await fetch(url, {
    method: "PUT",
    headers,
    body: Buffer.from(body),
  });
  if (!res.ok) {
    throw new Error(`Falha ao enviar arquivo para o Cloudflare R2 (HTTP ${res.status}).`);
  }
  return { sha256: payloadHash };
}

export async function r2GetObject(key: string): Promise<{
  body: Uint8Array;
  contentType: string | null;
}> {
  const config = getR2Config();
  if (!config) {
    throw new Error("Storage Cloudflare R2 não configurado.");
  }
  const payloadHash = sha256Hex("");
  const { url, headers } = signR2Request({
    config,
    method: "GET",
    key,
    payloadHash,
  });
  const res = await fetch(url, {
    method: "GET",
    headers,
    cache: "no-store",
  });
  if (res.status === 404) {
    throw new Error("Arquivo indisponível no storage.");
  }
  if (!res.ok) {
    throw new Error(`Falha ao ler arquivo do Cloudflare R2 (HTTP ${res.status}).`);
  }
  const buf = new Uint8Array(await res.arrayBuffer());
  return {
    body: buf,
    contentType: res.headers.get("content-type"),
  };
}

export async function r2DeleteObject(key: string): Promise<void> {
  const config = getR2Config();
  if (!config) return;
  const payloadHash = sha256Hex("");
  const { url, headers } = signR2Request({
    config,
    method: "DELETE",
    key,
    payloadHash,
  });
  await fetch(url, { method: "DELETE", headers }).catch(() => undefined);
}
