/**
 * Browsers only offer `navigator.clipboard` on HTTPS and localhost, but a self-hosted
 * Orvo may be opened over plain HTTP on a local network. The older copy command still
 * works there, so every copy button keeps working without its own check.
 */
const installClipboardFallback = () => {
  if (navigator.clipboard) return;

  const writeText = async (text: string) => {
    const onCopy = (event: ClipboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      event.clipboardData?.setData("text/plain", text);
    };
    document.addEventListener("copy", onCopy, { capture: true, once: true });
    try {
      if (!document.execCommand("copy")) throw new Error("Copy was blocked.");
    } finally {
      document.removeEventListener("copy", onCopy, { capture: true });
    }
  };

  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
};

export { installClipboardFallback };
