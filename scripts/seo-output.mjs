import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pageSeo, seoTags, siteOrigin } from "../src/lib/seo.mjs";

const escape = value => String(value).replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const START = "<!-- SEO:START -->";
const END = "<!-- SEO:END -->";

export function renderSeo(template, page) {
  const start = template.indexOf(START);
  const end = template.indexOf(END);
  if (start < 0 || end < start) throw new Error("Missing SEO markers in built HTML.");
  const html = [
    `<title>${escape(page.title)}</title>`,
    ...seoTags(page).map(([tag, attrs]) => `<${tag} data-richmirabel-seo ${Object.entries(attrs)
      .map(([key, value]) => `${key}="${escape(value)}"`).join(" ")} />`),
    ...(page.schema ? [`<script type="application/ld+json" data-richmirabel-seo>${JSON.stringify(page.schema).replaceAll("<", "\\u003c")}</script>`] : []),
  ].join("\n    ");
  return template.slice(0, start) + START + "\n    " + html + "\n    " + template.slice(end);
}

export async function writeSeoOutput(dist, configuredOrigin) {
  const origin = siteOrigin(configuredOrigin);
  const template = await readFile(join(dist, "index.html"), "utf8");
  // Known public auth routes receive correct titles and noindex before JS.
  // Every other non-file SPA route gets a noindex shell; the router then
  // supplies the precise page title without exposing account information.
  const shell = join(dist, "__seo");
  await mkdir(shell, { recursive: true });
  const paths = ["/login", "/create-account", "/forgot-password", "/signup", "/start", "/onboarding", "/dashboard"];
  const fallback = { ...pageSeo("/__unknown", origin), title: "Richmirabel | Study workspace" };
  await Promise.all([
    writeFile(join(dist, "index.html"), renderSeo(template, pageSeo("/", origin))),
    ...paths.map(path => writeFile(join(shell, path.slice(1) + ".html"), renderSeo(template, pageSeo(path, origin)))),
    writeFile(join(shell, "app.html"), renderSeo(template, fallback)),
    // Allow crawling so robots can observe noindex on the protected shells.
    writeFile(join(dist, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`),
    writeFile(join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${escape(origin)}/</loc></url>\n</urlset>\n`),
  ]);
}
