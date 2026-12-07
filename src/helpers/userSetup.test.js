import { describe, it, expect } from 'vitest';
import { unresolvedLinksToText, userEleventySetup } from './userSetup.js';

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
