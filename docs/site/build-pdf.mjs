// Builds the phone-size PDF edition of the documentation: every article and the
// wiki from the guides that build-documentation.mjs wrote, in one file with a
// tappable table of contents, working links between articles and a PDF outline.
//
//   node docs/site/build-pdf.mjs [guides folder] [output.pdf]
//
// It needs Playwright's Chromium. PLAYWRIGHT_MODULE names the module to import
// it from when "playwright" is not installed beside this script.
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const guides = path.resolve(process.argv[2] || path.join(here, "guides"));
const output = path.resolve(process.argv[3] || path.join(here, "..", "..", "dist", "home-assistant-material-docs.pdf"));
const moduleName = process.env.PLAYWRIGHT_MODULE || "playwright";
const { chromium } = await import(moduleName.startsWith("/") ? pathToFileURL(moduleName).href : moduleName);

// Phone-size pages: 9 by 16 at the width of a large phone held upright.
const PAGE = { width: "100mm", height: "178mm" };

async function htmlFiles(dir, base = dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await htmlFiles(full, base)));
    else if (entry.name.endsWith(".html")) out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out;
}

const pageId = (relative) => "p-" + relative.replace(/\.html$/, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// Every page the documentation build wrote is an article, the folder overviews
// (index.html) included.
const pages = (await htmlFiles(guides)).sort((a, b) => {
  const group = (p) => (p.startsWith("features/") ? 0 : p.startsWith("wiki/") ? 1 : 2);
  return group(a) - group(b) || a.localeCompare(b);
});
const ids = new Set(pages.map(pageId));

const sections = [];
const toc = [];
for (const relative of pages) {
  const html = await readFile(path.join(guides, relative), "utf8");
  const article = /<article id="article">([\s\S]*?)<\/article>/.exec(html)?.[1] ?? "";
  const title = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(article)?.[1]?.replace(/<[^>]+>/g, "") ?? relative;
  const id = pageId(relative);
  const dir = path.posix.dirname(relative);
  let body = article
    // Heading ids are unique only within one article.
    .replace(/\sid="([^"]+)"/g, (_, h) => ` id="${id}--${h}"`)
    .replace(/<p class="guide-source">[\s\S]*?<\/p>/g, "")
    .replace(/(src)="(?!https?:|data:)([^"]+)"/g, (_, attr, src) => `${attr}="${pathToFileURL(path.join(guides, dir, src)).href}"`)
    .replace(/href="([^"]+)"/g, (whole, href) => {
      if (/^(https?:|mailto:)/.test(href)) return whole;
      if (href.startsWith("#")) return `href="#${id}--${href.slice(1)}"`;
      const [file, hash] = href.split("#");
      if (!file.endsWith(".html")) return whole;
      const target = pageId(path.posix.normalize(path.posix.join(dir, file)));
      if (!ids.has(target)) return whole;
      return `href="#${hash ? `${target}--${hash}` : target}"`;
    });
  sections.push(`<section class="doc" id="${id}">${body}</section>`);
  toc.push({ id, title, group: relative.startsWith("features/") ? relative.split("/")[1] : relative.startsWith("wiki/") ? "wiki" : "project" });
}

const groups = [...new Set(toc.map((t) => t.group))];
const contents = groups.map((g) => `<h2>${escape(g.replace(/-/g, " "))}</h2><ol>` +
  toc.filter((t) => t.group === g).map((t) => `<li><a href="#${t.id}">${t.title}</a></li>`).join("") + "</ol>").join("");
const css = await readFile(path.join(here, "guides.css"), "utf8").catch(() => "");
const doc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Home Assistant Material documentation</title>
<style>${css}
@page { size: ${PAGE.width} ${PAGE.height}; margin: 9mm 7mm 11mm; }
body { font: 10pt/1.45 system-ui, sans-serif; color: #181c20; margin: 0; }
h1 { font-size: 16pt; line-height: 1.2; } h2 { font-size: 12.5pt; } h3 { font-size: 11pt; }
pre, code { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 8.5pt; }
table { border-collapse: collapse; width: 100%; font-size: 8.5pt; display: block; overflow-wrap: anywhere; }
td, th { border: 1px solid #c2c7cf; padding: 2px 4px; vertical-align: top; }
img { max-width: 100%; height: auto; }
a { color: #00639b; overflow-wrap: anywhere; }
.doc { break-before: page; }
.cover h1 { font-size: 20pt; margin-top: 30mm; }
.contents ol { padding-left: 5mm; } .contents li { margin: 2px 0; } .contents h2 { text-transform: capitalize; }
</style></head><body>
<section class="cover"><h1>Home Assistant Material documentation</h1>
<p>Every article and the wiki, for reading on a phone. Built ${new Date().toISOString().slice(0, 10)} from the same source as the project site. ${pages.length} articles.</p></section>
<nav class="contents doc" id="contents"><h1>Contents</h1>${contents}</nav>
${sections.join("\n")}
</body></html>`;

await mkdir(path.dirname(output), { recursive: true });
const htmlPath = output.replace(/\.pdf$/, ".html");
await writeFile(htmlPath, doc);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
await page.pdf({ path: output, width: PAGE.width, height: PAGE.height, printBackground: true, outline: true, tagged: true, preferCSSPageSize: true });
await browser.close();
console.log(`Wrote ${output}: ${pages.length} articles.`);
