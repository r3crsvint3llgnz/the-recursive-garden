import { describe, it, expect, vi } from 'vitest';
import { parse } from 'node-html-parser';
import { tocLabels, rgDescription, shorten, decode, tidyDataview, unresolvedLinksToText, userEleventySetup, rgPublished, rgFeatured, bookTablesToGrids, rgScene, sectionThumbs } from './userSetup.js';
import rgBanners from '../site/_data/rgBanners.json';

describe('bookTablesToGrids', () => {
  const cover = '<img src="https://covers.openlibrary.org/b/id/1-L.jpg" height="120">';
  const link = (slug, text) => `<a class="internal-link" href="/books/${slug}/">${text}</a>`;
  const table = (heads, ...rows) =>
    `<table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows
      .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const cards = (html, titles) => parse(bookTablesToGrids(html, titles)).querySelectorAll('.rg-books > li');

  it('turns each row into a card with the book\'s own title and a smaller cover', () => {
    const [card] = cards(
      table(['', 'Book', 'Author', 'Year'], [cover, link('a-b', 'A-B'), 'Ann Lee', '2017']),
      new Map([['/books/a-b/', 'A & B: "Two"']]));
    expect(card.querySelector('a').getAttribute('href')).toBe('/books/a-b/');
    expect(card.querySelector('img').getAttribute('src')).toBe('https://covers.openlibrary.org/b/id/1-M.jpg');
    expect(card.querySelector('.rg-book-title').innerHTML).toBe('A &amp; B: &quot;Two&quot;');
    expect(card.querySelector('.rg-book-by').text).toBe('Ann Lee');
    expect(card.querySelector('.rg-book-meta').text).toBe('2017');
  });

  it('falls back to the link text when the title is unknown', () => {
    expect(cards(table(['', 'Book'], [cover, link('x', 'X-Y')]))[0].querySelector('.rg-book-title').text).toBe('X-Y');
  });

  it('shows ratings as stars, whether typed as a number or as stars', () => {
    const rated = (v) => cards(table(['', 'Book', '★'], [cover, link('x', 'X'), v]))[0].querySelector('.rg-book-stars');
    expect(rated('4.5').text).toBe('★★★★½');
    expect(rated('4.5').getAttribute('aria-label')).toBe('4.5 out of 5');
    expect(rated('★★★☆☆').text).toBe('★★★');
    for (const none of ['', '-']) expect(cards(table(['', 'Book', '★'], [cover, link('x', 'X'), none]))[0].querySelectorAll('div')).toHaveLength(0);
  });

  it('shows a rating it cannot turn into stars as it was written', () => {
    for (const odd of ['4/5', '4.3', '0', '9']) {
      const [card] = cards(table(['', 'Book', '★'], [cover, link('x', 'X'), odd]));
      expect(card.querySelector('.rg-book-stars')).toBeNull();
      expect(card.querySelector('.rg-book-meta').text).toBe(`★ ${odd}`);
    }
  });

  it('keeps a cell that holds only an image, and a list in any column', () => {
    const [card] = cards(table(['', 'Book', 'Format', 'Status'], [cover, link('x', 'X'), '<img src="audio.png">', '<ul><li>read</li></ul>']));
    const [format, status] = card.querySelectorAll('.rg-book-meta');
    expect(format.querySelector('img')).not.toBeNull();
    expect(status.querySelector('li').text).toBe('read');
  });

  it('keeps the class the hover preview needs', () => {
    expect(cards(table(['', 'Book'], [cover, link('x', 'X')]))[0].querySelector('a.internal-link')).not.toBeNull();
  });

  it('labels other columns, keeps a summary, and skips blank cells', () => {
    const [full, blank] = cards(table(['', 'Book', 'Year', 'Finished', 'Summary'],
      [cover, link('x', 'X'), '2015', 'May 1, 2026', 'Good &amp; short.'], [cover, link('y', 'Y'), '', '', '-']));
    expect(full.querySelectorAll('.rg-book-meta').map((m) => m.text)).toEqual(['2015', 'finished May 1, 2026']);
    expect(full.querySelector('.rg-book-summary').innerHTML).toBe('Good &amp; short.');
    expect(blank.querySelectorAll('div')).toHaveLength(0);
  });

  it('lists several authors and keeps a link to a published one', () => {
    const [card] = cards(table(['', 'Book', 'Author'],
      [cover, link('x', 'X'), '<ul><li><a href="/ann/">Ann</a></li><li><span class="rg-unresolved">Bo</span></li></ul>']));
    expect(card.querySelector('.rg-book-by').innerHTML).toBe('<a href="/ann/">Ann</a>, Bo');
    const [inline] = cards(table(['', 'Book', 'Author'],
      [cover, link('x', 'X'), '<span class="rg-unresolved">Bo</span>, <a href="/ann/">Ann</a>']));
    expect(inline.querySelector('.rg-book-by').innerHTML).toBe('Bo, <a href="/ann/">Ann</a>');
  });

  it('leaves every other table exactly as it was', () => {
    const row = [cover, link('x', 'X')];
    const others = {
      plain: table(['A', 'B'], ['1', link('x', 'X')]),
      articles: table(['', 'Article'], [cover, '<a href="/articles/x/">X</a>']) + link('x', 'X'),
      mixed: table(['', 'Book'], row, ['no cover', link('y', 'Y')]),
      noLinks: table(['', 'Book'], [cover, '<span class="rg-unresolved">X</span>'], [cover, '<span class="rg-unresolved">Y</span>']),
      plainName: table(['', 'Book'], row, [cover, 'Y']),
      linkImage: table(['', 'Book'], [cover, `${link('x', 'X')}<img src="y.png">`]),
      otherSite: table(['', 'Book'], [cover, '<a href="https://shop.test/books/x/">X</a>']),
      halfHeader: table(['', 'Book'], row).replace('<th>Book</th>', '<td>Book</td>'),
      noRows: table(['', 'Book']) + link('x', 'X'),
      coverText: table(['', 'Book'], [`${cover} signed`, link('x', 'X')]),
      checkbox: table(['', 'Book'], ['<input type="checkbox">', link('x', 'X')]),
      icon: table(['', 'Book'], ['<svg></svg>', link('x', 'X')]),
      twoCovers: table(['', 'Book'], [cover + cover, link('x', 'X')]),
      twoLinks: table(['', 'Book'], [cover, link('x', 'X') + link('y', 'Y')]),
      extraText: table(['', 'Book'], [cover, `${link('x', 'X')} (reread)`]),
      noHeader: `<table><tr><td>${cover}</td><td>${link('x', 'X')}</td></tr><tr><td>${cover}</td><td>${link('y', 'Y')}</td></tr></table>`,
    };
    for (const [name, html] of Object.entries(others)) expect(bookTablesToGrids(html), name).toBe(html);
  });

  it('keeps the grid when a book has no published page or no cover', () => {
    const [ok, unpublished, coverless, dash, emptySrc] = cards(table(['', 'Book', 'Year'],
      [cover, link('x', 'X'), '2015'],
      [cover, '<span class="rg-unresolved">Hidden &amp; Co</span>', '2016'],
      ['', link('y', 'Y'), '2017'], ['-', link('z', 'Z'), ''], ['<img src="">', link('w', 'W'), '']));
    expect(ok.querySelector('.rg-book-nocover')).toBeNull();
    expect(unpublished.querySelector('a')).toBeNull();
    expect(unpublished.querySelector('.rg-book img')).not.toBeNull();
    expect(unpublished.querySelector('.rg-book-title').innerHTML).toBe('Hidden &amp; Co');
    expect(unpublished.querySelector('.rg-book-meta').text).toBe('2016');
    for (const card of [coverless, dash, emptySrc]) {
      expect(card.querySelector('img')).toBeNull();
      expect(card.querySelector('.rg-book-nocover')).not.toBeNull();
    }
    expect(coverless.querySelector('a.internal-link').getAttribute('href')).toBe('/books/y/');
  });

  it('makes a grid when no row has both a cover and a published page', () => {
    expect(cards(table(['', 'Book'], ['', link('x', 'X')]))).toHaveLength(1);
    expect(cards(table(['', 'Book'], ['-', link('x', 'X')], [cover, '<span class="rg-unresolved">Y</span>']))).toHaveLength(2);
  });

  it('says so when one odd row keeps a book table from becoming a grid', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    bookTablesToGrids(table(['', 'Book'], [cover, link('x', 'X')], ['no cover', link('odd', 'Odd Row')]));
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/rg-books.*Odd Row/));
    warn.mockClear();
    bookTablesToGrids(table(['A', 'B'], ['1', link('x', 'X')]));
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('escapes text once, whatever the note holds', () => {
    const [card] = cards(table(['', 'Book', 'a &lt;b&gt;'],
      ['<img src="https://x.test/a.jpg?a=1&amp;b=%22">', '<a href="/books/x/?a=&quot;b">Use &amp;lt;b&amp;gt; &gt; "tags"</a>', 'v']));
    expect(card.querySelector('.rg-book-title').innerHTML).toBe('Use &amp;lt;b&amp;gt; &gt; &quot;tags&quot;');
    expect(card.querySelector('.rg-book-meta').innerHTML).toBe('a &lt;b&gt; v');
    expect(card.querySelector('img').rawAttributes.src).toBe('https://x.test/a.jpg?a=1&amp;b=%22');
    expect(card.querySelector('a').rawAttributes.href).toBe('/books/x/?a=&quot;b');
  });

  it('finds the title behind a heading link, and converts every book table on the page', () => {
    const one = table(['', 'Book'], [cover, '<a href="/books/x/#notes">x</a>']);
    const out = parse(bookTablesToGrids(one + one, new Map([['/books/x/', 'Real']])));
    expect(out.querySelectorAll('.rg-book-title').map((t) => t.text)).toEqual(['Real', 'Real']);
    expect(out.querySelector('a').getAttribute('href')).toBe('/books/x/#notes');
  });

  it('reads the rating column only, up to five stars, and reads headers in any case', () => {
    const [card] = cards(table(['', 'Book', 'Volume', '★', 'AUTHOR'], [cover, link('x', 'X'), '3', '5', 'Ann']));
    expect(card.querySelector('.rg-book-meta').text).toBe('volume 3');
    expect(card.querySelector('.rg-book-stars').text).toBe('★★★★★');
    expect(card.querySelector('.rg-book-by').text).toBe('Ann');
    expect(cards(table(['', 'Book', '★'], [cover, link('x', 'X'), '★★½']))[0].querySelector('.rg-book-stars').text).toBe('★★½');
    expect(cards(table(['', 'Book'], [cover, link('x', 'X'), 'extra']))[0].querySelector('.rg-book-meta').text).toBe('extra');
  });
});

describe('section scenes', () => {
  const banners = { '/library/': { scene: 'library' }, '/plain/': {} };
  const table = (head, ...rows) =>
    `<table><tr><th>${head}</th><th>Area</th></tr>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table>`;
  const link = (url) => `<a class="internal-link" href="${url}">Area</a>`;
  const thumbs = (html) => parse(sectionThumbs(html, banners)).querySelectorAll('.rg-thumb');

  it('has a drawing for every section banner', () => {
    for (const [url, banner] of Object.entries(rgBanners)) {
      expect(rgScene(banner.scene), url).toMatch(/^<svg class="rg-scene"/);
    }
  });

  it('stops the build when a drawing is missing', () => {
    expect(() => rgScene('no-such-scene')).toThrow(/no-such-scene/);
  });

  it('fills an empty picture cell and replaces an old banner picture', () => {
    const found = thumbs(table('', ['', link('/library/')], ['<img src="old.png">', link('/library/')]));
    expect(found.length).toBe(2);
    expect(found[0].getAttribute('href')).toBe('/library/');
    expect(found[0].querySelector('svg')).not.toBeNull();
    expect(sectionThumbs(table('', ['<img src="old.png">', link('/library/')]), banners)).not.toContain('old.png');
  });

  it('keeps the picture of a page with no drawing', () => {
    const html = table('', ['<img src="me.jpg">', link('/about/')], ['<img src="p.png">', link('/plain/')]);
    expect(sectionThumbs(html, banners)).toBe(html);
  });

  describe('row order', () => {
    const listed = { '/about/': { scene: 'about' }, '/library/': { scene: 'library' }, '/novels/': { scene: 'fiction' } };
    const row = (url) => `<tr><td></td><td>${link(url)}</td><td>about ${url}</td></tr>`;
    const list = (...urls) => `<table><tr><th></th><th>Area</th><th>What</th></tr>${urls.map(row).join('')}</table>`;
    const rowsOf = (html) => parse(sectionThumbs(html, listed)).querySelectorAll('tr').slice(1).map((tr) => {
      const [picture, name, what] = tr.querySelectorAll('td');
      return [picture.querySelector('a')?.getAttribute('href'), name.querySelector('a').getAttribute('href'), what.text];
    });
    const whole = (url) => [url, url, `about ${url}`];

    it('follows the banner list, moving each row whole', () => {
      expect(rowsOf(list('/library/', '/novels/', '/about/'))).toEqual(['/about/', '/library/', '/novels/'].map(whole));
    });

    it('puts pages without a banner after the sections, in the order they came', () => {
      expect(rowsOf(list('/x/', '/library/', '/b/', '/about/')).map(([, url]) => url)).toEqual(['/about/', '/library/', '/x/', '/b/']);
    });

    it('leaves a table that mentions only one section in its own order', () => {
      expect(rowsOf(list('/x/', '/library/', '/b/')).map(([, url]) => url)).toEqual(['/x/', '/library/', '/b/']);
    });
  });

  it('keeps the thumbnail link out of the tab order and away from screen readers', () => {
    const [thumb] = thumbs(table('', ['', link('/library/')]));
    expect(thumb.getAttribute('tabindex')).toBe('-1');
    expect(thumb.getAttribute('aria-hidden')).toBe('true');
  });

  it('leaves a table alone when any first cell holds more than a picture', () => {
    const html = table('', ['', link('/library/')], ['<a href="/x/"><img src="a.png"></a>', link('/about/')]);
    expect(sectionThumbs(html, banners)).toBe(html);
  });

  it('leaves a table with no header row alone', () => {
    const html = `<table><tr><td></td><td>x</td></tr><tr><td></td><td>${link('/library/')}</td></tr></table>`;
    expect(sectionThumbs(html, banners)).toBe(html);
  });

  it('says what is wrong when a banner names no drawing', () => {
    expect(() => rgScene(undefined)).toThrow(/rgBanners\.json.*"scene"/);
  });

  it('leaves a table alone when its first column is labeled or holds text', () => {
    const labeled = table('Cover', ['<img src="a.png">', link('/library/')]);
    const text = table('', ['2026', link('/library/')]);
    expect(sectionThumbs(labeled, banners)).toBe(labeled);
    expect(sectionThumbs(text, banners)).toBe(text);
  });
});

describe('tidyDataview: hand-typed menu rows', () => {
  const row = '[[a/Home\\|🏠 Home]] · [[b/Reading Notes\\|📚 Reading Notes]] · [[About|ℹ️ About]]';
  const plain = '[[a/Home\\|Home]] · [[About\\|About]]';

  it('removes the link row, with or without emoji, and leaves a blank line', () => {
    for (const r of [row, plain, `  ${row}  `]) expect(tidyDataview(`# T\n${r}\n---\ntext`)).toBe('# T\n\n---\ntext');
    expect(tidyDataview(`${row}\ntext\n${row}`)).toBe('\ntext\n');
  });

  it('keeps a row shown in a code block', () => {
    const src = `\`\`\`\n${row}\n\`\`\``;
    expect(tidyDataview(src)).toBe(src);
  });

  it('keeps a sentence that only contains such a link, and other link rows', () => {
    const prose = 'Go to [[a/Home|🏠 Home]] · or stay.';
    const trailing = '[[a/Home|🏠 Home]] · then read on.';
    const other = '[[a/Ontic|Ontic]] · [[Epistemic]]';
    const unaliased = '[[Ontic]] · [[Epistemic]]';
    const leading = 'See [[a/Home|Home]] · [[About]]';
    const alone = '[[a/Home|Home]]';
    for (const text of [prose, trailing, other, unaliased, leading, alone]) expect(tidyDataview(text)).toBe(text);
  });
});

