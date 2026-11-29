import { describe, expect, it } from "vitest";
import { detectRasterImageType } from "./branding";

describe("branding raster magic-byte validation", () => {
  it("aceita apenas PNG, JPEG e WebP validos", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
    const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBP"), Buffer.from([0, 0])]);
    expect(detectRasterImageType(png)).toEqual({ ext: "png", mime: "image/png" });
    expect(detectRasterImageType(jpg)).toEqual({ ext: "jpg", mime: "image/jpeg" });
    expect(detectRasterImageType(webp)).toEqual({ ext: "webp", mime: "image/webp" });
  });

  it("rejeita SVG, HTML e payloads fora do limite", () => {
    expect(detectRasterImageType(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"))).toBeNull();
    expect(detectRasterImageType(Buffer.from("<!doctype html><html></html>"))).toBeNull();
    expect(detectRasterImageType(Buffer.alloc(1024 * 1024 + 1))).toBeNull();
    expect(detectRasterImageType(Buffer.from("tiny"))).toBeNull();
  });
});
