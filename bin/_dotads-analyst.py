"""Read a single comparable stratum of offline aggregates. No account access."""

import argparse
import csv
from decimal import Decimal, getcontext
import json
import math
from pathlib import Path
import re
import sys


CONTEXT = ("platform", "market", "funnel", "objective", "currency", "window")
getcontext().prec = 48  # Preserve products of two validated decimal inputs.


def require(condition, message):
    if not condition:
        raise ValueError(message)


def number(row, key, *, positive=False, count=False):
    raw = row.get(key)
    require(isinstance(raw, (str, int, Decimal)) and
            re.fullmatch(r"[0-9]{1,15}(?:\.[0-9]{1,6})?", str(raw)),
            f"Invalid or missing nonnegative number: {key}")
    value = Decimal(raw)
    require(not positive or value > 0, f"{key} must be positive")
    if count:
        require(value == int(value), f"{key} must be an integer")
        return int(value)
    return value


def label(row, key):
    text = row.get(key)
    require(isinstance(text, str) and text.strip(), f"Missing label: {key}")
    return text.strip()


def unique_object(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "Duplicate JSON key")
    return obj


def load(path):
    require(path.is_file(), "Expected a local file")
    with path.open(encoding="utf-8-sig", newline="") as source:
        if path.suffix.lower() == ".csv":
            reader = csv.DictReader(source, strict=True)
            names = reader.fieldnames or []
            require(all(names) and len(set(names)) == len(names), "Invalid CSV header")
            rows = list(reader)
            require(all(None not in row and None not in row.values() for row in rows),
                    "Invalid CSV column count")
        else:
            rows = json.load(source, parse_float=Decimal, object_pairs_hook=unique_object)
            if isinstance(rows, dict):
                rows = [rows]
    require(isinstance(rows, list) and rows and all(isinstance(r, dict) for r in rows),
            "Expected one or more aggregate rows")
    strata = {tuple(label(r, key) for key in CONTEXT) for r in rows}
    require(len(strata) == 1, "Mixed strata, currencies or windows: split the file")
    return dict(zip(CONTEXT, strata.pop())), rows


def margin(row):
    rate = number(row, "margin", positive=True)
    require(rate <= 1, "Use a margin fraction in (0,1]")
    return rate


def mer(row):
    spend = number(row, "spend", positive=True)
    revenue = number(row, "revenue")
    new = number(row, "new_revenue")
    require(new <= revenue, "New revenue exceeds total revenue")
    channels = row.get("attributed")
    require(isinstance(channels, dict) and channels and all(k.strip() for k in channels),
            "Expected attributed revenue by channel")
    require(len({k.strip().casefold() for k in channels}) == len(channels), "Duplicate channel")
    total = sum(number({"attribution": channels[k]}, "attribution") for k in channels)
    rate, fixed = margin(row), number(row, "fixed_cost")
    return {"mer": revenue / spend, "amer": new / spend,
            "attribution_excess": max(Decimal(0), total - revenue),
            "break_even_mer": (spend + fixed) / (spend * rate),
            "estimated_net_profit": revenue * rate - spend - fixed,
            "limit": "Excess is a reconciliation signal, not measured overlap or causal lift. Profit depends on supplied costs."}


