import { createCreateUploadUrl } from "$lib/server/services/upload/methods/create-upload-url";
import { Storage } from "@repo/storage";
import type { StartedMinioContainer } from "@testcontainers/minio";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  ensureTestBucket,
  startMinioContainer,
  stopMinioContainer,
  TEST_BUCKET,
} from "../../helpers/minio";
import { createTestLogger } from "../../helpers/logger";

let container: StartedMinioContainer;
let createUploadUrl: ReturnType<typeof createCreateUploadUrl>;

beforeAll(async () => {
  container = await startMinioContainer();
  await ensureTestBucket(container);
  createUploadUrl = createCreateUploadUrl({
    logger: createTestLogger() as never,
    storage: new Storage({
      region: "us-east-1",
      endpoint: container.getConnectionUrl(),
      accessKeyId: container.getUsername(),
      secretAccessKey: container.getPassword(),
      bucket: TEST_BUCKET,
    }),
    config: {
      cdnBaseUrl: container.getConnectionUrl(),
      maxUploadSizeBytes: 1024,
    },
  });
});
afterAll(async () => {
  if (container) await stopMinioContainer(container);
});

test("a presigned upload accepts only the declared, allowed size", async () => {
  expect(
    await createUploadUrl({
      contentType: "text/plain",
      fileSizeBytes: 0,
      purpose: "chat_attachment",
    }),
  ).toMatchObject({ success: false });
  expect(
    await createUploadUrl({
      contentType: "text/plain",
      fileSizeBytes: 1025,
      purpose: "chat_attachment",
    }),
  ).toMatchObject({ success: false });

  const result = await createUploadUrl({
    contentType: "text/plain",
    fileSizeBytes: 16,
    purpose: "chat_attachment",
  });
  if (!result.success) throw new Error(result.error);
  const put = (body: string) =>
    fetch(result.data.presignedUrl, {
      method: "PUT",
      body,
      headers: { "Content-Type": "text/plain" },
    });

  // The URL must not let a client upload more than it declared.
  const oversized = await put("x".repeat(4096));
  expect(oversized.ok).toBe(false);
  expect(await oversized.text()).not.toContain("NoSuchBucket");
  expect((await put("x".repeat(16))).ok).toBe(true);
});