describe('rgPublished', () => {
  it('keeps only menu items whose page exists, in order, and reports a missing one once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const items = [{ url: '/library/' }, { url: '/about/' }, { url: '/rdd/' }];
    expect(rgPublished(items, [{ url: '/rdd/' }, { url: '/about/' }])).toEqual([{ url: '/about/' }, { url: '/rdd/' }]);
    rgPublished(items, [{ url: '/rdd/' }, { url: '/about/' }]);
    expect(warn.mock.calls).toEqual([[expect.stringContaining('/library/')]]);
    warn.mockRestore();
  });
});

describe('rgFeatured', () => {
  // filePathStem lacks a leading date, as Eleventy gives it.
  const note = (path, url, data = {}) => ({
    inputPath: `./src/site/notes/${path}.md`,
    filePathStem: `/notes/${path.replace(/\d{4}-\d\d-\d\d-/, '')}`,
    url,
    fileSlug: path.split('/').pop(),
    data,
  });
  const book = (name, data) => note(`03/Books/${name}`, `/b/${name}/`, { title: name, cover: 'https://x.test/c.jpg', ...data });
  const config = { shelf: ['/reading/'], fallback: ['03/Library', '03/Reading', 'RDD'] };
  const notes = [
    note('03/Reading', '/reading/', { title: 'Reading', summary: 'Books.' }),
    note('RDD', '/rdd/', { title: 'RDD hub' }),
    book('old', { status: 'read', date_finished: '2025/01/02' }),
    book('new', { status: ['read'], date_finished: new Date('2026-12-01') }),
    book('now', { status: 'reading' }),
    book('queued', { status: 'to-read' }),
    book('coverless', { status: 'read', date_finished: '2026-12-02', cover: '' }),
  ];

  it('finds books in a Books folder at the top of the vault, but not in a longer folder name', () => {
    const at = (path) => note(path, `/${path}/`, { title: path, cover: 'https://x.test/c.jpg', status: 'reading' });
    const { books } = rgFeatured([notes[0], at('Books/top'), at('Old-Books/other')], ['[[Reading]]'], config);
    expect(books.map((b) => b.title)).toEqual(['Books/top']);
  });

  it('falls back to the config, skipping unpublished notes', () => {
    const { items } = rgFeatured(notes, undefined, config, { '/rdd/': { title: 'Banner title' } });
    expect(items.map((i) => i.title)).toEqual(['Reading', 'Banner title']);
    expect(items[0]).toMatchObject({ blurb: 'Books.', shelf: true });
  });

  it("uses the home note's picks in order, with labels", () => {
    const { items, books } = rgFeatured(notes, ['[[RDD|The framework]]', '[[03/Reading]]'], config);
    expect(items.map((i) => [i.title, i.shelf])).toEqual([['The framework', false], ['Reading', false]]);
    expect(books).toEqual([]);
  });

  it('reads an unquoted YAML wikilink, which arrives as a nested list', () => {
    expect(rgFeatured(notes, [['RDD']], config).items.map((i) => i.title)).toEqual(['RDD hub']);
  });

  it('never swaps in a same-named note from another folder, and falls back when no pick is published', () => {
    expect(rgFeatured(notes, ['[[Private/RDD]]'], config).items.map((i) => i.title)).toEqual(['Reading', 'RDD hub']);
  });

  it('finds a note whose name starts with a date', () => {
    const dated = [...notes, note('09/2026-12-01-Essay', '/essay/', { title: 'Essay' })];
    for (const pick of ['[[2026-12-01-Essay]]', '![[09/2026-12-01-Essay#Part|Essay]]', ' [[ 2026-12-01-Essay ]] ']) {
      expect(rgFeatured(dated, ['', 7, pick], config).items.map((i) => i.title)).toEqual(['Essay']);
    }
  });

  it('prefers the full path, never matches part of a name, and reports a missing pick', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const twins = [note('A/Same', '/a/', { title: 'nested' }), note('Same', '/s/', { title: 'root' }), note('Untitled', '/u/')];
    expect(rgFeatured(twins, ['[[Same]]', '[[ame]]', '[[Untitled]]'], config).items).toEqual([
      { url: '/s/', title: 'root', blurb: '', shelf: false },
      { url: '/u/', title: 'Untitled', blurb: '', shelf: false },
    ]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[[ame]]'));
    warn.mockRestore();
  });

  it('gives the shelf to the lead card only, and reports a shelf page that is gone', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const second = rgFeatured(notes, null, { ...config, fallback: ['RDD', '03/Reading'] });
    expect([second.items.map((i) => i.shelf), second.books]).toEqual([[false, false], []]);
    expect(warn).not.toHaveBeenCalled();
    rgFeatured(notes, null, { ...config, shelf: ['/moved/'] });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('/moved/'));
    warn.mockRestore();
  });

  it('accepts a partial finish date, skips a bad one for a good one, and reports a bad one', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { books } = rgFeatured([
      note('03/Reading', '/reading/'),
      book('year', { status: 'read', date_finished: 2024 }),
      book('month', { status: 'read', date_finished: '2026-11' }),
      book('second', { status: 'read', date_finished: 'spring', reading_finished: '2025-05-06' }),
      book('both', { status: 'read', date_finished: '2026-10-01', reading_finished: '2020-01-01' }),
      book('vague', { status: 'read', date_finished: 'last year' }),
      book('undated', { status: 'read' }),
      book('dropped', { status: 'abandoned', date_finished: '2026-12-01' }),
    ], null, { ...config, fallback: ['03/Reading'] });
    expect(books.map((b) => [b.title, b.note]))
      .toEqual([['month', '2026-11'], ['both', '2026-10'], ['second', '2025-05'], ['year', '2024']]);
    expect(warn.mock.calls).toEqual([[expect.stringContaining('vague')]]);
    warn.mockRestore();
  });

  it('shows at most 14 real books, with smaller covers', () => {
    const many = Array.from({ length: 20 }, (_, i) => book(`b${i}`, { status: 'reading' }));
    const elsewhere = { ...book('x', { status: 'reading' }), inputPath: './src/site/notes/Essays/x.md' };
    const local = book('local', { status: 'reading', cover: 'img/c.jpg' });
    const shelf = (...books) => rgFeatured([note('03/Reading', '/reading/'), ...books], null, config).books;
    expect(shelf(elsewhere, local, ...many).map((b) => b.title)).toEqual(many.slice(0, 14).map((b) => b.data.title));
    const cover = (url) => shelf(book('b', { status: 'reading', title: 7, cover: url }))[0];
    expect(cover('http://covers.openlibrary.org/b/id/1-L.jpg').cover).toBe('https://covers.openlibrary.org/b/id/1-M.jpg');
    expect(cover('https://x.test/1-L.jpg').cover).toBe('https://x.test/1-L.jpg');
    expect(cover('https://books.google.com/c?id=1&edge=curl&zoom=1'))
      .toMatchObject({ title: '7', cover: 'https://books.google.com/c?id=1&zoom=1' });
  });

  it('leaves out books whose finish date is not year-first, and takes a list-valued cover', () => {
    const odd = [
      note('03/Reading', '/reading/'),
      book('us', { status: 'read', date_finished: '9/14/2014' }),
      book('bad', { status: 'read', date_finished: new Date('nope') }),
      book('list', { status: 'reading', cover: ['http://x.test/c.jpg'] }),
    ];
    expect(rgFeatured(odd, null, config).books.map((b) => [b.title, b.cover])).toEqual([['list', 'https://x.test/c.jpg']]);
  });

  it('fills the shelf with current reads, then the latest finished', () => {
    const { books } = rgFeatured(notes, null, config);
    expect(books.map((b) => [b.title, b.note])).toEqual([['now', 'reading'], ['new', '2026-12'], ['old', '2025-01']]);
  });
});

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
    const collections = {};
    return {
      filters,
      transforms,
      collections,
      addCollection: (name, fn) => { collections[name] = fn; },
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

  it('gives book grids the titles from the book notes, on HTML pages only', () => {
    const cfg = fakeConfig();
    userEleventySetup(cfg);
    cfg.collections.rgBookTitles({ getAll: () => [{ url: '/books/x/', data: { title: 'Real Title' } }, { url: false, data: {} }] });
    const table = '<table><tr><th></th><th>Book</th></tr><tr><td><img src="c.jpg"></td><td><a href="/books/x/">X-Slug</a></td></tr></table>';
    const run = (outputPath) => cfg.transforms['rg-book-grids'].call({ page: { outputPath } }, table);
    expect(run('dist/x/index.html')).toContain('>Real Title<');
    expect(run('dist/feed.xml')).toBe(table);
  });

  it('registers the filters the templates use, and forgets titles and warnings between builds', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const cfg = fakeConfig();
    userEleventySetup(cfg);
    expect(cfg.filters.rgPublished).toBe(rgPublished);
    expect(cfg.filters.rgFeatured).toBe(rgFeatured);
    const build = (...pages) => cfg.collections.rgBookTitles({ getAll: () => pages });
    const title = (slug) => {
      const html = `<table><tr><th></th><th>Book</th></tr><tr><td><img src="c.jpg"></td><td><a href="/books/${slug}/">Slug</a></td></tr></table>`;
      return parse(cfg.transforms['rg-book-grids'].call({ page: { outputPath: 'dist/x.html' } }, html)).querySelector('.rg-book-title').text;
    };
    expect(build({ url: '/books/w/', data: { title: 'Old' } }, { url: '/books/n/', data: { title: ['a list'] } })).toEqual([]);
    expect([title('w'), title('n')]).toEqual(['Old', 'Slug']);
    rgPublished([{ url: '/again/' }], []);
    build();
    expect(title('w')).toBe('Slug');
    rgPublished([{ url: '/again/' }], []);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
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

describe('tidyDataview: placeholder pictures', () => {
  it('drops a picture whose address is only the placeholder for "no cover"', () => {
    for (const img of ["<img src='\\-' height='80'/>", '<img src="-" height="80">', '<img height=80 src="">']) {
      expect(tidyDataview(`> | ${img} | [[Library]] |`)).toBe('> |  | [[Library]] |');
    }
  });

  it('keeps real pictures, and placeholder ones shown in a code block', () => {
    const real = "| <img src='https://x.org/a-b.png' height='80'/> | <img src='-.png'/> | - |";
    const code = "```\n<img src='-'/>\n```";
    for (const src of [real, code]) expect(tidyDataview(src)).toBe(src);
  });
});

describe('icon data', () => {
  it('has an icon for every menu entry and for the light/dark button', async () => {
    const { readFileSync } = await import('node:fs');
    const data = (name) => JSON.parse(readFileSync(new URL(`../site/_data/${name}.json`, import.meta.url), 'utf8'));
    const icons = data('rgIcons');
    expect(data('rgNav').filter((item) => !icons[item.icon])).toEqual([]);
    expect([icons.sun, icons.moon].every(Boolean)).toBe(true);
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
