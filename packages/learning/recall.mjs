// One local decision brief. Never query a device notebook, provider or URL here.
import { listLearning } from '../../bin/_dotads-workspace.mjs';
import { VALID_PLATFORMS } from '../registry/index.mjs';
import { groupResearch } from '../research/index.mjs';
import { queryExperiments } from './index.mjs';

const slug = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const label = /^[A-Za-z0-9][A-Za-z0-9_.+-]{0,79}$/;
const fields = { market: /^[A-Z]{2}$/, currency: /^[A-Z]{3}$/, funnel: slug,
  objective: label, event: label, attribution: label, ad_type: slug, topic: slug };
const noteId = /^[a-f0-9]{16}\/[a-f0-9]{16}$/;
const valid = (pattern, value) => typeof value === 'string' && pattern.test(value);

function notebookAdvice(lookup, context) {
  if (lookup === undefined) return { status: 'not_supplied' };
  const error = 'Invalid notebook lookup or topic/term mismatch';
  if (!Array.isArray(lookup?.matches) || lookup.matches.length > 100 ||
      Object.keys(lookup).some(k => !['status', 'matches'].includes(k))) throw new Error(error);
  const ids = new Set(), meanings = new Set();
  for (const item of lookup.matches) {
    if (!valid(noteId, item?.id) || ids.has(item.id) || !valid(slug, item.source) ||
        Object.keys(item).some(k => !['id', 'source', 'context', 'term', 'from', 'meaning'].includes(k)) ||
        item.context !== context.topic || item.term !== context.ad_type ||
        !Array.isArray(item.from) || item.from.some(id => !valid(noteId, id)) ||
        typeof item.meaning !== 'string' || !item.meaning.trim()) throw new Error(error);
    const sourcePrefix = item.source.split(/[-_]/, 1)[0];
    if (VALID_PLATFORMS.has(sourcePrefix) && sourcePrefix !== context.platform) throw new Error(error);
    ids.add(item.id);
    meanings.add(item.meaning);
  }
  const status = !ids.size ? 'unknown' : meanings.size === 1 ? 'matched' : 'ambiguous';
  if (status !== lookup.status) throw new Error(error);
  // Lookup only returns parent IDs, not the platform context of those notes.
  // Do not expose derived advice whose cross-platform lineage cannot be checked.
  const unresolved = lookup.matches.some(item => item.source === 'summary' || item.from.length > 0);
  return { status, review_required: status === 'ambiguous' || unresolved, lineage_unverified: unresolved,
    sources: lookup.matches.map(({ id, source, from }) => ({ id, source, from })),
    advisory_text: status === 'matched' && !unresolved ? lookup.matches[0].meaning : null };
}

export function accountBrief({ root, account, bm }, currency) {
  const { scope, entries, unscoped_entries } = listLearning(root, account, { bm, currency });
  const closed = new Set(entries.filter(e => e.stage === 'outcome').map(e => e.parent_id));
  const observations = entries.filter(e => e.stage === 'observation');
  return { scope: 'account_wide_not_market_matched', timezone: scope.timezone,
    observation_count: observations.length, unscoped_entries,
    history_windows: observations.filter(e => e.category === 'history' && e.history_context).map(e => ({
      since: e.scope.since, until: e.scope.until, eligibility: e.history_context.analysis_eligibility,
      includes_incomplete_today: e.history_context.includes_incomplete_today })),
    pending_experiments: entries.filter(e => e.stage === 'experiment' && !closed.has(e.id)).map(e => e.id),
    experiments_with_outcomes: closed.size,
    outcome_refs: entries.filter(e => e.stage === 'outcome').map(e => ({ experiment: e.parent_id, outcome: e.id })) };
}

export function recall(packet, records, changes, selection) {
  if (!VALID_PLATFORMS.has(packet?.platform) ||
      Object.entries(fields).some(([key, pattern]) => !valid(pattern, packet[key])) ||
      Object.keys(packet).some(key => !Object.hasOwn(fields, key) && !['platform', 'research', 'notebook'].includes(key))) {
    throw new Error('Expected one complete recall context for a registered platform');
  }
  const { research, notebook, ...context } = packet;
  const prefix = context.platform + '-';
  if (!context.topic.startsWith(prefix) || context.topic.length === prefix.length) {
    throw new Error('Topic must start with the selected platform and a hyphen');
  }
  const advice = notebookAdvice(notebook, context);
  const claims = groupResearch(research === undefined ? [] : research, context.platform);
  const eligible = records.filter(({ stratum: s }) => s.currency === context.currency &&
    s.optimization_event === context.event && s.attribution_window === context.attribution &&
    (!Object.hasOwn(s, 'ad_type') || s.ad_type === context.ad_type));
  const result = queryExperiments(eligible, context);
  // Same market, funnel and objective, but another currency, event, attribution window or ad type.
  const excluded = queryExperiments(records, context).total - result.total;
  const current = [], review = [];
  for (const r of result.records) {
    const reasons = r.review_reasons;
    (reasons.length ? review : current).push({ platform: r.platform, algorithm_era: r.algorithm_era, id: r.id, stratum: r.stratum,
      period: r.period_month, period_start: r.period_start ?? null, period_end: r.period_end ?? null,
      tier: r.evidence_tier, basis: r.truth_basis, hypothesis: r.hypothesis, design: r.design,
      outcome: r.outcome, reasons, triggers: r.era_triggers?.map(t => t.changelog_id) });
  }
  if (selection && context.platform !== 'meta') throw new Error('Account evidence requires Meta context');
  return { context, current, review, excluded, warnings: result.warnings,
    platform_changes: changes.filter(c => c.platform === context.platform)
      .map(({ platform, id, era_tag, effective_date, category, summary, severity, last_verified, sources, invalidation_scope }) =>
        ({ platform, id, era_tag, effective_date, category, summary, severity, last_verified, sources, invalidation_scope })),
    account: selection ? accountBrief(selection, context.currency) : null,
    notebook: advice, research: claims,
    limit: 'Private advisory data only. No match is not negative evidence. Review spend and AOV bands, lag and source independence. No action authorized.' };
}
