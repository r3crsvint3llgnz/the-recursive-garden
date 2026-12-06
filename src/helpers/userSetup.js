// Plugin "filesToAdd": Digital Garden template updates never overwrite this file.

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
function userEleventySetup() {
  // The eleventyConfig parameter stands for the the config instantiated in /.eleventy.js.
  // Feel free to add any plugin you want here instead of /.eleventy.js
}

module.exports = { userMarkdownSetup, userEleventySetup };
