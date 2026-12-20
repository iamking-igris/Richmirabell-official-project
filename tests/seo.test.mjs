import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pageSeo, siteOrigin } from "../src/lib/seo.mjs";
import { writeSeoOutput } from "../scripts/seo-output.mjs";

test("only the landing page is indexable and all private routes have useful titles", () => {
  assert.match(pageSeo("/").robots, /^index,/);
  for (const path of ["/login", "/create-account", "/forgot-password", "/signup",
    "/start", "/onboarding", "/dashboard", "/studio", "/studio/cbt/weekly/x",
    "/studio/topic/x", "/studio/practice/x", "/admin", "/admin/ai", "/admin/settings/ai",
    "/admin/topics/x", "/does-not-exist"]) {
    const page = pageSeo(path);
    assert.equal(page.robots, "noindex, nofollow");
    assert.equal(page.canonical, null);
    assert.match(page.title, /Richmirabel$/);
  }
  assert.equal(pageSeo("/studio/topic/x").title, "Lesson notes | Richmirabel");
  assert.equal(pageSeo("/unknown").title, "Page not found | Richmirabel");
});

test("domain input is normalized and invalid origins are rejected", () => {
  assert.equal(siteOrigin("https://example.com/"), "https://example.com");
  for (const invalid of ["https://example.com/a", "https://example.com/?a=1", "http://example.com", "javascript:alert(1)"]) {
    assert.throws(() => siteOrigin(invalid));
  }
});

test("one domain change updates static canonical, social card, schema, robots and sitemap", async () => {
  const dir = await mkdtemp(join(tmpdir(), "richmirabel-seo-"));
  try {
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
    await writeFile(join(dir, "index.html"), html);
    await writeSeoOutput(dir, "https://example.com");
    const index = await readFile(join(dir, "index.html"), "utf8");
    assert.match(index, /rel="canonical" href="https:\/\/example.com\/"/);
    assert.match(index, /https:\/\/example.com\/social-preview.png/);
    assert.match(index, /"@type":"WebSite"/);
    assert.doesNotMatch(index, /richmirabell\.vercel\.app/);
    assert.equal((index.match(/<title>/g) || []).length, 1);
    for (const name of ["login", "create-account", "forgot-password", "signup", "start", "onboarding", "dashboard", "app"]) {
      const shell = await readFile(join(dir, "__seo", name + ".html"), "utf8");
      assert.match(shell, /name="robots" content="noindex, nofollow"/);
      assert.doesNotMatch(shell, /rel="canonical"|application\/ld\+json/);
      assert.match(shell, /<div id="root"><\/div>/);
    }
    assert.match(await readFile(join(dir, "robots.txt"), "utf8"), /https:\/\/example.com\/sitemap.xml/);
    const sitemap = await readFile(join(dir, "sitemap.xml"), "utf8");
    assert.match(sitemap, /<loc>https:\/\/example.com\/<\/loc>/);
    assert.equal((sitemap.match(/<loc>/g) || []).length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
