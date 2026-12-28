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
  META_ENGINEERING_FEED,
  knownMetaEngineering,
  knownMetaOutOfCycle,
  loadReviewed,
  parseMetaEngineeringFeed,
  knownVersions,
  metaOutOfCyclePage,
  parseMetaOutOfCycleDates,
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
// Shape of engineering.fb.com/feed/ on 2026-12-17 (WordPress RSS).
const feedItem = (url, title) => `<item>\n\t\t<title>${title}</title>\n\t\t<link>${url}</link>\n\t\t<pubDate>Mon, 07 Dec 2026 17:00:57 +0000</pubDate>\n\t</item>`;
const feed = (...items) => `<?xml version="1.0"?><rss><channel><title>Engineering at Meta</title>${items.map((i) => feedItem(...i)).join("")}</channel></rss>`;
const ENG = "https://engineering.fb.com/2026/";
// Shape of occ-2026.md on 2026-12-17: one "### Month D, YYYY" heading per change date.
const occPage = (...dates) => `<pre># 2026 Out-Of-Cycle Changes\n\n${dates.map((d) => `### ${d}\n\n### Some change\n\n*Applies to all versions.*\n`).join("\n")}</pre>`;

function fakeFetch(pages) {
  return async (url) => {
    if (!(url in pages)) throw new Error(`unexpected fetch ${url}`);
    const page = pages[url];
    if (page instanceof Error) throw page;
    return page;
  };
}

const CURRENT = {
  [SOURCES.google]: googlePage("v26-3-2026-12-09", "v26-2-2026-11-11", "v26-1-2026-10-28", "v26-2026-10-14", "v25-2-2026-09-23"),
  [metaOutOfCyclePage(2026)]: occPage("November 5, 2026", "October 22, 2026", "October 19, 2026", "July 20, 2026"),
  [META_ENGINEERING_FEED]: feed(
    [ENG + "12/14/data-infrastructure/from-batch-to-streaming/", "From Batch to Streaming"],
    [ENG + "12/04/ml-applications/meta-long-memory-search/", "Meta Long Memory Search Modeling: Ads Recommendation"],
  ),
  [SOURCES.meta]: metaPage("v27.0"),
  [SOURCES.tiktok + "v1.3"]: tiktokPage(WHATS_NEW),
  [SOURCES.tiktok + "v1.4"]: tiktokPage(""),
  [SOURCES.tiktok + "v2.0"]: tiktokPage("About the Guide | TikTok API for Business"),
};

test("parsers read the live page shapes and ignore look-alike tokens", () => {
  assert.deepEqual(parseGoogleReleases(CURRENT[SOURCES.google]).map((r) => r.version), ["v26.3", "v26.2", "v26.1", "v26.0", "v25.2"]);
  assert.equal(parseGoogleReleases(CURRENT[SOURCES.google])[0].date, "2026-12-09");
  assert.deepEqual(parseMetaOutOfCycleDates(CURRENT[metaOutOfCyclePage(2026)]), ["2026-07-20", "2026-10-19", "2026-10-22", "2026-11-05"]);
  // Prose dates, links and soft-404 pages are not change headings.
  assert.deepEqual(parseMetaOutOfCycleDates("Effective June 22, 2026, we... [May 4, 2026](x/occ-2026#may-4)\n<html>Not found</html>"), []);
  assert.equal(parseMetaLatest(metaPage("v27.0")), "v27.0");
  assert.equal(parseMetaLatest('"latestApiVersion":"v28.0"'), "v28.0");
  assert.equal(isTikTokWhatsNewPage(tiktokPage(WHATS_NEW)), true);
  assert.equal(isTikTokWhatsNewPage(tiktokPage("")), false);
  assert.equal(isTikTokWhatsNewPage(tiktokPage("About the Guide | TikTok API for Business")), false);
  assert.equal(isTikTokWhatsNewPage("<html>no data</html>"), false);
});