def ab_test(rows):
    arms = {label(r, "arm"): r for r in rows}
    require(len(rows) == 2 and set(arms) == {"A", "B"}, "Require one A and one B")
    n, x, roas = {}, {}, {}
    for name, row in arms.items():
        n[name] = number(row, "visitors", positive=True, count=True)
        x[name] = number(row, "converted", count=True)
        require(x[name] <= n[name], "Converted users exceed visitors")
        roas[name] = number(row, "revenue") / number(row, "spend", positive=True)
    conversions, visitors = sum(x.values()), sum(n.values())
    pooled = conversions / visitors
    rates = {i: x[i] / n[i] for i in arms}
    # Cross-multiply so an expected count of exactly ten is never rounded down.
    enough = all(min(x[i], n[i] - x[i]) >= 10 and
                 n[i] * min(conversions, visitors - conversions) >= 10 * visitors
                 for i in arms)
    z = p = None
    decision = "insufficient_sample"
    if enough:
        se = math.sqrt(pooled * ((visitors - conversions) / visitors) * (1 / n["A"] + 1 / n["B"]))
        z = (rates["B"] - rates["A"]) / se
        p = math.erfc(abs(z) / math.sqrt(2))
        decision = max(rates, key=rates.get) if p < .05 else "inconclusive"
    return {"conversion_rates": rates, "z_b_minus_a": z, "p_two_sided": p,
            "confidence_level": .95, "conversion_result": decision, "roas": roas,
            "observed_roas_leader": None if roas["A"] == roas["B"] else max(roas, key=roas.get),
            "limit": "Independent randomized visitors; minimum 10 per observed and expected cell. Conversion significance does not test ROAS."}


def breakdown(rows, dimension):
    groups = {}
    for row in rows:
        key = label(row, dimension)
        amounts = groups.setdefault(key, {"spend": 0, "revenue": 0})
        for metric in amounts:
            amounts[metric] += number(row, metric)
    for group in groups.values():
        spend, revenue = group["spend"], group["revenue"]
        group.update(roas=revenue / spend if spend else None,
                     zero_revenue_spend=spend if not revenue else Decimal(0))
    return {"by": dimension, "groups": groups,
            "limit": "Use disjoint rows. Zero recorded revenue is not proof of wasted spend. Breakdown Effect: higher average CPA or lower average ROAS in one slice does not prove excluding it improves overall performance."}


def creative_window(row, suffix):
    spend = number(row, f"spend_{suffix}")
    impressions = number(row, f"impressions_{suffix}", count=True)
    clicks = number(row, f"clicks_{suffix}", count=True)
    require(clicks <= impressions, f"clicks_{suffix} exceeds impressions_{suffix}")
    conversions = number(row, f"conversions_{suffix}", count=True)
    frequency = number(row, f"frequency_{suffix}")
    return {"spend": spend, "impressions": impressions, "clicks": clicks,
            "conversions": conversions, "frequency": frequency,
            "ctr": Decimal(clicks) / impressions if impressions else None,
            "cpa": spend / conversions if conversions else None}


def concept_diversity(creatives, min_spend, min_impressions, concentration_pct):
    groups = {}
    total = sum(c["spend_7d"] for c in creatives)
    unknown = 0
    for item in creatives:
        concept = item["concept_id"]
        if concept is None:
            unknown += 1
            continue
        group = groups.setdefault(concept, {"concept_id": concept, "creative_count": 0, "spend": 0})
        group["creative_count"] += 1
        group["spend"] += item["spend_7d"]
    ranked = sorted(groups.values(), key=lambda g: (-g["spend"], g["concept_id"]))
    for group in ranked:
        group["spend_share_pct"] = group["spend"] / total * 100 if total and not unknown else None
    eligible = (not unknown and len(ranked) > 2 and ranked[2]["spend"] > 0 and
                total >= min_spend and sum(c["impressions_7d"] for c in creatives) >= min_impressions)
    top_two = sum(g["spend"] for g in ranked[:2]) / total * 100 if eligible else None
    return {"spend_basis": "spend_7d", "unique_concept_count": len(groups),
            "unknown_concept_creative_count": unknown, "total_spend": total,
            "top_2_concept_spend_share_pct": top_two,
            "concentration_warning": top_two > concentration_pct if eligible else None,
            "concepts": ranked}


