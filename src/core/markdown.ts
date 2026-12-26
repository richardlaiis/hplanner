/**
 * Lightweight, zero-dependency, XSS-safe Markdown-to-HTML renderer for lecture and meeting notes.
 * Always escapes raw HTML before applying block and inline formatting rules.
 */

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInline(escaped: string): string {
  // Preserve inline code spans first so markers inside `code` are not formatted.
  const codeSpans: string[] = [];
  let text = escaped.replace(/`([^`]+)`/g, (_match, code: string) => {
    const idx = codeSpans.length;
    codeSpans.push(`<code>${code}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // Bold (**text**), italic (*text*), strikethrough (~~text~~)
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  text = text.replace(/~~([^~]+)~~/g, '<del>$1</del>');

  // Restore inline code spans
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_match, idxStr: string) => {
    return codeSpans[Number(idxStr)] ?? '';
  });

  return text;
}

interface ListFrame {
  indent: number;
  tag: 'ul' | 'ol';
  isChecklist: boolean;
}

function measureIndent(rawWhitespace: string): number {
  let width = 0;
  for (const ch of rawWhitespace) {
    width += ch === '\t' ? 2 : 1;
  }
  return width;
}

export function renderSafeMarkdown(source: string): string {
  const trimmed = source.trim();
  if (!trimmed) {
    return '<p class="md-empty">(Empty note)</p>';
  }

  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];
  const listStack: ListFrame[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];

  const closeAllLists = () => {
    while (listStack.length > 0) {
      const frame = listStack.pop()!;
      htmlParts.push(`</${frame.tag}>`);
    }
  };

  const syncListStack = (indent: number, tag: 'ul' | 'ol', isChecklist: boolean) => {
    while (listStack.length > 0 && listStack[listStack.length - 1].indent > indent) {
      const popped = listStack.pop()!;
      htmlParts.push(`</${popped.tag}>`);
    }

    if (listStack.length > 0) {
      const top = listStack[listStack.length - 1];
      if (top.indent === indent && (top.tag !== tag || top.isChecklist !== isChecklist)) {
        listStack.pop();
        htmlParts.push(`</${top.tag}>`);
      }
    }

    if (listStack.length === 0 || listStack[listStack.length - 1].indent < indent) {
      const cls = isChecklist ? 'md-checklist' : 'md-list';
      htmlParts.push(`<${tag} class="${cls}">`);
      listStack.push({ indent, tag, isChecklist });
    }
  };

  for (const rawLine of lines) {
    if (rawLine.trim().startsWith('```')) {
      closeAllLists();
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLines = [];
      } else {
        htmlParts.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        inCodeBlock = false;
        codeLines = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    const line = rawLine.trimEnd();
    if (!line.trim()) {
      closeAllLists();
      continue;
    }

    // Horizontal rule (---, ***)
    if (/^\s*(?:-{3,}|\*{3,})\s*$/.test(line)) {
      closeAllLists();
      htmlParts.push('<hr class="md-hr" />');
      continue;
    }

    // Headings (#, ##, ###, ####)
    const headingMatch = /^\s*(#{1,4})\s+(.+)$/.exec(line);
    if (headingMatch) {
      closeAllLists();
      const level = headingMatch[1].length;
      htmlParts.push(`<h${level}>${renderInline(escapeHtml(headingMatch[2]))}</h${level}>`);
      continue;
    }

    // Blockquote (> text)
    const quoteMatch = /^\s*>\s?(.*)$/.exec(line);
    if (quoteMatch) {
      closeAllLists();
      htmlParts.push(`<blockquote>${renderInline(escapeHtml(quoteMatch[1]))}</blockquote>`);
      continue;
    }

    // Checklist items (- [ ] / - [x] / - [] / indented)
    const checkMatch = /^(\s*)[-*+]\s+\[([ xX]?)\]\s+(.+)$/.exec(line);
    if (checkMatch) {
      const indent = measureIndent(checkMatch[1]);
      syncListStack(indent, 'ul', true);
      const checked = checkMatch[2].toLowerCase() === 'x';
      const box = checked ? '☑' : '☐';
      const cls = checked ? 'md-check is-checked' : 'md-check';
      htmlParts.push(
        `<li class="${cls}"><span class="md-check-box">${box}</span> ${renderInline(
          escapeHtml(checkMatch[3])
        )}</li>`
      );
      continue;
    }

    // Unordered bullet list items (- item / * item / + item, including indented)
    const ulMatch = /^(\s*)[-*+]\s+(.+)$/.exec(line);
    if (ulMatch) {
      const indent = measureIndent(ulMatch[1]);
      syncListStack(indent, 'ul', false);
      htmlParts.push(`<li>${renderInline(escapeHtml(ulMatch[2]))}</li>`);
      continue;
    }

    // Ordered list items (1. item / 2) item, including indented)
    const olMatch = /^(\s*)\d+[.)]\s+(.+)$/.exec(line);
    if (olMatch) {
      const indent = measureIndent(olMatch[1]);
      syncListStack(indent, 'ol', false);
      htmlParts.push(`<li>${renderInline(escapeHtml(olMatch[2]))}</li>`);
      continue;
    }

    // Regular paragraph line
    closeAllLists();
    htmlParts.push(`<p>${renderInline(escapeHtml(line.trim()))}</p>`);
  }

  if (inCodeBlock) {
    htmlParts.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }
  closeAllLists();

  return htmlParts.join('\n');
}
