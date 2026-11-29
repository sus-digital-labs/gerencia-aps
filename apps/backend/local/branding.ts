import { lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TRPCError } from "@trpc/server";

const STATE_DIR = "/run/acs-state";
const BRANDING_DIR = join(STATE_DIR, "branding");
const META_FILE = join(BRANDING_DIR, "meta.json");
const MAX_IMAGE_BYTES = 1024 * 1024; // 1 MiB

export type AllowedRasterKind = {
  ext: "png" | "jpg" | "webp";
  mime: "image/png" | "image/jpeg" | "image/webp";
};

export type BrandingMeta = {
  configured: boolean;
  municipalityName: string | null;
  mimeType: string | null;
  updatedAt: string | null;
  imageUrl: string | null;
};

/**
 * Valida exclusivamente por magic bytes imagens raster PNG, JPEG ou WebP.
 * Rejeita SVG, XML, HTML e qualquer formato scriptável.
 */
export function detectRasterImageType(buf: Buffer): AllowedRasterKind | null {
  if (!Buffer.isBuffer(buf) || buf.length < 12 || buf.length > MAX_IMAGE_BYTES) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
    && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  // WebP: "RIFF" .... "WEBP"
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF"
    && buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

function ensureBrandingDir() {
  mkdirSync(BRANDING_DIR, { mode: 0o700, recursive: true });
}

function safeReadMeta(): { municipalityName: string | null; file: string; mimeType: string; updatedAt: string } | null {
  try {
    const raw = readFileSync(META_FILE, "utf8");
    const parsed = JSON.parse(raw) as { municipalityName?: unknown; file?: unknown; mimeType?: unknown; updatedAt?: unknown };
    if (
      typeof parsed.file === "string"
      && /^crest\.(?:png|jpg|webp)$/.test(parsed.file)
      && typeof parsed.mimeType === "string"
      && ["image/png", "image/jpeg", "image/webp"].includes(parsed.mimeType)
      && typeof parsed.updatedAt === "string"
    ) {
      return {
        municipalityName: typeof parsed.municipalityName === "string" ? parsed.municipalityName : null,
        file: parsed.file,
        mimeType: parsed.mimeType,
        updatedAt: parsed.updatedAt,
      };
    }
  } catch { /* sem brasão salvo */ }
  return null;
}

export function getBrandingMeta(): BrandingMeta {
  const meta = safeReadMeta();
  if (!meta) {
    return { configured: false, municipalityName: null, mimeType: null, updatedAt: null, imageUrl: null };
  }
  try {
    const target = join(BRANDING_DIR, meta.file);
    const st = lstatSync(target);
    if (!st.isFile() || st.size === 0 || st.size > MAX_IMAGE_BYTES) throw new Error("invalid");
    return {
      configured: true,
      municipalityName: meta.municipalityName,
      mimeType: meta.mimeType,
      updatedAt: meta.updatedAt,
      imageUrl: `/api/local/branding/image?v=${encodeURIComponent(meta.updatedAt)}`,
    };
  } catch {
    return { configured: false, municipalityName: null, mimeType: null, updatedAt: null, imageUrl: null };
  }
}

export function saveBrandingCrest(input: { buffer: Buffer; municipalityName?: string | null }): BrandingMeta {
  const kind = detectRasterImageType(input.buffer);
  if (!kind) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Envie apenas uma imagem raster PNG, JPEG ou WebP de até 1 MiB (SVG não é permitido).",
    });
  }
  ensureBrandingDir();
  for (const ext of ["png", "jpg", "webp"] as const) {
    try { unlinkSync(join(BRANDING_DIR, `crest.${ext}`)); } catch { /* não existia */ }
  }
  const file = `crest.${kind.ext}`;
  const updatedAt = new Date().toISOString();
  const cleanName = typeof input.municipalityName === "string"
    ? input.municipalityName.trim().replace(/[<>]/g, "").slice(0, 80) || null
    : null;
  writeFileSync(join(BRANDING_DIR, file), input.buffer, { mode: 0o600 });
  writeFileSync(META_FILE, JSON.stringify({ municipalityName: cleanName, file, mimeType: kind.mime, updatedAt }), { mode: 0o600 });
  return getBrandingMeta();
}

export function deleteBrandingCrest(): BrandingMeta {
  for (const ext of ["png", "jpg", "webp"] as const) {
    try { unlinkSync(join(BRANDING_DIR, `crest.${ext}`)); } catch { /* ok */ }
  }
  try { unlinkSync(META_FILE); } catch { /* ok */ }
  return getBrandingMeta();
}

export function readBrandingImage(): { buffer: Buffer; mimeType: string } | null {
  const meta = safeReadMeta();
  if (!meta) return null;
  try {
    const buf = readFileSync(join(BRANDING_DIR, meta.file));
    const verified = detectRasterImageType(buf);
    if (!verified || verified.mime !== meta.mimeType) return null;
    return { buffer: buf, mimeType: verified.mime };
  } catch {
    return null;
  }
}
