import {
  MAX_UPLOAD_FILE_SIZE_BYTES,
  PROFILE_IMAGE_MEDIA_TYPES,
} from "$lib/constants";
import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const matchesProfileImageType = (data: Uint8Array, contentType: string) => {
  const startsWith = (signature: number[], offset = 0) =>
    signature.every((byte, index) => data[offset + index] === byte);

  switch (contentType) {
    case "image/png":
      return startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/jpeg":
      return startsWith([0xff, 0xd8, 0xff]);
    case "image/gif":
      return (
        startsWith([0x47, 0x49, 0x46, 0x38]) &&
        (data[4] === 0x37 || data[4] === 0x39) &&
        data[5] === 0x61
      );
    case "image/webp":
      return (
        startsWith([0x52, 0x49, 0x46, 0x46]) &&
        startsWith([0x57, 0x45, 0x42, 0x50], 8)
      );
    default:
      return false;
  }
};

const tooLarge = () =>
  json({ message: "File exceeds maximum size of 10 MB." }, { status: 413 });

export const POST = (async ({ locals, request, url }) => {
  if (!locals.auth) {
    return json({ message: "Unauthorized." }, { status: 401 });
  }

  const purpose =
    url.searchParams.get("purpose") === "chat_attachment"
      ? "chat_attachment"
      : "image";
  if (purpose === "image" && !locals.auth.user.emailVerified) {
    return json(
      { message: "Verify your email before uploading." },
      { status: 403 },
    );
  }

  const contentType = request.headers
    .get("content-type")
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  if (!contentType) {
    return json({ message: "File content type is required." }, { status: 400 });
  }
  if (
    purpose === "image" &&
    !PROFILE_IMAGE_MEDIA_TYPES.some((type) => type === contentType)
  ) {
    return json(
      { message: "This file type is not supported." },
      { status: 415 },
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_UPLOAD_FILE_SIZE_BYTES) return tooLarge();

  const reader = request.body?.getReader();
  if (!reader) {
    return json({ message: "File content is required." }, { status: 400 });
  }
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > MAX_UPLOAD_FILE_SIZE_BYTES - received) {
        void reader.cancel().catch(() => {});
        return tooLarge();
      }
      received += value.byteLength;
      if (value.byteLength > 0) chunks.push(value);
    }
  } catch {
    return json({ message: "Could not read the upload." }, { status: 400 });
  } finally {
    reader.releaseLock();
  }

  const data = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  if (purpose === "image" && !matchesProfileImageType(data, contentType)) {
    return json(
      { message: "File contents do not match the image type." },
      { status: 415 },
    );
  }

  const result = await locals.container.uploadService.uploadFile({
    contentType,
    fileSizeBytes: data.byteLength,
    purpose,
    data,
  });
  if (!result.success) {
    return json({ message: result.error }, { status: 400 });
  }

  return json(result.data);
}) satisfies RequestHandler;
