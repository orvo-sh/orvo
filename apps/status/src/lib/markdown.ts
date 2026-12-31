/**
 * A deliberately small Markdown subset for post updates. Everything is HTML-escaped first, so
 * nothing a post author writes can become markup: only paragraphs, line breaks, **bold**,
 * *italic*, `code` and https links are produced, by this code.
 */

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const inline = (escaped: string) =>
  escaped
    .replace(/`([^`]+)`/gu, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/gu, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/gu, '$1<em>$2</em>')
    .replace(
      /\[([^\]]+)\]\((https:\/\/[^\s)"]+)\)/gu,
      '<a href="$2" rel="nofollow noopener noreferrer" target="_blank">$1</a>'
    );

const renderMarkdown = (source: string) =>
  source
    .trim()
    .split(/\n{2,}/u)
    .map((paragraph) => `<p>${inline(escapeHtml(paragraph)).replaceAll('\n', '<br>')}</p>`)
    .join('');

export { escapeHtml, renderMarkdown };
