import { describe, it, expect } from 'vitest';
import { tocLabels, rgDescription, shorten, decode, tidyDataview, unresolvedLinksToText, userEleventySetup } from './userSetup.js';

describe('unresolvedLinksToText', () => {
  it('turns a link to a missing or unpublished note into plain text', () => {
    const html = '<p>See <a class="internal-link is-unresolved" href="/404" target="">Dynamics</a> here.</p>';
    expect(unresolvedLinksToText(html)).toBe('<p>See <span class="rg-unresolved">Dynamics</span> here.</p>');
  });

  it('handles minified attributes (unquoted href)', () => {
    const html = '<p><a class="internal-link is-unresolved" href=/404 target>Coarse Graining</a></p>';
    expect(unresolvedLinksToText(html)).toBe('<p><span class="rg-unresolved">Coarse Graining</span></p>');
  });

  it('keeps inner markup of the link text', () => {
    const html = '<a class="internal-link is-unresolved" href="/404"><em>Bit</em></a>';
    expect(unresolvedLinksToText(html)).toBe('<span class="rg-unresolved"><em>Bit</em></span>');
  });

  it('leaves working internal links untouched', () => {
    const html = '<p><a class="internal-link" href="/notes/distinction" data-note-icon="">Distinction</a></p>';
    expect(unresolvedLinksToText(html)).toBe(html);
  });

  it('returns the input unchanged when there is nothing to fix', () => {
    expect(unresolvedLinksToText('')).toBe('');
    expect(unresolvedLinksToText(undefined)).toBe(undefined);
  });
});

describe('userEleventySetup registration', () => {
  const unresolved = '<a class="internal-link is-unresolved" href="/404" target="">Bit</a>';

  function fakeConfig() {
    const filters = { link: () => unresolved };
    const transforms = {};
    return {
      filters,
      transforms,
      getFilter: (name) => filters[name],
      addFilter: (name, fn) => { filters[name] = fn; },
      addTransform: (name, fn) => { transforms[name] = fn; },
    };
  }

  it('.eleventy.js calls userEleventySetup, so the fix is actually wired in', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../../.eleventy.js', import.meta.url), 'utf8');
    expect(src).toMatch(/^\s*userEleventySetup\(eleventyConfig\);/m);
  });

  it('registers a transform that fixes HTML pages and skips other output', () => {
    const cfg = fakeConfig();
    userEleventySetup(cfg);
    const t = cfg.transforms['rg-unresolved-links'];
    expect(t.call({ page: { outputPath: 'dist/notes/x/index.html' } }, unresolved))
      .toBe('<span class="rg-unresolved">Bit</span>');
    expect(t.call({ page: { outputPath: 'dist/feed.xml' } }, unresolved)).toBe(unresolved);
  });

  it('wraps the stock link filter so feed.xml gets plain text too', () => {
    const cfg = fakeConfig();
    userEleventySetup(cfg);
    const link = cfg.filters.link;
    expect(link.call({ page: { outputPath: 'dist/feed.xml' } }, '[[Bit|Bit]]'))
      .toBe('<span class="rg-unresolved">Bit</span>');
    // HTML pages are left to the transform
    expect(link.call({ page: { outputPath: 'dist/notes/x/index.html' } }, '[[Bit|Bit]]')).toBe(unresolved);
  });
});

describe('tocLabels', () => {
  const nav = (inner) => `<nav class="toc"><ol><li><a href="#x">${inner}</a></li></ol></nav>`;

  it('turns wikilinks into their labels', () => {
    expect(tocLabels(nav('1. Extraction ([[OT Layer|OT Layer]] → [[Edge]])')))
      .toContain('>1. Extraction (OT Layer → Edge)<');
  });

  it('handles escaped pipes, folders and heading anchors', () => {
    expect(tocLabels(nav('[[N\\|Al]] [[Fold/Note]] [[a#h|x]]'))).toContain('>Al Note x<');
  });

  it('drops callout markers', () => {
    expect(tocLabels(nav('[!fail]- Anti-patterns'))).toContain('>Anti-patterns<');
  });

  it('leaves text outside the TOC alone', () => {
    const html = '<p>[[Keep|me]]</p>' + nav('[[A|B]]');
    expect(tocLabels(html)).toContain('<p>[[Keep|me]]</p>');
  });
});

