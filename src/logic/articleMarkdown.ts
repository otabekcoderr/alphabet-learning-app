export type MarkdownInlineToken =
  | { type: 'text'; value: string }
  | { type: 'strong'; value: string }
  | { type: 'em'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string };

export type MarkdownBlock =
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'paragraph'; tokens: MarkdownInlineToken[] }
  | { type: 'ul'; items: MarkdownInlineToken[][] }
  | { type: 'ol'; items: MarkdownInlineToken[][] }
  | { type: 'blockquote'; tokens: MarkdownInlineToken[] };

/** Allow only safe https://, http://, or relative / links. Blocks javascript:, data:, vbscript:, etc. */
export function isSafeArticleUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseInlineTokens(rawText: string): MarkdownInlineToken[] {
  const text = rawText || '';
  const tokens: MarkdownInlineToken[] = [];
  const pattern = /(\*\*([^*\n]+?)\*\*|\*([^*\n]+?)\*|`([^`\n]+?)`|\[([^\]]+)\]\(([^)\s]+)\))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }

    if (match[2] !== undefined) {
      tokens.push({ type: 'strong', value: match[2] });
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'em', value: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: 'code', value: match[4] });
    } else if (match[5] !== undefined && match[6] !== undefined) {
      if (isSafeArticleUrl(match[6])) {
        tokens.push({ type: 'link', label: match[5], href: match[6].trim() });
      } else {
        tokens.push({ type: 'text', value: match[5] });
      }
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens.length > 0 ? tokens : [{ type: 'text', value: text }];
}

export function parseMarkdownBlocks(rawMarkdown: string): MarkdownBlock[] {
  const lines = (rawMarkdown || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = (lines[i] ?? '').trim();
    if (!line) {
      i++;
      continue;
    }

    if (line.startsWith('### ')) {
      blocks.push({ type: 'h3', text: line.slice(4).trim() });
      i++;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push({ type: 'h2', text: line.slice(3).trim() });
      i++;
      continue;
    }
    if (line.startsWith('# ')) {
      blocks.push({ type: 'h2', text: line.slice(2).trim() });
      i++;
      continue;
    }

    if (line.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('> ')) {
        quoteLines.push((lines[i] ?? '').trim().slice(2).trim());
        i++;
      }
      blocks.push({ type: 'blockquote', tokens: parseInlineTokens(quoteLines.join(' ')) });
      continue;
    }

    if (/^[-*•]\s+/.test(line)) {
      const items: MarkdownInlineToken[][] = [];
      while (i < lines.length && /^[-*•]\s+/.test((lines[i] ?? '').trim())) {
        items.push(parseInlineTokens((lines[i] ?? '').trim().replace(/^[-*•]\s+/, '')));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: MarkdownInlineToken[][] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        items.push(parseInlineTokens((lines[i] ?? '').trim().replace(/^\d+\.\s+/, '')));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = (lines[i] ?? '').trim();
      if (
        !cur ||
        cur.startsWith('#') ||
        cur.startsWith('> ') ||
        /^[-*•]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur)
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', tokens: parseInlineTokens(paraLines.join(' ')) });
    }
  }

  return blocks;
}