def fatigue(rows, *, min_spend, min_impressions, ctr_drop_pct, cpa_spike_pct, concentration_pct):
    for key in ("ad_type", "event", "attribution"):
        if any(key in row for row in rows):
            require(len({label(row, key) for row in rows}) == 1, f"Mixed {key}: split the file")
    click_basis = label(rows[0], "click_basis")
    require(click_basis in ("link", "outbound"), "Expected click_basis link or outbound")
    comparison_basis = "nonoverlapping_mature_same_context"
    min_prior_clicks = 10
    min_cpa_conversions = 10
    seen_ids = set()
    creatives = []
    for row in rows:
        require(label(row, "comparison_basis") == comparison_basis,
                f"Expected comparison_basis {comparison_basis} for prior and recent 7d")
        require(label(row, "click_basis") == click_basis, "Mixed click bases: split the file")
        cid = label(row, "creative_id")
        require(cid not in seen_ids, "Duplicate creative_id")
        seen_ids.add(cid)
        raw = row.get("concept_id")
        concept = raw.strip() if isinstance(raw, str) else ""
        if concept.casefold() in ("", "unknown", "none", "null", "n/a", "na", "unassigned", "-"):
            concept = None
        prior = creative_window(row, "prior_7d")
        recent = creative_window(row, "7d")
        sufficient = all(w["spend"] >= min_spend and w["impressions"] >= min_impressions
                         for w in (prior, recent))
        comparable = sufficient and all(1 <= w["frequency"] <= w["impressions"] for w in (prior, recent))
        ctr_ok = comparable and prior["clicks"] >= min_prior_clicks
        cpa_ok = comparable and min(prior["conversions"], recent["conversions"]) >= min_cpa_conversions
        # Divide only after cross-multiplying to preserve exact threshold ties.
        ctr_drop = cpa_inc = None
        if ctr_ok:
            ratio = Decimal(recent["clicks"] * prior["impressions"]) / (recent["impressions"] * prior["clicks"])
            ctr_drop = (1 - ratio) * 100
        if cpa_ok:
            ratio = (recent["spend"] * prior["conversions"]) / (recent["conversions"] * prior["spend"])
            cpa_inc = (ratio - 1) * 100
        freq_inc = (recent["frequency"] / prior["frequency"] - 1) * 100 if comparable else None
        rising = comparable and freq_inc > 0
        decay = ctr_ok and ctr_drop >= ctr_drop_pct
        spike = cpa_ok and cpa_inc >= cpa_spike_pct
        signals = [name for name, present in (("frequency_rising", rising), ("ctr_decay", decay),
                                             ("cpa_spike", spike)) if present]
        candidate = None
        if rising and (decay or spike):
            candidate = True
        elif (ctr_ok and cpa_ok) or ((ctr_ok or cpa_ok) and not rising):
            candidate = False
        creatives.append({
            "creative_id": cid, "concept_id": concept,
            **{f"{key}_prior_7d": value for key, value in prior.items()},
            **{f"{key}_7d": value for key, value in recent.items()},
            "frequency_change_pct": freq_inc, "ctr_drop_pct": ctr_drop, "cpa_increase_pct": cpa_inc,
            "sufficient_volume": sufficient, "ctr_evaluable": ctr_ok, "cpa_evaluable": cpa_ok,
            "zero_conversions_with_spend": recent["spend"] > 0 and recent["conversions"] == 0,
            "fatigued_candidate": candidate, "signals": signals,
        })
    fatigued = sorted((c for c in creatives if c["fatigued_candidate"]),
                      key=lambda c: (-c["spend_7d"], c["creative_id"]))
    return {
        "comparison_basis": comparison_basis, "click_basis": click_basis,
        "thresholds": {
            "min_spend": min_spend, "min_impressions": min_impressions,
            "min_prior_clicks": min_prior_clicks, "min_cpa_conversions_per_window": min_cpa_conversions,
            "ctr_drop_pct": ctr_drop_pct, "cpa_spike_pct": cpa_spike_pct,
            "concentration_pct": concentration_pct,
        },
        "creative_count": len(creatives),
        "evaluated_count": sum(c["fatigued_candidate"] is not None for c in creatives),
        "fatigued_candidate_count": len(fatigued), "fatigued_candidates": fatigued,
        "creatives": creatives,
        "concept_diversity": concept_diversity(creatives, min_spend, min_impressions, concentration_pct),
        "limit": ("Local heuristic, not causal proof or a pause directive. Operator attests comparable prior "
                  "and recent 7d. Both require spend and impression minimums and frequency from 1 to impressions. "
                  "Rising frequency must accompany eligible CTR decay or CPA spike. Zero results alone do not "
                  "imply fatigue. Concentration requires all IDs, recent volume and three funded concepts."),
    }


