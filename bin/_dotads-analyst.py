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
            "limit": "Use disjoint rows. Zero recorded revenue is not proof of wasted spend."}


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
    parser.add_argument("analysis", choices=["mer", "ab-test", "breakdown", "cohort"])
    parser.add_argument("file", type=Path)
    parser.add_argument("--by", choices=["age", "gender", "placement", "region", "day"])
    parser.add_argument("--json", action="store_true", help="JSON is the default")
    args = parser.parse_args()
    require(bool(args.by) == (args.analysis == "breakdown"), "--by is required only for breakdown")
    context, rows = load(args.file)
    if args.analysis == "breakdown":
        result = breakdown(rows, args.by)
    elif args.analysis == "ab-test":
        result = ab_test(rows)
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
