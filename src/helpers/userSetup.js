// Plugin "filesToAdd": Digital Garden template updates never overwrite this file.
const { parse } = require("node-html-parser");

// When a DataviewJS query fails at publish time, the Digital Garden plugin writes the error into the
// note as a raw <pre class="dataview dataview-error"> block. Inside a callout the blockquote closes
// partway through that block, the tags end up unbalanced, and the site's HTML transforms
// (node-html-parser) drop the page's <main> element, so the whole note renders outside the layout.
// Strip those blocks from the source before rendering; the fix for the query itself is in the vault.
const DATAVIEW_ERROR = /<pre class="dataview dataview-error">[\s\S]*?<\/pre>/g;

function userMarkdownSetup(md) {
  // The md parameter stands for the markdown-it instance used throughout the site generator.
  md.core.ruler.before("block", "rg-strip-dataview-errors", (state) => {
    state.src = state.src.replace(DATAVIEW_ERROR, "");
  });
}

// A wikilink to a note that doesn't exist, or isn't published, comes out of the stock template as
// <a class="internal-link is-unresolved" href="/404"> and looks like any working link, so readers
// click into a dead end (issue #119). Render it as plain text instead. Once the target note is
// published, the next build links it normally. The fix lives here, not in .eleventy.js, because
// template updates overwrite .eleventy.js.
function unresolvedLinksToText(html) {
  if (!html || !html.includes("is-unresolved")) return html;
  const root = parse(html);
  const links = root.querySelectorAll("a.is-unresolved");
  if (links.length === 0) return html;
  for (const link of links) {
    link.replaceWith(`<span class="rg-unresolved">${link.innerHTML}</span>`);
  }
  return root.toString();
}

function userEleventySetup(eleventyConfig) {
  // The eleventyConfig parameter stands for the the config instantiated in /.eleventy.js.
  // Feel free to add any plugin you want here instead of /.eleventy.js
  eleventyConfig.addTransform("rg-unresolved-links", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html")) return content;
    return unresolvedLinksToText(content);
  });

  // feed.xml is not .html, and Nunjucks escapes the note HTML inside it, so the transform above never
  // sees its links. The stock "link" filter is what writes the unresolved anchors, so wrap it: on
  // non-HTML output (the feed) convert them right after the filter runs. HTML pages are left to the
  // transform, so their output is unchanged. This runs after .eleventy.js registers the stock filter.
  const stockLink = eleventyConfig.getFilter("link");
  if (stockLink) {
    eleventyConfig.addFilter("link", function (str) {
      const out = stockLink.call(this, str);
      if ((this?.page?.outputPath || "").endsWith(".html")) return out;
      return unresolvedLinksToText(out);
    });
  }
}

module.exports = { userMarkdownSetup, userEleventySetup, unresolvedLinksToText };
