import { MAX_UPLOAD_FILE_SIZE_BYTES } from "$lib/constants";
import { describe, expect, test, vi } from "vitest";
import { POST } from "../../../src/routes/api/uploads/+server";

const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const verified = { user: { emailVerified: true } };

const upload = async (
  auth: { user: { emailVerified: boolean } } | undefined,
  body: Uint8Array<ArrayBuffer>,
  contentType = "image/png",
  search = "",
) => {
  const url = new URL("https://app.example.test/api/uploads" + search);
  const uploadFile = vi.fn(async () => ({
    success: true as const,
    data: { url: "https://cdn.example.test/file.png" },
  }));
  const request = new Request(url, {
    method: "POST",
    headers: { "content-type": contentType },
    body,
  });
  const response = await POST({
    request,
    url,
    locals: { auth, container: { uploadService: { uploadFile } } },
  } as unknown as Parameters<typeof POST>[0]);
  return { response, uploadFile };
};

describe("profile uploads", () => {
  test("requires an authenticated and email-verified user", async () => {
    for (const [auth, status] of [
      [undefined, 401],
      [{ user: { emailVerified: false } }, 403],
    ] as const) {
      const result = await upload(auth, png);
      expect(result.response.status).toBe(status);
      expect(result.uploadFile).not.toHaveBeenCalled();
    }
  });

  test("rejects unsupported and mismatched content", async () => {
    for (const type of ["image/svg+xml", "image/jpeg"]) {
      const result = await upload(verified, png, type);
      expect(result.response.status).toBe(415);
      expect(result.uploadFile).not.toHaveBeenCalled();
    }
  });

  test("checks actual body bytes before calling storage", async () => {
    const result = await upload(
      verified,
      new Uint8Array(MAX_UPLOAD_FILE_SIZE_BYTES + 1),
    );
    expect(result.response.status).toBe(413);
    expect(result.uploadFile).not.toHaveBeenCalled();
  });

  test("passes recognized raster data to storage as an image", async () => {
    const result = await upload(verified, png);
    expect(result.response.status).toBe(200);
    expect(result.uploadFile).toHaveBeenCalledWith({
      contentType: "image/png",
      fileSizeBytes: png.byteLength,
      purpose: "image",
      data: png,
    });
  });

  test("retains the separate chat attachment purpose", async () => {
    const result = await upload(
      verified,
      Uint8Array.of(1),
      "application/pdf",
      "?purpose=chat_attachment",
    );
    expect(result.response.status).toBe(200);
    expect(result.uploadFile).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: "chat_attachment" }),
    );
  });
});