test("the registry seed records the versions the live pages currently show", () => {
  assert.deepEqual(knownVersions(entries), { google: "v26.3", meta: "v27.0", tiktok: "v1.3" });
  assert.equal(knownMetaOutOfCycle(entries), "2026-11-05");
  assert.equal(knownMetaEngineering(entries), "2026-12-04");
});

test("no new version when the official pages match the registry", async () => {
  const results = await runWatch({ entries, fetchText: fakeFetch(CURRENT), today: "2026-12-17" });
  assert.deepEqual(results.map((r) => [r.platform, r.source ?? null, r.found.length, r.error ?? null]), [
    ["google", null, 0, null],
    ["meta", null, 0, null],
    ["tiktok", null, 0, null],
    ["meta", "out_of_cycle", 0, null],
    ["meta", "engineering", 0, null],
  ]);
});

test("new versions on each platform produce dated drafts the registry rejects until filled", async () => {
  const pages = {
    ...CURRENT,
    [SOURCES.google]: googlePage("v27-2027-01-20", "v26-3-2026-12-09", "v26-2-2026-11-11"),
    [SOURCES.meta]: metaPage("v28.0"),
    [SOURCES.tiktok + "v1.4"]: tiktokPage(WHATS_NEW),
  };
  const results = await runWatch({ entries, fetchText: fakeFetch(pages), today: "2026-12-14" });
  const byPlatform = Object.fromEntries(results.filter((r) => !r.source).map((r) => [r.platform, r]));
  assert.deepEqual(byPlatform.google.found.map((f) => f.version), ["v27.0"]);
  assert.deepEqual(byPlatform.meta.found.map((f) => f.version), ["v28.0"]);
  assert.deepEqual(byPlatform.tiktok.found.map((f) => f.version), ["v1.4"]);

  const google = byPlatform.google.found[0].draft;
  assert.equal(google.file, "knowledge/algorithms/google/2027-01-20-api-v27-0.json");
  assert.equal(google.entry.id, "google-2027-01-20-api-v27-0");
  assert.equal(google.entry.effective_date, "2027-01-20");
  assert.equal(google.title, "changelog-watch: google v27.0");
  // An unfilled draft must never pass `dotads changelog check` by accident.
  for (const r of results) {
    for (const f of r.found) {
      const errs = validateChangelogEntry(f.draft.entry, f.draft.file, "2027-01-20");
      assert.ok(errs.some((e) => e.includes("summary")), `${f.draft.file} passed validation unfilled`);
      assert.ok(f.draft.body.includes(f.url));
    }
  }
  const meta = byPlatform.meta.found[0].draft;
  assert.equal(meta.entry.effective_date, "");
  assert.equal(meta.file, "knowledge/algorithms/meta/YYYY-MM-DD-api-v28-0.json");
  // A filled draft is a valid registry entry.
  const filled = { ...google.entry, summary: "Google Ads API v27 released with breaking field removals." };
  assert.deepEqual(validateChangelogEntry({ ...filled, last_verified: "2027-01-20" }, google.file, "2027-01-20"), []);
  assert.match(validateChangelogEntry({ ...filled, last_verified: "2027-01-21" }, google.file, "2027-01-20").join(), /invalid last_verified/);
  for (const today of [null, "2027-1-20", new Date(), [filled]]) {
    assert.throws(() => validateChangelogEntry(filled, google.file, today), RangeError);
  }
});

