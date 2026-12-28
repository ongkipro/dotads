import test from "node:test";
import assert from "node:assert/strict";
import { groupResearch } from "../packages/research/index.mjs";

const citation = { channel: "youtube", position: "supports", date: "2024-02-29" };
const row = { platform: "meta", origin: "studio-1", claim: "short-hook", ...citation };

test("a copy chain has one origin per claim and no vote or outcome", () => {
  const copy = { channel: "threads", position: "unclear", date: "2024-03-01" };
  const rows = [row, { ...row, ...copy }, row, { ...row, claim: "early-branding" }];
  const expected = [
    { claim: "early-branding", conflict: false, origins: [{ origin: "studio-1", evidence: [citation] }] },
    { claim: "short-hook", conflict: false, origins: [{ origin: "studio-1", evidence: [citation, copy] }] },
  ];
  assert.deepEqual(groupResearch(rows), expected);
  assert.deepEqual(groupResearch(rows.toReversed()), expected);
});

test("conflicting citations survive even for the same origin, date and channel", () => {
  const dispute = { ...citation, position: "disputes" };
  assert.deepEqual(groupResearch([row, { ...row, ...dispute }]), [{
    claim: row.claim,
    conflict: true,
    origins: [{ origin: row.origin, evidence: [dispute, citation] }],
  }]);
});

test("different origins can disagree; a dispute alone is not a conflict", () => {
  const opposing = { ...row, origin: "agency", position: "disputes" };
  assert.equal(groupResearch([opposing])[0].conflict, false);
  const [claim] = groupResearch([row, opposing]);
  assert.equal(claim.conflict, true);
  assert.deepEqual(claim.origins.map(item => item.origin), ["agency", "studio-1"]);
  assert.deepEqual(claim.origins.map(item => item.evidence[0].position), ["disputes", "supports"]);
});

test("packet limits apply before deduplication; all allowed channels retain provenance", () => {
  assert.deepEqual(groupResearch([]), []);
  const channels = ["agency", "forum", "github", "official", "paper", "reddit", "social", "threads", "youtube"];
  const rows = Array.from({ length: 100 }, (_, i) => ({ ...row, channel: channels[i % channels.length] }));
  assert.deepEqual(groupResearch(rows)[0].origins[0].evidence.map(item => item.channel), channels);
  assert.throws(() => groupResearch([...rows, row]), /100/);
});

test("malformed rows, unknown keys and invalid enums fail without echoing input", () => {
  for (const packet of [null, undefined, {}, "private-text", [null], [42], [[]], [{}], Array(1)]) {
    assert.throws(() => groupResearch(packet), /^Error: research(?!.*private-text)/);
  }
  for (const field of Object.keys(row)) {
    const missing = { ...row };
    delete missing[field];
    assert.throws(() => groupResearch([missing]), /research\[0\]/);
    for (const value of [null, [row[field]], "PRIVATE-TEXT", { toString: "PRIVATE-TEXT" }]) {
      assert.throws(() => groupResearch([row, { ...row, [field]: value }]), /^Error: research\[1\](?!.*PRIVATE-TEXT)/);
    }
  }
  assert.throws(() => groupResearch([{ ...row, "PRIVATE-TEXT": "PRIVATE-TEXT" }]), /^Error: research\[0\](?!.*PRIVATE-TEXT)/);
  assert.throws(() => groupResearch([{ ...row, channel: "blog" }]), /channel/);
  assert.throws(() => groupResearch([{ ...row, position: "supported" }]), /position/);
});

test("origin and claim require bounded lowercase slug aliases", () => {
  for (const field of ["origin", "claim"]) {
    for (const value of ["", "UPPER", "1", "-bad", "bad-", "a--b", "a_b", "a b", "a\n", "https://example.invalid", "x".repeat(65)]) {
      assert.throws(() => groupResearch([{ ...row, [field]: value }]), new RegExp(field));
    }
    assert.doesNotThrow(() => groupResearch([{ ...row, [field]: "x".repeat(64) }]));
  }
});

test("publication dates are real calendar days no later than today UTC", () => {
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
  assert.doesNotThrow(() => groupResearch([{ ...row, date: today }]));
  for (const date of [tomorrow, "0000-01-01", "2023-02-29", "2024-04-31", "2024-13-01", "2024-1-1", "2024-01-01T00:00:00Z"]) {
    assert.throws(() => groupResearch([{ ...row, date }]), /publication date/);
  }
});
