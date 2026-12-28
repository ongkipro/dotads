// Read-only foreground ticks. The caller owns checkpoints; no device or account discovery.
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { canonical, listLearning, planHistory } from '../../bin/_dotads-workspace.mjs';
import { recall } from './recall.mjs';

function followUp({ id, protocol }, today) {
  const { evaluation_end: end, lag_days: lag } = protocol;
  if (end === undefined && lag === undefined) return { id, state: 'needs_schedule' };
  if (typeof end !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end.startsWith('0000') ||
      !Number.isInteger(lag) || lag < 0 || lag > 365) throw new Error('Invalid evaluation schedule');
  const due = new Date(`${end}T00:00:00Z`);
  if (due.toISOString().slice(0, 10) !== end) throw new Error('Invalid end date');
  // End is inclusive. Count full local calendar days, not elapsed hours across DST.
  due.setUTCDate(due.getUTCDate() + 1 + lag);
  if (due.getUTCFullYear() > 9999) throw new Error('Schedule overflow');
  const review_on = due.toISOString().slice(0, 10);
  return { id, review_on, state: today < review_on ? 'waiting' : 'request_outcome_evidence' };
}

function historyStatus(latest, today, now) {
  if (!latest) return 'missing';
  if (latest.periods.some(p => p.coverage === 'incomplete')) return 'incomplete';
  if (latest.periods.some(p => p.coverage === 'not_synced')) return 'not_synced';
  if (latest.periods.some(p => p.coverage === 'collected_early')) return 'collected_early';
  if (latest.day > today || latest.periods.some(p => Date.parse(p.finished) > Date.parse(now))) return 'future';
  if (latest.day < today) return 'stale';
  return latest.periods.some(p => !p.includes_today && p.coverage === 'observed') ? 'observed' : 'no_closed_rows';
}

export function monitorTick(packet, records, changes, selection, after, now = new Date().toISOString()) {
  const brief = recall(packet, records, changes);
  const checks = [];
  if (!brief.platform_changes.length) checks.push('check_registry_coverage');
  if (!brief.current.length) checks.push('no_exact_precedent');
  if (brief.review.length || brief.warnings.length) checks.push('review_comparability');
  if (brief.notebook.status === 'ambiguous') checks.push('resolve_definitions');
  if (brief.notebook.lineage_unverified) checks.push('verify_notebook_lineage');
  if (brief.research.some(c => c.conflict)) checks.push('check_conflicting_sources');
  let account = null, identity;
  if (selection) {
    if (brief.context.platform !== 'meta') throw new Error('Meta only');
    const { scope, entries, latest, sync, unscoped_entries } = listLearning(selection.root, selection.account, {
      bm: selection.bm, currency: brief.context.currency, monitor: true,
    });
    const { today } = planHistory({ id: scope.ad_account_id, timezone_name: scope.timezone }, now);
    const closed = new Set(entries.filter(e => e.stage === 'outcome').map(e => e.parent_id));
    const pending = entries.filter(e => e.stage === 'experiment' && !closed.has(e.id)).map(e => followUp(e, today));
    const history = historyStatus(latest, today, now);
    if (sync.status !== 'complete') checks.push('check_last_sync');
    if (history !== 'observed') checks.push('check_account_coverage');
    if (unscoped_entries) checks.push('check_unscoped_entries');
    account = { scope: 'account_wide', today, last_sync: sync.status, history, history_day: latest?.day ?? null,
      periods: latest?.periods.map(({ period, coverage, includes_today }) => ({ period, coverage, includes_today })) ?? [],
      pending, closed_count: closed.size, unscoped_entries };
    identity = [scope, latest?.revision, sync.fingerprint, entries.map(e => e.id).sort()];
  }
  // A cursor covers the full matched records and notebook packet, including text recall withholds. Never forward free text.
  // Omit today: midnight alone is not new evidence. History and follow-up states already carry real date transitions.
  const ids = new Set([...brief.current, ...brief.review].map(r => r.id));
  const platform = brief.context.platform;
  const matched = records.filter(r => r.platform === platform && ids.has(r.id))
    .map(({ _file, ...r }) => r).sort((a, b) => a.id < b.id ? -1 : 1);
  const state = account && { ...account, today: null };
  const cursor = createHash('sha256').update(canonical([3, brief, matched, packet.notebook ?? null, identity ?? null, state, checks])).digest('hex');
  if (cursor === after) return { status: 'unchanged', platform, cursor };
  return { status: 'changed', platform, cursor, mode: 'review_only', checks, account,
    exact: brief.current.length, related: brief.review.length, excluded: brief.excluded, platform_changes: brief.platform_changes.length,
    claims: brief.research.length, notebook: brief.notebook.status };
}

export async function monitor(options, read, emit, wait = delay) {
  const { runs = '1', 'interval-seconds': interval = '300' } = options;
  let after = options.after;
  if (!/^[1-9]\d{0,2}$/.test(runs) || +runs > 288 || !/^[1-9]\d{0,3}$/.test(interval) ||
      +interval < 60 || +interval > 3600 || (+runs - 1) * +interval > 86400 ||
      (after !== undefined && !/^[a-f0-9]{64}$/.test(after))) throw new Error('Invalid monitor settings');
  for (let i = 0; i < +runs; i++) {
    if (i) await wait(+interval * 1000);
    const event = read(after);
    await emit(event);
    after = event.cursor;
  }
}
