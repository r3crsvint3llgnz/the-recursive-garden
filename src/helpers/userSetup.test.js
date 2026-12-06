import { describe, it, expect } from 'vitest';
import { unresolvedLinksToText } from './userSetup.js';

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