describe('decode', () => {
  it('decodes named and numeric entities in one pass', () => {
    expect(decode('a &mdash; b &#8217; c &#x2026; &amp;')).toBe('a — b ’ c … &');
  });

  it('never turns &amp;lt; into a tag', () => {
    expect(decode('&amp;lt;script&amp;gt;')).toBe('&lt;script&gt;');
  });
});

describe('shorten', () => {
  it('keeps short text', () => {
    expect(shorten('short text')).toBe('short text');
  });

  it('cuts at a space and adds an ellipsis', () => {
    const out = shorten('word '.repeat(60));
    expect(out.endsWith('word…')).toBe(true);
    expect(Array.from(out).length).toBeLessThanOrEqual(160);
  });

  it('never splits an emoji', () => {
    const out = shorten('x'.repeat(150) + '😀'.repeat(20));
    expect(out).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
  });
});

describe('rgDescription', () => {
  it('uses a hub description first', () => {
    expect(rgDescription('<p>whatever body text that is long enough to qualify here</p>',
      { banner: { description: 'Hub page for the reading notes and their sources.' } }))
      .toBe('Hub page for the reading notes and their sources.');
  });

  it('describes books neutrally instead of using the publisher blurb', () => {
    expect(rgDescription('<p>body</p>', {
      type: 'book', title: 'Ishmael', authors: ['[[Daniel-Quinn|Daniel Quinn]]'],
      description: 'One of the most beloved and bestselling novels ever published.',
    })).toBe('Reading notes on Ishmael by Daniel Quinn.');
  });

  it('joins several book authors', () => {
    expect(rgDescription('', { tags: ['#booknotes'], title: 'T', authors: ['A', 'B', 'C'] }))
      .toBe('Reading notes on T by A, B and C.');
  });

  it('skips template prompts and takes the real paragraph', () => {
    const body = '<p>&lt;Brief bio in your words. 3–6 sentences max. Key life events.&gt;</p>' +
      '<p>Cal Newport is an associate professor of computer science at Georgetown University.</p>';
    expect(rgDescription(body)).toBe('Cal Newport is an associate professor of computer science at Georgetown University.');
  });

  it('strips a callout marker and keeps the callout body', () => {
    expect(rgDescription('<p>[!note]+ Summary\nThis note explains how persistent records shape recursion.</p>'))
      .toBe('This note explains how persistent records shape recursion.');
  });

  it('skips housekeeping, table rows, fragments and placeholders', () => {
    for (const p of [
      'Revision: rewritten 2026-11-16 after the adversarial review, archived elsewhere.',
      '| | Book | Author | Year | Summary | | | ---- | ------ | ---- |',
      'transforming raw logs into clean datasets with Glue or Databricks pipelines.',
      'I have {{X hours}} for deep work on {{PROJECT}} today, design a plan.',
      'Not yet written. This author has no public biography to draw from yet.',
      'Why it matters: how this touches RDD/PKM/agentic work; Where it plugs in: link atoms.',
    ]) {
      expect(rgDescription(`<p>${p}</p>`)).toBe('');
    }
  });

  it('turns wikilinks into labels and drops URLs', () => {
    expect(rgDescription('<p>Entropy counts microstates compatible with [[03-DATABANKS/Atoms/Constraint|macroscopic constraints]], see https://example.com/x.</p>'))
      .toBe('Entropy counts microstates compatible with macroscopic constraints, see.');
  });

  it('skips author-template questions in the list fallback', () => {
    expect(rgDescription('<ul><li>What problems did they tackle?</li><li>Who/what influenced them?</li>' +
      '<li>What’s the throughline across periods?</li><li>Typical forms (novel, essay, lecture)?</li></ul>')).toBe('');
  });

  it('drops a link label whose URL was stripped', () => {
    expect(rgDescription('<p>Heath, Brian. Consciousness in Practice. 1st ed. 2025. External link: https://example.com/book</p>'))
      .toBe('Heath, Brian. Consciousness in Practice. 1st ed. 2025.');
  });

  it('falls back to list items without doubled punctuation', () => {
    expect(rgDescription('<ul><li>Safety and control are non-negotiable.</li><li>Humans keep judgment.</li></ul>'))
      .toBe('Safety and control are non-negotiable; Humans keep judgment');
  });

  it('keeps punctuation that belongs to the text', () => {
    expect(rgDescription('<p>Fuchs, C. A., Mermin, N. D., and Schack, R. (2014). An introduction to QBism.</p>'))
      .toBe('Fuchs, C. A., Mermin, N. D., and Schack, R. (2014). An introduction to QBism.');
    expect(rgDescription('<p>We decided to migrate the whole service to .NET this year, and wait... it worked.</p>'))
      .toBe('We decided to migrate the whole service to .NET this year, and wait... it worked.');
  });

  it('drops a whole HTML comment, even one containing ">"', () => {
    expect(rgDescription('<p><!-- Private > aside, never published --> This paragraph is long enough to count as real prose.</p>'))
      .toBe('This paragraph is long enough to count as real prose.');
  });

  it('keeps prose that starts with a lowercase brand name', () => {
    expect(rgDescription('<p>iOS apps and their design systems are what this whole note is really about.</p>'))
      .toBe('iOS apps and their design systems are what this whole note is really about.');
    expect(rgDescription('<p>and the rest of a table row that got cut loose from its table.</p>')).toBe('');
  });

  it('does not cut back to an early space when truncating', () => {
    const out = rgDescription('<p>Short start ' + 'x'.repeat(200) + ' end.</p>');
    expect(out.length).toBeGreaterThan(100);
    expect(out.endsWith('…')).toBe(true);
  });

  it('cuts at a word only when that keeps over half the text, counting emoji as one', () => {
    expect(shorten('a'.repeat(80) + ' ' + 'b'.repeat(100))).toBe('a'.repeat(80) + ' ' + 'b'.repeat(78) + '…');
    expect(shorten('a'.repeat(81) + ' ' + 'b'.repeat(100))).toBe('a'.repeat(81) + '…');
    expect(Array.from(shorten('😀'.repeat(50) + ' ' + 'b'.repeat(150))).length).toBe(160);
  });

  it('never names a missing author', () => {
    expect(rgDescription('', { type: 'book', title: 'X', authors: [null] })).toBe('Reading notes on X.');
    expect(rgDescription('', { type: 'book', title: 'X', author: undefined, authors: ['', null] })).toBe('Reading notes on X.');
  });

  it('treats notes tagged only "book" as books', () => {
    expect(rgDescription('<p>Greg Egan (1994). Permutation City. Millennium.</p>', { tags: ['book'], title: 'Permutation City', author: '[[Greg-Egan|Greg Egan]]' }))
      .toBe('Reading notes on Permutation City by Greg Egan.');
  });

  it('treats <!--> and <!---> as complete empty comments', () => {
    expect(rgDescription('<p>Intro sentence <!--> with the key point that matters for this note.</p>'))
      .toBe('Intro sentence with the key point that matters for this note.');
    expect(rgDescription('<p>Intro sentence <!---> with the key point that matters for this note.</p>'))
      .toBe('Intro sentence with the key point that matters for this note.');
  });

  it('never takes a paragraph from inside a comment', () => {
    expect(rgDescription('<!-- <p>Hidden draft paragraph that should never be published here.</p> -->' +
      '<p>The real published paragraph that should be the description.</p>'))
      .toBe('The real published paragraph that should be the description.');
    expect(rgDescription('<p><!-- draft Real prose that is long enough to be the description.</p>')).toBe('');
  });

  it('falls back to the body when a book has no title, never to the publisher blurb', () => {
    const body = '<p>A real paragraph that is long enough to be a description here.</p>';
    expect(rgDescription(body, { tags: ['book'] })).toBe('A real paragraph that is long enough to be a description here.');
    expect(rgDescription(body, { type: 'book', description: 'A publisher blurb that is long enough to pass the length check.' }))
      .toBe('A real paragraph that is long enough to be a description here.');
  });

  it('matches book tags in any case', () => {
    expect(rgDescription('', { tags: ['#Book'], title: 'T', author: 'A' })).toBe('Reading notes on T by A.');
    expect(rgDescription('', { tags: ['books'], title: 'T' })).toBe('');
  });

  it('never uses an unfilled template title or author', () => {
    expect(rgDescription('', { type: 'book', title: '{{title}}', author: '{{author}}' })).toBe('');
    expect(rgDescription('', { type: 'book', title: 'X', author: '{{author}}' })).toBe('Reading notes on X.');
  });

  it('names only text authors', () => {
    expect(rgDescription('', { type: 'book', title: 'X', authors: [0, false, { name: 'Y' }] })).toBe('Reading notes on X.');
    expect(rgDescription('', { type: 'book', title: 'X', authors: [null], author: 'Jane Doe' })).toBe('Reading notes on X by Jane Doe.');
  });

  it('ignores a hub description that is not text', () => {
    expect(() => rgDescription('', { banner: { description: 12345 } })).not.toThrow();
  });

  it('returns nothing when nothing real is left', () => {
    expect(rgDescription('')).toBe('');
    expect(rgDescription('<table><tr><td>only a table</td></tr></table>')).toBe('');
    expect(rgDescription('<p>★★★★☆</p>')).toBe('');
  });

  it('leaves no raw tag behind from nested or broken markup', () => {
    const out = rgDescription('<p>A paragraph long enough to count <scr<iframe>ipt>here and <iframe src=x more text.</p>');
    expect(out).not.toMatch(/[<>]/);
    expect(out).toMatch(/^A paragraph long enough to count/);
  });

  it('does not rebuild a script tag from nested inline tags', () => {
    const out = rgDescription('<p>A paragraph long enough to count as a description <scr<em>ipt>alert(1)</scr<em>ipt> end.</p>');
    expect(out).not.toMatch(/[<>]/);
    expect(out).not.toMatch(/\bscript\b/i);
    expect(out).toMatch(/^A paragraph long enough to count as a description/);
  });

  it('ignores script and style text', () => {
    expect(rgDescription('<p><script>alert(1)</script>A paragraph that is long enough to be a description.</p>'))
      .toBe('A paragraph that is long enough to be a description.');
  });
});

