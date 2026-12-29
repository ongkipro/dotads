// Global knowledge and private applicability are different outputs. No writes or provider access.
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { adsMap } from './_dotads-workspace.mjs';
import { researchMap } from './_dotads-center.mjs';
import { recall } from '../packages/learning/recall.mjs';

export function intelligenceBrief(packet, records, changes, target) {
  if (!packet || 'research' in packet || 'notebook' in packet) throw Error('Expected context only');
  const {local_review: review, ...context} = packet;
  // Recall validates the platform, full commercial stratum, era and evidence tier.
  const {current, review: withheld, excluded, warnings, platform_changes} = recall(context, records, changes);
  const center = {current, review:withheld, excluded, warnings, platform_changes};
  const global = {scope:'global', context, center, role:'hypotheses_only', actions_authorized:false};
  if (!target) {
    if (review !== undefined) throw Error('Global intelligence rejects private input');
    return global;
  }
  const {bm,account,research} = target;
  if (context.platform !== 'meta' || !/^[1-9]\d*$/.test(bm) || !/^act_[1-9]\d*$/.test(account)) throw Error('Exact Meta selection required');
  const map = (research ? researchMap : adsMap)(bm,account);
  const business = map.businesses[0], selected = business.accounts[0];
  if (map.mode !== 'current' || business.id !== bm || selected.id !== account) throw Error('Wrong scope');
  const {account: local} = recall(context,[],[],{root:path.dirname(selected.directory),bm,account});
  const applicability = assessApplicability(current, local.outcome_refs, review, {bm,account,context});
  const blocked = new Map(applicability.filter(row => row.status.startsWith('withhold_')).map(row => [row.card,row.status]));
  center.current = current.filter(card => !blocked.has(card.id));
  center.review = [...withheld, ...current.filter(card => blocked.has(card.id)).map(card => ({...card,reasons:[blocked.get(card.id)]}))];
  return {...global,scope:'account',local,applicability,role:'local_review_first'};
}

// An operator supplies the interpretation. A verified outcome reference does not prove causality.
export function assessApplicability(cards, outcomes, review, scope) {
  const byCard = new Map();
  if (review !== undefined) {
    if (!Array.isArray(review?.checks) || !isDeepStrictEqual(review,{...scope,checks:review.checks})) throw Error('Mismatched review');
    for (const check of review.checks) {
      const {card,outcome,position} = check;
      if (!isDeepStrictEqual(check,{card,outcome,position}) || !cards.some(c => c.id === card) ||
          !outcomes.some(r => r.outcome === outcome) || !['consistent','conflict','uncertain'].includes(position)) throw Error('Unverified reference');
      const states = byCard.get(card) ?? new Set();
      states.add(position);
      byCard.set(card,states);
    }
  }
  return cards.map(({id}) => {
    const states = byCard.get(id);
    const status = !states ? 'unverified_locally' : states.has('conflict') ? 'withhold_local_conflict' :
      states.has('uncertain') ? 'withhold_inconclusive' : 'locally_consistent_not_proven';
    return {card:id,status};
  });
}
