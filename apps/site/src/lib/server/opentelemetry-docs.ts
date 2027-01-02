import { childrenOf, docsByKey } from './docs';

const snippets = import.meta.glob('/content/snippets/opentelemetry/*.md', {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>;

const expandOpenTelemetryDoc = (key: string, content: string) => {
  if (!key.startsWith('opentelemetry/')) return content;

  return content.replace(/^<!-- otel:([\w-]+) -->$/gm, (_, name: string) => {
    if (name === 'framework-links') {
      const links = childrenOf(key);
      return links.length
        ? '## Using a framework?\n\n' +
            links.map(({ href, title }) => `[${title}](${href})`).join(' · ')
        : '';
    }
    if (name === 'language-links') {
      return childrenOf('opentelemetry')
        .filter(({ href }) => href !== '/docs/' + key && href !== '/docs/opentelemetry/collector')
        .map(
          ({ href, title, children }) =>
            `- **[${title}](${href})**` +
            (children.length
              ? '  \n  ' + children.map(({ href, title }) => `[${title}](${href})`).join(' · ')
              : '')
        )
        .join('\n');
    }
    const snippet = snippets[`/content/snippets/opentelemetry/${name}.md`];
    if (snippet === undefined)
      throw new Error('Unknown OpenTelemetry docs snippet ' + name + ' in ' + key);
    return snippet.trimEnd().replaceAll('{{service}}', docsByKey.get(key)!.parts.at(-1) + '-demo');
  });
};

export { expandOpenTelemetryDoc };
