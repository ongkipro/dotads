import { VALID_PLATFORMS } from "../registry/index.mjs";

const FIELDS = ["platform", "origin", "claim", "channel", "position", "date"];
const CHANNELS = new Set(["reddit", "threads", "youtube", "forum", "github", "paper", "agency", "official", "social"]);
const POSITIONS = new Set(["supports", "disputes", "unclear"]);

function isAlias(value) {
  return typeof value === "string" && value.length <= 64 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value);
}

function isPublicationDate(value, today) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000") || value > today) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateRow(row, index, today, platform) {
  const label = `research[${index}]`;
  if (!row || typeof row !== "object" || Array.isArray(row) || Object.keys(row).length !== FIELDS.length ||
      !FIELDS.every(field => Object.hasOwn(row, field))) {
    throw new Error(`${label} must contain only platform, origin, claim, channel, position and date`);
  }
  if (!VALID_PLATFORMS.has(row.platform) || row.platform !== platform) throw new Error(`${label} invalid or mixed platform`);
  if (!isAlias(row.origin)) throw new Error(`${label} invalid origin alias`);
  if (!isAlias(row.claim)) throw new Error(`${label} invalid claim key`);
  if (!CHANNELS.has(row.channel)) throw new Error(`${label} invalid channel`);
  if (!POSITIONS.has(row.position)) throw new Error(`${label} invalid position`);
  if (!isPublicationDate(row.date, today)) throw new Error(`${label} invalid publication date`);
}

function distinctEvidence(rows) {
  const evidence = new Map();
  for (const { channel, position, date } of rows) {
    evidence.set(`${date}:${channel}:${position}`, { channel, position, date });
  }
  return [...evidence.keys()].sort().map(key => evidence.get(key));
}

// Citations preserve provenance and disagreement, not independent votes or outcomes.
export function groupResearch(rows, platform = rows?.[0]?.platform) {
  if (!Array.isArray(rows) || rows.length > 100) throw new Error("research must be an array of at most 100 rows");
  const today = new Date().toISOString().slice(0, 10);
  for (const [index, row] of rows.entries()) validateRow(row, index, today, platform);

  const byClaim = Object.groupBy(rows, row => row.claim);
  return Object.keys(byClaim).sort().map(claim => {
    const positions = new Set(byClaim[claim].map(row => row.position));
    const byOrigin = Object.groupBy(byClaim[claim], row => row.origin);
    return {
      claim,
      conflict: positions.has("supports") && positions.has("disputes"),
      origins: Object.keys(byOrigin).sort().map(origin => ({ origin, evidence: distinctEvidence(byOrigin[origin]) })),
    };
  });
}
