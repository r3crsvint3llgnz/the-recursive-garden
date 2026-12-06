// Plugin "filesToAdd": Digital Garden template updates never overwrite this file.

// When a DataviewJS query fails at publish time, the Digital Garden plugin writes the error into the
// note as a raw <pre class="dataview dataview-error"> block. Inside a callout the blockquote closes
// partway through that block, the tags end up unbalanced, and the site's HTML transforms
// (node-html-parser) drop the page's <main> element, so the whole note renders outside the layout.
// Strip those blocks from the source before rendering; the fix for the query itself is in the vault.
const DATAVIEW_ERROR = /<pre class="dataview dataview-error">[\s\S]*?<\/pre>/g;

// The table of contents is built from each heading's source text, so a heading with a wikilink
// shows "[[OT Layer|OT Layer]]" in the TOC (the heading itself renders the link fine).
const TOC_NAV = /<nav class="toc">[\s\S]*?<\/nav>/g;
const WIKILINK = /\[\[([^\]|\\]*)(?:\\?\|([^\]]*))?\]\]/g;

function tocLabels(html) {
  return html.replace(TOC_NAV, (nav) =>
    nav.replace(WIKILINK, linkLabel)
  );
}

// Fallback <meta name="description"> for notes without dg-metatags (all but the home page had none).
// Use the note's own `description` if it is real text, else its first paragraph of prose.
const decode = (s) =>
  s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
   .replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
// The head sees the note body before the layout's `link` filter runs, so wikilinks are still raw.
const linkLabel = (m, target, label) => (label || target.split("/").pop()).trim();
const textOf = (html) =>
  decode(String(html).replace(/<\/?(?:em|strong|b|i|a|span|code|mark|sup|sub)\b[^>]*>/g, "").replace(/<[^>]+>/g, " "))
    .replace(WIKILINK, linkLabel).replace(/\s+/g, " ").trim();

function shorten(text, max = 160) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 30)).replace(/[\s,;:.–—-]+$/, "") + "…";
}

function rgDescription(content, description) {
  if (typeof description === "string" && description.trim() && !description.includes("{{")) {
    return shorten(textOf(description));
  }
  // The head also sees callouts before they render: "<p>[!note]+ Title\nBody…</p>". Drop the marker
  // line and keep the body. Prefer a paragraph; a note that is all bullets falls back to its list.
  const body = String(content || "").replace(/\[![\w-]+\][+-]?[^\n<]*/g, "");
  const ok = (text) => text.length >= 40 && !/Home\s*·/.test(text) && !/^Progress:/.test(text);
  for (const m of body.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/g)) {
    const text = textOf(m[1]);
    if (ok(text)) return shorten(text);                       // skips ratings, nav rows, reading bars
  }
  const items = [...body.matchAll(/<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/g)].map((m) => textOf(m[1])).filter(Boolean);
  const list = items.join("; ");
  return ok(list) ? shorten(list) : "";
}

function userMarkdownSetup(md) {
  // The md parameter stands for the markdown-it instance used throughout the site generator.
  md.core.ruler.before("block", "rg-strip-dataview-errors", (state) => {
    state.src = state.src.replace(DATAVIEW_ERROR, "");
  });
}

function userEleventySetup(eleventyConfig) {
  // The eleventyConfig parameter stands for the the config instantiated in /.eleventy.js.
  eleventyConfig.addFilter("rgDescription", rgDescription);
  eleventyConfig.addTransform("rg-toc-labels", function (str) {
    const out = this.page && this.page.outputPath;
    return out && out.endsWith(".html") && str.includes('<nav class="toc">') ? tocLabels(str) : str;
  });
}

module.exports = { userMarkdownSetup, userEleventySetup, tocLabels, rgDescription };