test("a changed page layout or a failed fetch is an error, never a silent pass", async () => {
  const cases = {
    google: { [SOURCES.google]: googlePage("v26-2-2026-11-11") },
    meta: { [SOURCES.meta]: "<html>redesigned</html>" },
    tiktok: { [SOURCES.tiktok + "v1.3"]: tiktokPage("") },
  };
  for (const [platform, override] of Object.entries(cases)) {
    const results = await runWatch({ entries, fetchText: fakeFetch({ ...CURRENT, ...override }), today: "2026-12-02" });
    const broken = results.find((r) => r.platform === platform && !r.source);
    assert.ok(broken.error, `${platform} layout change was not reported`);
    // The other sources still report.
    assert.ok(results.filter((r) => r !== broken).every((r) => !r.error));
  }
  const down = await runWatch({
    entries,
    fetchText: fakeFetch({ ...CURRENT, [SOURCES.meta]: new Error("HTTP 503") }),
    today: "2026-12-02",
  });
  assert.match(down.find((r) => r.platform === "meta").error, /HTTP 503/);
  const empty = await runWatch({ entries: [], fetchText: fakeFetch(CURRENT), today: "2026-12-02" });
  assert.ok(empty.every((r) => /records no|cites no/.test(r.error)));
  const feedDown = await runWatch({ entries, fetchText: fakeFetch({ ...CURRENT, [META_ENGINEERING_FEED]: new Error("HTTP 503") }), today: "2026-12-17" });
  assert.match(feedDown.find((r) => r.source === "engineering").error, /HTTP 503/);
  const noFeed = await runWatch({ entries, fetchText: fakeFetch({ ...CURRENT, [META_ENGINEERING_FEED]: "<html>moved</html>" }), today: "2026-12-17" });
  assert.match(noFeed.find((r) => r.source === "engineering").error, /no readable posts/);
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

test("meta out-of-cycle dates after the registry produce drafts; a missing canary is an error", async () => {
  const pages = {
    ...CURRENT,
    [metaOutOfCyclePage(2026)]: occPage("December 15, 2026", "November 5, 2026", "October 22, 2026"),
    [metaOutOfCyclePage(2027)]: occPage("January 12, 2027"),
  };
  const results = await runWatch({ entries, fetchText: fakeFetch(pages), today: "2027-01-20" });
  const occ = results.find((r) => r.source === "out_of_cycle");
  assert.equal(occ.error, undefined);
  assert.deepEqual(occ.found.map((f) => f.date), ["2026-12-15", "2027-01-12"]);
  const draft = occ.found[0].draft;
  assert.equal(draft.file, "knowledge/algorithms/meta/2026-12-15-out-of-cycle.json");
  assert.match(draft.entry.sources[0].url, /occ-2026#december-15-2026$/);
  assert.ok(validateChangelogEntry(draft.entry, draft.file).some((e) => e.includes("summary")));
  assert.equal(validateChangelogEntry({ ...draft.entry, summary: "Out-of-cycle change applies to all versions." }, draft.file, "2027-01-20").length, 0);

  // A not-yet-published year page (HTTP 404) is tolerated; other failures are not.
  const early = await runWatch({ entries, fetchText: fakeFetch({ ...CURRENT, [metaOutOfCyclePage(2027)]: new Error("HTTP 404 from x") }), today: "2027-01-02" });
  assert.equal(early.find((r) => r.source === "out_of_cycle").error, undefined);
  assert.match(early.find((r) => r.source === "out_of_cycle").warnings[0], /no out-of-cycle dates readable for 2027/);
  const soft = await runWatch({ entries, fetchText: fakeFetch({ ...CURRENT, [metaOutOfCyclePage(2027)]: "<html>Page not found</html>" }), today: "2027-03-02" });
  assert.match(soft.find((r) => r.source === "out_of_cycle").warnings[0], /2027/);
  assert.equal(occ.warnings, undefined);
  const down = await runWatch({ entries, fetchText: fakeFetch({ ...CURRENT, [metaOutOfCyclePage(2027)]: new Error("HTTP 503 from x") }), today: "2027-01-02" });
  assert.match(down.find((r) => r.source === "out_of_cycle").error, /HTTP 503/);
  const moved = await runWatch({ entries, fetchText: fakeFetch({ ...CURRENT, [metaOutOfCyclePage(2026)]: occPage("October 22, 2026") }), today: "2026-12-17" });
  assert.match(moved.find((r) => r.source === "out_of_cycle").error, /no longer lists the recorded 2026-11-05/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dotads-occ-"));
  try {
    assert.deepEqual(writeIssueFiles(results, dir).map((f) => path.basename(f)).sort(), ["meta-occ-2026-12-15.md", "meta-occ-2027-01-12.md"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ads engineering posts after the registry produce drafts unless reviewed", async () => {
  const fleet = ENG + "12/07/ml-applications/from-domain-expertise-to-ai-agents-scaling-ads-inference-fleet-optimization-at-meta/";
  const ranking = ENG + "12/20/ml-applications/new-ads-ranking-model/";
  const pages = {
    ...CURRENT,
    [META_ENGINEERING_FEED]: feed(
      [ranking, "A New Ads Ranking Model &#8211; Faster Learning for Advertisers"],
      [ENG + "12/04/ml-applications/same-day-delivery-update/", "Ads Delivery Update"],
      [ENG + "12/16/security/a-framework-for-anonymizing-unstructured-data/", "A Framework for Anonymizing Unstructured Data"],
      [fleet, "From Domain Expertise to AI Agents: Scaling Ads Inference Fleet Optimization at Meta"],
      [ENG + "12/04/ml-applications/meta-long-memory-search/", "Meta Long Memory Search Modeling"],
    ),
  };
  const posts = parseMetaEngineeringFeed(pages[META_ENGINEERING_FEED]);
  assert.deepEqual(posts.map((p) => [p.date, p.ads]), [["2026-12-20", true], ["2026-12-04", true], ["2026-12-16", false], ["2026-12-07", true], ["2026-12-04", false]]);
  for (const [title, ads] of [["Advantage+ automation at scale", true], ["Andromeda: GPU co-design", true], ["GEM teaches rankers", true], ["Gemstone renders", false], ["Adapting video codecs", false], ["Readiness of headsets", false]]) {
    assert.equal(parseMetaEngineeringFeed(feed([ENG + "12/01/x/y/", title]))[0].ads, ads, title);
  }
  assert.equal(parseMetaEngineeringFeed(feed([ENG + "12/01/x/y/", "<![CDATA[Ads & Ranking]]>"]))[0].title, "Ads & Ranking");
  assert.equal(posts[0].title, "A New Ads Ranking Model - Faster Learning for Advertisers");

  const all = (await runWatch({ entries, fetchText: fakeFetch(pages), today: "2026-12-21" })).find((r) => r.source === "engineering");
  // Same-day posts surface; the cited Long Memory post (also 12/04) does not.
  assert.deepEqual(all.found.map((f) => f.url), [ranking, ENG + "12/04/ml-applications/same-day-delivery-update/", fleet]);
  const unrelated = { platform: "google", sources: [{ url: ranking }] };
  const independent = await runWatch({ entries: [...entries, unrelated], fetchText: fakeFetch(pages), today: "2026-12-21" });
  assert.deepEqual(independent.find(r => r.source === "engineering").found, all.found);
  const reviewed = loadReviewed(path.join(ROOT, "knowledge"));
  assert.ok(reviewed.includes(fleet), "the reviewed fleet post must stay suppressed");
  const eng = (await runWatch({ entries, fetchText: fakeFetch(pages), today: "2026-12-21", reviewed })).find((r) => r.source === "engineering");
  assert.deepEqual(eng.found.map((f) => f.url), [ranking, ENG + "12/04/ml-applications/same-day-delivery-update/"]);
  const draft = eng.found[0].draft;
  assert.equal(draft.file, "knowledge/algorithms/meta/2026-12-20-new-ads-ranking-model.json");
  assert.equal(draft.entry.id, "meta-2026-12-20-new-ads-ranking-model");
  assert.ok(validateChangelogEntry(draft.entry, draft.file).some((e) => e.includes("summary")));
  assert.deepEqual(validateChangelogEntry({ ...draft.entry, summary: "New ads ranking model announced." }, draft.file), []);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dotads-eng-"));
  try {
    fs.writeFileSync(path.join(dir, "watch-reviewed.json"), JSON.stringify({ schema_version: 1, reviewed: [{ url: "http://x", reason: "short" }] }));
    assert.throws(() => loadReviewed(dir), /https url and a reason/);
    assert.deepEqual(loadReviewed(path.join(dir, "absent")), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