def attribution_split(row, basis, *, values=False):
    prefix = "value" if values else "conv"
    total_key = "total_value" if values else "total_conversions"
    keys = [f"{prefix}_{suffix}" for suffix in ("1d_view", "7d_click", "1d_ev")]
    split = {key: number(row, key, count=not values) if row.get(key) not in (None, "") else None
             for key in [*keys, total_key]}
    if values and all(v is None for v in split.values()):
        return None
    if not values:
        require(all(split[k] is not None for k in keys[:2]), "Expected conv_1d_view and conv_7d_click")
    total = split[total_key]
    remainder = None
    if total is not None:
        require(all(split[k] is None or split[k] <= total for k in keys),
                f"Component exceeds {total_key}")
    if basis != "disjoint":
        coverage = "unverified_split"
    elif total is None:
        coverage = "missing_total"
    else:
        known = sum(split[k] for k in keys if split[k] is not None)
        require(known <= total, f"Disjoint components exceed {total_key}")
        if any(split[k] is None for k in keys):
            coverage = "missing_component"
        else:
            remainder = total - known
            coverage = "complete" if not remainder else "residual"
    split["coverage"] = coverage
    split["unattributed_or_other_value" if values else "unattributed_or_other_conversions"] = remainder
    for key, name in zip(keys, ("view", "click", "ev")):
        share_key = ("value_" if values else "") + name + "_share_pct"
        split[share_key] = Decimal(split[key]) / total * 100 if remainder is not None and total else None
    return split


def view_share(row, *, threshold_pct, min_conversions):
    basis = row.get("attribution_basis")
    if basis in (None, ""):
        basis = "unknown"
    require(basis in ("disjoint", "overlapping", "unknown"), "Invalid attribution_basis")
    counts = attribution_split(row, basis)
    values = attribution_split(row, basis, values=True)
    total = counts["total_conversions"]
    sufficient = total is not None and total >= min_conversions
    eligible = sufficient and counts["coverage"] == "complete"
    return {
        "thresholds": {"threshold_pct": threshold_pct, "min_conversions": min_conversions},
        "attribution_basis": basis, **counts,
        "sufficient_sample": sufficient,
        "view_inflation_warning": counts["view_share_pct"] >= threshold_pct if eligible else None,
        **({"value_split": values} if values is not None else {}),
        "limit": ("Local heuristic only, not evidence of inflation or incremental demand. Shares require "
                  "operator-confirmed disjoint components and an explicit total. Only complete conversion "
                  "coverage and sufficient sample permit a warning."),
    }


def cohort(row):
    spend = number(row, "spend", positive=True)
    customers = number(row, "customers", positive=True, count=True)
    rate = margin(row)
    amounts = {day: number(row, f"d{day}") for day in (1, 30, 60, 90)}
    require(list(amounts.values()) == sorted(amounts.values()), "Expected cumulative gross revenue")
    return {"cac": spend / customers, "roas": {d: v / spend for d, v in amounts.items()},
            "gross_margin_ltv_90": amounts[90] * rate / customers,
            "ltv_cac_90": amounts[90] * rate / spend,
            "first_observed_payback_day": next((d for d, v in amounts.items() if v * rate >= spend), None),
            "limit": "Mature D90 cohort only. First observed checkpoint is not an exact payback date or lifetime forecast."}


