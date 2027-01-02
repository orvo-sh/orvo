type Part = { text: string; class: string };

const TOKEN =
  /(?<comment>(?:^|\s)#\s.*$|\/\/\s.*$)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<keyword>\b(?:import|from|const|let|await|async|function|def|func|return|if|err|nil|export|try|finally|true|false)\b)|(?<variable>\$\{\{.*?\}\}|\$[A-Z_]+)/gm;
const classes = {
  comment: 'text-muted-foreground',
  string: 'text-emerald-700',
  keyword: 'text-primary',
  variable: 'text-primary'
} as const;

const highlight = (line: string): Part[] => {
  const parts: Part[] = [];
  let last = 0;
  for (const match of line.matchAll(TOKEN)) {
    if (match.index > last) parts.push({ text: line.slice(last, match.index), class: '' });
    const kind = (Object.keys(classes) as (keyof typeof classes)[]).find(
      (name) => match.groups?.[name] !== undefined
    )!;
    parts.push({ text: match[0], class: classes[kind] });
    last = match.index + match[0].length;
  }
  if (last < line.length) parts.push({ text: line.slice(last), class: '' });
  return parts;
};

/** Splits a snippet into coloured lines. Lines touching a «…» stretch are marked as added. */
const codeLines = (code: string) => {
  let adding = false;
  return code.split('\n').map((raw) => {
    const added = adding || raw.includes('«');
    const open = raw.lastIndexOf('«');
    const close = raw.lastIndexOf('»');
    if (open !== close) adding = open > close;
    return { added, parts: highlight(raw.replace(/[«»]/g, '')) };
  });
};

export { codeLines, highlight };
