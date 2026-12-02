#!/usr/bin/env node
/**
 * tests/dotads-changelog-watch-test.mjs
 * Offline tests for `dotads changelog watch`: page parsers, version comparison,
 * canary failures when a page layout changes, and the draft entry contract.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadChangelogs, validateChangelogEntry } from "../packages/registry/index.mjs";
import {
  SOURCES,
  buildDraft,
  isTikTokWhatsNewPage,
  knownVersions,
  parseGoogleReleases,
  parseMetaLatest,
  runWatch,
  writeIssueFiles,
} from "../packages/registry/watch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { entries } = loadChangelogs(path.join(ROOT, "knowledge"));

// Shapes copied from the live pages on 2026-12-02.
const googlePage = (...ids) =>
  ids.map((id) => `<h3 id="${id}" data-text="x" tabindex="-1">x</h3>`).join("\n") +
  '<svg><path d="M120.97,3.06v33.89h-5.07V3.06H120.97z"/></svg>';
const metaPage = (v) => `<script>{\\"props\\":{\\"latestApiVersion\\":\\"${v}\\"}}</script>`;
const tiktokPage = (seoTitle) =>
  `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { seoTitle } } })}</script>`;
const WHATS_NEW = "What's New | TikTok API for Business Documentation";

function fakeFetch(pages) {
  return async (url) => {
    if (!(url in pages)) throw new Error(`unexpected fetch ${url}`);
    const page = pages[url];
    if (page instanceof Error) throw page;
    return page;
  };
}

const CURRENT = {
  [SOURCES.google]: googlePage("v26-2-2026-11-11", "v26-1-2026-10-28", "v26-2026-10-14", "v25-2-2026-09-23"),
  [SOURCES.meta]: metaPage("v27.0"),
  [SOURCES.tiktok + "v1.3"]: tiktokPage(WHATS_NEW),
  [SOURCES.tiktok + "v1.4"]: tiktokPage(""),
  [SOURCES.tiktok + "v2.0"]: tiktokPage("About the Guide | TikTok API for Business"),
};

test("parsers read the live page shapes and ignore look-alike tokens", () => {
  assert.deepEqual(parseGoogleReleases(CURRENT[SOURCES.google]).map((r) => r.version), ["v26.2", "v26.1", "v26.0", "v25.2"]);
  assert.equal(parseGoogleReleases(CURRENT[SOURCES.google])[0].date, "2026-11-11");
  assert.equal(parseMetaLatest(metaPage("v27.0")), "v27.0");
  assert.equal(parseMetaLatest('"latestApiVersion":"v28.0"'), "v28.0");
  assert.equal(isTikTokWhatsNewPage(tiktokPage(WHATS_NEW)), true);
  assert.equal(isTikTokWhatsNewPage(tiktokPage("")), false);
  assert.equal(isTikTokWhatsNewPage(tiktokPage("About the Guide | TikTok API for Business")), false);
  assert.equal(isTikTokWhatsNewPage("<html>no data</html>"), false);
});

test("the registry seed records the versions the live pages currently show", () => {
  assert.deepEqual(knownVersions(entries), { google: "v26.2", meta: "v27.0", tiktok: "v1.3" });
});

test("no new version when the official pages match the registry", async () => {
  const results = await runWatch({ entries, fetchText: fakeFetch(CURRENT), today: "2026-12-02" });
  assert.deepEqual(results.map((r) => [r.platform, r.found.length, r.error ?? null]), [
    ["google", 0, null],
    ["meta", 0, null],
    ["tiktok", 0, null],
  ]);
});

test("new versions on each platform produce dated drafts the registry rejects until filled", async () => {
  const pages = {
    ...CURRENT,
    [SOURCES.google]: googlePage("v27-2026-12-09", "v26-2-2026-11-11", "v26-1-2026-10-28"),
    [SOURCES.meta]: metaPage("v28.0"),
    [SOURCES.tiktok + "v1.4"]: tiktokPage(WHATS_NEW),
  };
  const results = await runWatch({ entries, fetchText: fakeFetch(pages), today: "2026-12-14" });
  const byPlatform = Object.fromEntries(results.map((r) => [r.platform, r]));
  assert.deepEqual(byPlatform.google.found.map((f) => f.version), ["v27.0"]);
  assert.deepEqual(byPlatform.meta.found.map((f) => f.version), ["v28.0"]);
  assert.deepEqual(byPlatform.tiktok.found.map((f) => f.version), ["v1.4"]);

  const google = byPlatform.google.found[0].draft;
  assert.equal(google.file, "knowledge/algorithms/google/2026-12-09-api-v27-0.json");
  assert.equal(google.entry.id, "google-2026-12-09-api-v27-0");
  assert.equal(google.entry.effective_date, "2026-12-09");
  assert.equal(google.title, "changelog-watch: google v27.0");
  // An unfilled draft must never pass `dotads changelog check` by accident.
  for (const r of results) {
    for (const f of r.found) {
      const errs = validateChangelogEntry(f.draft.entry, f.draft.file);
      assert.ok(errs.some((e) => e.includes("summary")), `${f.draft.file} passed validation unfilled`);
      assert.ok(f.draft.body.includes(f.url));
    }
  }
  const meta = byPlatform.meta.found[0].draft;
  assert.equal(meta.entry.effective_date, "");
  assert.equal(meta.file, "knowledge/algorithms/meta/YYYY-MM-DD-api-v28-0.json");
  // A filled draft is a valid registry entry.
  const filled = { ...google.entry, summary: "Google Ads API v27 released with breaking field removals." };
  assert.deepEqual(validateChangelogEntry(filled, google.file), []);
});

test("a changed page layout or a failed fetch is an error, never a silent pass", async () => {
  const cases = {
    google: { [SOURCES.google]: googlePage("v25-2-2026-09-23") },
    meta: { [SOURCES.meta]: "<html>redesigned</html>" },
    tiktok: { [SOURCES.tiktok + "v1.3"]: tiktokPage("") },
  };
  for (const [platform, override] of Object.entries(cases)) {
    const results = await runWatch({ entries, fetchText: fakeFetch({ ...CURRENT, ...override }), today: "2026-12-02" });
    const broken = results.find((r) => r.platform === platform);
    assert.ok(broken.error, `${platform} layout change was not reported`);
    // The other sources still report.
    assert.ok(results.filter((r) => r.platform !== platform).every((r) => !r.error));
  }
  const down = await runWatch({
    entries,
    fetchText: fakeFetch({ ...CURRENT, [SOURCES.meta]: new Error("HTTP 503") }),
    today: "2026-12-02",
  });
  assert.match(down.find((r) => r.platform === "meta").error, /HTTP 503/);
  const empty = await runWatch({ entries: [], fetchText: fakeFetch(CURRENT), today: "2026-12-02" });
  assert.ok(empty.every((r) => /records no/.test(r.error)));
});

test("issue files carry the title on line 1 and the body after a blank line", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dotads-watch-"));
  try {
    const pages = { ...CURRENT, [SOURCES.meta]: metaPage("v28.0") };
    const results = await runWatch({ entries, fetchText: fakeFetch(pages), today: "2026-12-14" });
    const files = writeIssueFiles(results, dir);
    assert.deepEqual(files.map((f) => path.basename(f)), ["meta-v28-0.md"]);
    const [title, blank, ...body] = fs.readFileSync(files[0], "utf8").split("\n");
    assert.equal(title, "changelog-watch: meta v28.0");
    assert.equal(blank, "");
    assert.match(body.join("\n"), /```json/);
    assert.deepEqual(buildDraft("meta", { version: "v28.0", date: null, url: SOURCES.meta }, "v27.0", "2026-12-14").title, title);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
