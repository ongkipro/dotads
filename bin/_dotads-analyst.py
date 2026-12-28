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
            "limit": "Use disjoint rows. Zero recorded revenue is not proof of wasted spend. Breakdown Effect: Meta optimizes marginal CPA, so higher average CPA or lower average ROAS in one slice does not prove excluding it improves overall performance."}


def fatigue(rows, *, min_spend, min_impressions, ctr_drop_pct, cpa_spike_pct, concentration_pct):
    seen_ids = set()
    creatives = []
    fatigued = []
    evaluated = 0
    concept_spend_28 = {}
    concept_spend_7 = {}
    concept_creatives = {}
    for row in rows:
        cid = label(row, "creative_id")
        require(cid not in seen_ids, f"Duplicate creative_id: {cid}")
        seen_ids.add(cid)
        raw_concept = row.get("concept_id")
        concept = raw_concept.strip() if isinstance(raw_concept, str) and raw_concept.strip() else cid
        spend_7d = number(row, "spend_7d")
        impr_7d = number(row, "impressions_7d", count=True)
        clicks_7d = number(row, "clicks_7d", count=True)
        require(clicks_7d <= impr_7d, "clicks_7d exceeds impressions_7d")
        convs_7d = number(row, "conversions_7d", count=True)
        freq_7d = number(row, "frequency_7d")
        spend_28d = number(row, "spend_28d")
        impr_28d = number(row, "impressions_28d", count=True)
        clicks_28d = number(row, "clicks_28d", count=True)
        require(clicks_28d <= impr_28d, "clicks_28d exceeds impressions_28d")
        convs_28d = number(row, "conversions_28d", count=True)
        freq_28d = number(row, "frequency_28d")

        concept_spend_28[concept] = concept_spend_28.get(concept, Decimal(0)) + spend_28d
        concept_spend_7[concept] = concept_spend_7.get(concept, Decimal(0)) + spend_7d
        concept_creatives.setdefault(concept, []).append(cid)

        ctr_7d = Decimal(clicks_7d) / Decimal(impr_7d) if impr_7d else None
        ctr_28d = Decimal(clicks_28d) / Decimal(impr_28d) if impr_28d else None
        ctr_drop = ((ctr_28d - ctr_7d) / ctr_28d) * Decimal(100) if (ctr_7d is not None and ctr_28d) else None
        cpa_7d = spend_7d / Decimal(convs_7d) if convs_7d else None
        cpa_28d = spend_28d / Decimal(convs_28d) if convs_28d else None
        cpa_inc = ((cpa_7d - cpa_28d) / cpa_28d) * Decimal(100) if (cpa_7d is not None and cpa_28d) else None
        freq_inc = ((freq_7d - freq_28d) / freq_28d) * Decimal(100) if freq_28d else None

        sufficient = spend_7d >= min_spend and impr_7d >= min_impressions
        if sufficient:
            evaluated += 1
        freq_rising = freq_7d > freq_28d
        ctr_decayed = ctr_drop is not None and ctr_drop >= ctr_drop_pct
        cpa_spiked = cpa_inc is not None and cpa_inc >= cpa_spike_pct
        is_fatigued = bool(sufficient and freq_rising and (ctr_decayed or cpa_spiked))
        signals = []
        if is_fatigued:
            signals.append("frequency_rising")
            if ctr_decayed:
                signals.append("ctr_decay")
            if cpa_spiked:
                signals.append("cpa_spike")
        item = {
            "creative_id": cid, "concept_id": concept,
            "spend_7d": spend_7d, "spend_28d": spend_28d,
            "impressions_7d": impr_7d, "impressions_28d": impr_28d,
            "frequency_7d": freq_7d, "frequency_28d": freq_28d, "frequency_change_pct": freq_inc,
            "ctr_7d": ctr_7d, "ctr_28d": ctr_28d, "ctr_drop_pct": ctr_drop,
            "cpa_7d": cpa_7d, "cpa_28d": cpa_28d, "cpa_increase_pct": cpa_inc,
            "sufficient_volume": sufficient, "fatigued_candidate": is_fatigued, "signals": signals,
        }
        creatives.append(item)
        if is_fatigued:
            fatigued.append(item)

    fatigued.sort(key=lambda item: (-item["spend_7d"], item["creative_id"]))
    use_28 = sum(concept_spend_28.values(), Decimal(0)) > 0
    spend_map = concept_spend_28 if use_28 else concept_spend_7
    total_spend = sum(spend_map.values(), Decimal(0))
    ranked = sorted(spend_map.items(), key=lambda kv: (-kv[1], kv[0]))
    top_2_share = ((sum((v for _, v in ranked[:2]), Decimal(0)) / total_spend) * Decimal(100)) if total_spend else None
    return {
        "thresholds": {
            "min_spend": min_spend, "min_impressions": min_impressions,
            "ctr_drop_pct": ctr_drop_pct, "cpa_spike_pct": cpa_spike_pct,
            "concentration_pct": concentration_pct,
        },
        "creative_count": len(creatives),
        "evaluated_count": evaluated,
        "fatigued_candidate_count": len(fatigued),
        "fatigued_candidates": fatigued,
        "creatives": creatives,
        "concept_diversity": {
            "spend_basis": "spend_28d" if use_28 else "spend_7d",
            "unique_concept_count": len(spend_map),
            "total_spend": total_spend,
            "top_2_concept_spend_share_pct": top_2_share,
            "concentration_warning": bool(top_2_share is not None and top_2_share > concentration_pct),
            "concepts": [
                {"concept_id": cid, "creative_count": len(concept_creatives[cid]), "spend": sp,
                 "spend_share_pct": (sp / total_spend) * Decimal(100) if total_spend else None}
                for cid, sp in ranked
            ],
        },
        "limit": "Heuristic 7d-vs-28d fatigue observation only, not causal proof or a pause directive. Verify cold-start status, learning phase, outbound clicks, and backend settled orders before changing spend.",
    }


