import {
  CHAT_ATTACHMENT_MEDIA_TYPES,
  MAX_CHAT_ATTACHMENTS,
} from "$lib/constants";
import type { UIMessage } from "ai";

const attachmentMediaTypes = new Set<string>(CHAT_ATTACHMENT_MEDIA_TYPES);

const isUploadedAttachment = (attachmentUrl: string, cdnBaseUrl: string) => {
  try {
    const url = new URL(attachmentUrl);
    const base = new URL(cdnBaseUrl);
    return (
      url.origin === base.origin &&
      url.pathname.startsWith(new URL("chat-attachments/", base).pathname)
    );
  } catch {
    return false;
  }
};

/** A user message holds only text and a few files that were uploaded through Orvo. */
const hasValidUserParts = (parts: UIMessage["parts"], cdnBaseUrl?: string) =>
  parts.filter((part) => part.type === "file").length <= MAX_CHAT_ATTACHMENTS &&
  parts.every((part) => {
    if (part.type === "text") return typeof part.text === "string";
    return (
      part.type === "file" &&
      cdnBaseUrl !== undefined &&
      attachmentMediaTypes.has(part.mediaType) &&
      (part.filename?.length ?? 0) <= 255 &&
      isUploadedAttachment(part.url, cdnBaseUrl)
    );
  });

export { hasValidUserParts };