def main():
    parser = argparse.ArgumentParser(prog="dotads-meta analyst", allow_abbrev=False)
    parser.add_argument("analysis", choices=["mer", "ab-test", "breakdown", "cohort", "fatigue", "view-share"])
    parser.add_argument("file", type=Path)
    parser.add_argument("--by", choices=["age", "gender", "placement", "region", "day"])
    parser.add_argument("--min-spend", default=None)
    parser.add_argument("--min-impressions", default=None)
    parser.add_argument("--ctr-drop-pct", default=None)
    parser.add_argument("--cpa-spike-pct", default=None)
    parser.add_argument("--concentration-pct", default=None)
    parser.add_argument("--threshold-pct", default=None)
    parser.add_argument("--min-conversions", default=None)
    parser.add_argument("--json", action="store_true", help="JSON is the default")
    args = parser.parse_args()
    require(bool(args.by) == (args.analysis == "breakdown"), "--by is required only for breakdown")
    fatigue_flags = (args.min_spend, args.min_impressions, args.ctr_drop_pct, args.cpa_spike_pct, args.concentration_pct)
    view_flags = (args.threshold_pct, args.min_conversions)
    require(all(v is None for v in fatigue_flags) or args.analysis == "fatigue",
            "Fatigue threshold flags are valid only for fatigue")
    require(all(v is None for v in view_flags) or args.analysis == "view-share",
            "View-share threshold flags are valid only for view-share")
    context, rows = load(args.file)
    # Blended MER is accounting arithmetic only, never an ads learning platform.
    require(context["platform"] == "meta" or (args.analysis == "mer" and context["platform"] == "blended"),
            "Expected platform=meta (blended allowed only for MER)")
    if args.analysis == "breakdown":
        result = breakdown(rows, args.by)
    elif args.analysis == "ab-test":
        result = ab_test(rows)
    elif args.analysis == "fatigue":
        require(args.min_spend is not None, "--min-spend is required for fatigue (in the file's currency)")
        min_spend = number({"min_spend": args.min_spend}, "min_spend", positive=True)
        min_impressions = number({"min_impressions": args.min_impressions}, "min_impressions", positive=True, count=True) if args.min_impressions is not None else 1000
        ctr_drop = number({"ctr_drop_pct": args.ctr_drop_pct}, "ctr_drop_pct", positive=True) if args.ctr_drop_pct is not None else Decimal("20")
        require(ctr_drop <= 100, "ctr_drop_pct must be in (0, 100]")
        cpa_spike = number({"cpa_spike_pct": args.cpa_spike_pct}, "cpa_spike_pct", positive=True) if args.cpa_spike_pct is not None else Decimal("25")
        conc_pct = number({"concentration_pct": args.concentration_pct}, "concentration_pct", positive=True) if args.concentration_pct is not None else Decimal("70")
        require(conc_pct <= 100, "concentration_pct must be in (0, 100]")
        result = fatigue(rows, min_spend=min_spend, min_impressions=min_impressions,
                         ctr_drop_pct=ctr_drop, cpa_spike_pct=cpa_spike, concentration_pct=conc_pct)
    elif args.analysis == "view-share":
        require(len(rows) == 1, "Expected a single aggregate")
        thr = number({"threshold_pct": args.threshold_pct}, "threshold_pct", positive=True) if args.threshold_pct is not None else Decimal("30")
        require(thr <= 100, "threshold_pct must be in (0, 100]")
        min_conv = number({"min_conversions": args.min_conversions}, "min_conversions", positive=True, count=True) if args.min_conversions is not None else 30
        result = view_share(rows[0], threshold_pct=thr, min_conversions=min_conv)
    else:
        require(len(rows) == 1, "Expected a single aggregate")
        result = mer(rows[0]) if args.analysis == "mer" else cohort(rows[0])
    print(json.dumps({"analysis": args.analysis, "context": context, **result},
                     default=lambda value: format(value, "f"), allow_nan=False))


if __name__ == "__main__":
    try:
        main()
    except (OSError, csv.Error, UnicodeError, json.JSONDecodeError, RecursionError):
        sys.exit("Cannot read aggregate file; check path, encoding and format.")
    except ValueError as exc:
        sys.exit(str(exc))