def view_share(row, *, threshold_pct, min_conversions):
    view = number(row, "conv_1d_view", count=True)
    click = number(row, "conv_7d_click", count=True)
    ev = number(row, "conv_1d_ev", count=True) if row.get("conv_1d_ev") not in (None, "") else 0
    parts = view + click + ev
    if row.get("total_conversions") not in (None, ""):
        total = number(row, "total_conversions", count=True)
        require(total >= parts, "total_conversions is less than conv_1d_view + conv_7d_click + conv_1d_ev")
    else:
        total = parts
    view_pct = (Decimal(view) / Decimal(total)) * Decimal(100) if total else None
    click_pct = (Decimal(click) / Decimal(total)) * Decimal(100) if total else None
    ev_pct = (Decimal(ev) / Decimal(total)) * Decimal(100) if total else None
    unexplained = total - parts

    value_keys = ("value_1d_view", "value_7d_click", "value_1d_ev", "total_value")
    value_split = None
    if any(row.get(k) not in (None, "") for k in value_keys):
        v_view = number(row, "value_1d_view")
        v_click = number(row, "value_7d_click")
        v_ev = number(row, "value_1d_ev") if row.get("value_1d_ev") not in (None, "") else Decimal(0)
        v_parts = v_view + v_click + v_ev
        if row.get("total_value") not in (None, ""):
            v_total = number(row, "total_value")
            require(v_total >= v_parts, "total_value is less than value_1d_view + value_7d_click + value_1d_ev")
        else:
            v_total = v_parts
        value_split = {
            "total_value": v_total,
            "value_1d_view": v_view, "value_7d_click": v_click, "value_1d_ev": v_ev,
            "value_view_share_pct": (v_view / v_total) * Decimal(100) if v_total else None,
            "value_click_share_pct": (v_click / v_total) * Decimal(100) if v_total else None,
            "value_ev_share_pct": (v_ev / v_total) * Decimal(100) if v_total else None,
        }

    return {
        "thresholds": {"threshold_pct": threshold_pct, "min_conversions": min_conversions},
        "total_conversions": total,
        "conv_1d_view": view, "conv_7d_click": click, "conv_1d_ev": ev,
        "unattributed_or_other_conversions": unexplained,
        "view_share_pct": view_pct, "click_share_pct": click_pct, "ev_share_pct": ev_pct,
        "sufficient_sample": total >= min_conversions,
        "view_inflation_warning": bool(total >= min_conversions and view_pct is not None and view_pct >= threshold_pct),
        **({"value_split": value_split} if value_split is not None else {}),
        "limit": "Attribution split diagnostic only. High 1d_view share warns of potential view-through inflation over click-driven demand; reconcile with backend settled orders and incrementality tests.",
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
    if args.analysis == "breakdown":
        result = breakdown(rows, args.by)
    elif args.analysis == "ab-test":
        result = ab_test(rows)
    elif args.analysis == "fatigue":
        require(args.min_spend is not None, "--min-spend is required for fatigue (in the file's currency)")
        min_spend = number({"min_spend": args.min_spend}, "min_spend", positive=True)
        min_impressions = number({"min_impressions": args.min_impressions}, "min_impressions", count=True) if args.min_impressions is not None else 1000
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