describe('tidyDataview', () => {
  it('replaces a header-only table inside a callout', () => {
    const src = '> [!tip]+ Ready to publish\n>  |  | Article | Status |\n> |  | ------- | ------ |\n> \n{ .block-language-dataview}\n';
    expect(tidyDataview(src)).toBe('> [!tip]+ Ready to publish\n>  *Nothing here yet.*\n> \n{ .block-language-dataview}\n');
  });

  it('replaces a header-only table outside a callout', () => {
    expect(tidyDataview('| A | B |\n| --- | --- |\n\nnext')).toBe('*Nothing here yet.*\n\nnext');
  });

  it('keeps tables that have rows', () => {
    const src = '> | A | B |\n> | --- | --- |\n> | 1 | 2 |\n';
    expect(tidyDataview(src)).toBe(src);
  });

  it('replaces a header-only table at the very end of a file', () => {
    expect(tidyDataview('| A |\n| --- |')).toBe('*Nothing here yet.*\n');
  });

  it('drops the dataview attribute line before a divider so no empty heading forms', () => {
    expect(tidyDataview('> | A |\n> | --- |\n> | 1 |\n> \n{ .block-language-dataview}\n---\n'))
      .toBe('> | A |\n> | --- |\n> | 1 |\n> \n\n---\n');
    expect(tidyDataview('{ .block-language-dataview}\n ---\n')).toBe('\n ---\n');
  });

  it('leaves fenced code untouched', () => {
    const table = '```\n| A | B |\n| --- | --- |\n```\n';
    expect(tidyDataview(table)).toBe(table);
    const attr = '~~~md\n{ .block-language-dataview}\n---\n~~~\n';
    expect(tidyDataview(attr)).toBe(attr);
    const quoted = '> ```\n> | A |\n> | - |\n> ```\n';
    expect(tidyDataview(quoted)).toBe(quoted);
  });

  it('still fixes tables before and after a fence', () => {
    expect(tidyDataview('| A |\n| - |\n```\n| B |\n| - |\n```\n| C |\n| - |\n'))
      .toBe('*Nothing here yet.*\n```\n| B |\n| - |\n```\n*Nothing here yet.*\n');
  });

  it('keeps a blank line before a fence', () => {
    expect(tidyDataview('text\n\n```\ncode\n```\n')).toBe('text\n\n```\ncode\n```\n');
  });

  it('keeps a list-nested table inside its list item', () => {
    expect(tidyDataview('- item\n\n  | A |\n  | - |\n\nafter')).toBe('- item\n\n  *Nothing here yet.*\n\nafter');
  });

  it('leaves the attribute line alone when no divider follows', () => {
    expect(tidyDataview('{ .block-language-dataview}\n\n## Next\n')).toBe('{ .block-language-dataview}\n\n## Next\n');
  });
});
