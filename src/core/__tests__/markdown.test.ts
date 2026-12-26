import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, renderSafeMarkdown } from '../markdown.ts';

describe('renderSafeMarkdown', () => {
  it('escapes raw HTML tags to prevent XSS', () => {
    assert.equal(
      escapeHtml('<script>alert("x")</script>'),
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'
    );
    const html = renderSafeMarkdown('<img src=x onerror=alert(1)> **safe**');
    assert.equal(html.includes('<img'), false);
    assert.equal(html.includes('&lt;img'), true);
    assert.equal(html.includes('<strong>safe</strong>'), true);
  });

  it('renders headings, bold, italic, inline code, lists, checklists, quotes, and code blocks', () => {
    const md = [
      '# Lecture 4',
      '> Remember **big-O** notation',
      '- [x] Read *Chapter 3*',
      '- [] Solve `O(n log n)` proof',
      '+ Regular bullet with ~~old~~ note',
      '```',
      'if (a < b) return a;',
      '```',
    ].join('\n');

    const html = renderSafeMarkdown(md);
    assert.equal(html.includes('<h1>Lecture 4</h1>'), true);
    assert.equal(
      html.includes('<blockquote>Remember <strong>big-O</strong> notation</blockquote>'),
      true
    );
    assert.equal(html.includes('<ul class="md-checklist">'), true);
    assert.equal(html.includes('class="md-check is-checked"'), true);
    assert.equal(html.includes('<em>Chapter 3</em>'), true);
    assert.equal(html.includes('<code>O(n log n)</code>'), true);
    assert.equal(html.includes('<del>old</del>'), true);
    assert.equal(html.includes('<pre><code>if (a &lt; b) return a;</code></pre>'), true);
  });

  it('renders ordered lists and nested indented lists cleanly', () => {
    const md = [
      '1. First step',
      '  - Sub bullet A',
      '  - Sub bullet B',
      '    - [x] Nested check',
      '2. Second step',
    ].join('\n');

    const html = renderSafeMarkdown(md);
    assert.equal(html.includes('<ol class="md-list">'), true);
    assert.equal(html.includes('<li>First step</li>'), true);
    assert.equal(html.includes('<ul class="md-list">'), true);
    assert.equal(html.includes('<li>Sub bullet A</li>'), true);
    assert.equal(html.includes('<ul class="md-checklist">'), true);
    assert.equal(html.includes('<li>Second step</li>'), true);
    assert.equal(html.includes('</ol>'), true);
  });

  it('does not format markdown tokens inside inline code spans', () => {
    const html = renderSafeMarkdown('Use `**literal**` here');
    assert.equal(html.includes('<code>**literal**</code>'), true);
    assert.equal(html.includes('<strong>'), false);
  });

  it('renders empty placeholder for blank content', () => {
    assert.equal(renderSafeMarkdown('   '), '<p class="md-empty">(Empty note)</p>');
  });
});
