"""Synthetic CLI contracts, including the Node-to-Python boundary."""

import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


CLI = Path(__file__).resolve().parents[1] / "bin/dotads-meta"
CONTEXT = dict(platform="meta", market="ID", funnel="COD", objective="sales",
               currency="IDR", window="2026-Q1")

CREATIVE = dict(CONTEXT, creative_id="cr_1", concept_id="hook_a", click_basis="outbound",
                comparison_basis="nonoverlapping_mature_same_context",
                spend_7d=500000, impressions_7d=10000, clicks_7d=80, conversions_7d=2, frequency_7d=1.8,
                spend_prior_7d=500000, impressions_prior_7d=10000, clicks_prior_7d=200,
                conversions_prior_7d=20, frequency_prior_7d=1.5)
SPLIT = dict(CONTEXT, attribution_basis="disjoint", total_conversions=50,
             conv_1d_view=15, conv_7d_click=25, conv_1d_ev=10,
             total_value=5000000, value_1d_view=1500000, value_7d_click=2500000, value_1d_ev=1000000)


class AnalystTests(unittest.TestCase):
    def invoke(self, name, data, *args, invalid=False, expected_context=CONTEXT):
        with tempfile.TemporaryDirectory() as directory:
            csv = isinstance(data, str)
            path = Path(directory) / ("input.csv" if csv else "input.json")
            path.write_text(data if csv else json.dumps(data))
            result = subprocess.run([CLI, "analyst", name, path, *args], cwd=directory,
                                    env={"HOME": directory, "PATH": os.environ["PATH"]},
                                    capture_output=True, text=True, timeout=20)
            self.assertEqual(list(Path(directory).iterdir()), [path])
            if invalid:
                self.assertNotEqual(result.returncode, 0)
                self.assertFalse(result.stdout)
                self.assertNotIn("Traceback", result.stderr)
                return
            self.assertEqual(result.returncode, 0, result.stderr)
            output = json.loads(result.stdout)
            self.assertEqual(output["context"], expected_context)
            self.assertTrue(output["limit"])
            return output

    def test_mer(self):
        row = dict(CONTEXT, spend=100, revenue=400, new_revenue=150, margin=.4,
                   fixed_cost=20, attributed={"search": 200, "social": 250})
        r = self.invoke("mer", row)
        blended = self.invoke("mer", dict(row, platform="blended"), expected_context=dict(CONTEXT, platform="blended"))
        self.assertEqual(blended["mer"], "4")
        self.assertEqual([r[k] for k in ("mer", "amer", "break_even_mer",
                         "attribution_excess", "estimated_net_profit")], ["4", "1.5", "3", "50", "40.0"])
        for change in ({"spend": 0}, {"margin": 4}, {"fixed_cost": None},
                       {"new_revenue": 401}, {"attributed": {"social": -1}}):
            self.invoke("mer", {**row, **change}, invalid=True)

    def test_ab(self):
        a = dict(CONTEXT, arm="A", visitors=100, converted=20, spend=100, revenue=500)
        b = dict(a, arm="B", converted=40, revenue=300)
        result = self.invoke("ab-test", [a, b])
        self.assertAlmostEqual(result["z_b_minus_a"], 3.086067, places=5)
        self.assertAlmostEqual(result["p_two_sided"], .002028, places=5)
        self.assertEqual(result["conversion_result"], "B")
        self.assertEqual(result["observed_roas_leader"], "A")
        self.assertIsNone(self.invoke("ab-test", [a, dict(b, converted=2)])["p_two_sided"])
        edge = [dict(a, converted=80), dict(b, visitors=200, converted=190)]
        self.assertEqual(self.invoke("ab-test", edge)["conversion_result"], "B")
        edge[0]["converted"] = 81
        self.assertEqual(self.invoke("ab-test", edge)["conversion_result"], "insufficient_sample")
        for change in ({"arm": "A"}, {"visitors": 10}, {"converted": 1.5}, {"market": "MY"}):
            self.invoke("ab-test", [a, {**b, **change}], invalid=True)

    def test_breakdown(self):
        csv = ",".join(CONTEXT) + ",region,spend,revenue\n"
        prefix = ",".join(CONTEXT.values()) + ","
        csv += "".join(prefix + line + "\n" for line in
                       ['"A, B",10,100', '"A, B",90,100', "C,25,0", "D,0,4"])
        result = self.invoke("breakdown", csv, "--by", "region")
        groups = result["groups"]
        self.assertEqual(groups["A, B"]["roas"], "2")
        self.assertEqual(groups["C"]["zero_revenue_spend"], "25")
        self.assertIsNone(groups["D"]["roas"])
        self.assertIn("Breakdown Effect", result["limit"])
        self.invoke("breakdown", csv + prefix + "E,3", "--by", "region", invalid=True)
        self.invoke("breakdown", [dict(CONTEXT, day="D1", spend=-1, revenue=0)],
                    "--by", "day", invalid=True)

    def test_cohort(self):
        data = dict(CONTEXT, customers=10, spend=100, margin=.5, d1=50, d30=160, d60=200, d90=300)
        result = self.invoke("cohort", data)
        self.assertEqual(result["first_observed_payback_day"], 60)
        self.assertEqual(result["roas"], {"1": "0.5", "30": "1.6", "60": "2", "90": "3"})
        self.assertEqual(result["ltv_cac_90"], "1.5")
        self.assertEqual(result["cac"], "10")
        self.assertIsNone(self.invoke("cohort", dict(data, margin=.1))["first_observed_payback_day"])
        for change in ({"customers": True}, {"d60": 2}, {"d90": "NaN"}, {"currency": ""}):
            self.invoke("cohort", {**data, **change}, invalid=True)

    def fatigue(self, rows, *args, invalid=False):
        return self.invoke("fatigue", rows, "--min-spend", "100000", *args, invalid=invalid)

    def test_meta_diagnostics_reject_other_platforms_even_in_homogeneous_files(self):
        for platform in ("google", "tiktok", "pinterest", "shopee", "blended"):
            self.fatigue(dict(CREATIVE, platform=platform), invalid=True)
            self.invoke("view-share", dict(SPLIT, platform=platform), invalid=True)

    def test_fatigue(self):
        rows = [CREATIVE, dict(CREATIVE, creative_id="cr_2", conversions_7d=10, clicks_7d=100),
                dict(CREATIVE, creative_id="cr_3", frequency_7d=1.4, concept_id="hook_b")]
        res = self.fatigue(rows)
        self.assertEqual(res["click_basis"], "outbound")
        self.assertEqual(res["evaluated_count"], 3)
        self.assertEqual(res["fatigued_candidate_count"], 2)
        first, second = res["fatigued_candidates"]
        self.assertEqual(first["creative_id"], "cr_1")
        self.assertEqual(first["signals"], ["frequency_rising", "ctr_decay"])
        self.assertEqual(first["ctr_drop_pct"], "60.0")
        self.assertIsNone(first["cpa_increase_pct"])
        self.assertEqual(second["signals"], ["frequency_rising", "ctr_decay", "cpa_spike"])
        self.assertEqual(second["cpa_increase_pct"], "100")
        self.assertIs(res["creatives"][2]["fatigued_candidate"], False)
        self.assertIsNone(res["concept_diversity"]["concentration_warning"])
        self.assertEqual(res["concept_diversity"]["unique_concept_count"], 2)

    def test_fatigue_rejects_unconfirmed_or_mixed_windows(self):
        old = {k: v for k, v in CREATIVE.items() if "prior" not in k and "basis" not in k}
        old.update(spend_28d=1500000, impressions_28d=40000, clicks_28d=800,
                   conversions_28d=50, frequency_28d=2)
        self.fatigue(old, invalid=True)
        self.fatigue(dict(old, click_basis="link", comparison_basis=CREATIVE["comparison_basis"]), invalid=True)
        for change in (dict(click_basis=""), dict(click_basis="all"), dict(comparison_basis="overlapping"),
                       dict(comparison_basis=None), dict(clicks_7d=10001), dict(clicks_prior_7d=10001)):
            self.fatigue(dict(CREATIVE, **change), invalid=True)
        self.fatigue([CREATIVE, dict(CREATIVE, creative_id="cr_2", click_basis="link")], invalid=True)
        self.fatigue([CREATIVE, CREATIVE], invalid=True)
        for key in ("ad_type", "event", "attribution"):
            self.fatigue([dict(CREATIVE, **{key: "a"}), dict(CREATIVE, creative_id="other", **{key: "b"})], invalid=True)
        self.fatigue(CREATIVE, "--min-impressions", "0", invalid=True)
        self.invoke("fatigue", CREATIVE, invalid=True)
        self.invoke("mer", dict(CONTEXT, spend=100, revenue=200, new_revenue=100, margin=.5,
                                fixed_cost=0, attributed={"social": 200}), "--min-spend", "100", invalid=True)

    def test_fatigue_gates_both_windows_and_each_rate(self):
        changes = [dict(impressions_prior_7d=999), dict(impressions_7d=999), dict(spend_prior_7d=1),
                   dict(spend_7d=1), dict(frequency_prior_7d=0), dict(frequency_7d=0),
                   dict(clicks_prior_7d=9, clicks_7d=0, conversions_7d=9),
                   dict(clicks_prior_7d=0, conversions_prior_7d=9, conversions_7d=10)]
        rows = [dict(CREATIVE, creative_id=str(i), **change) for i, change in enumerate(changes)]
        res = self.fatigue(rows)
        self.assertEqual(res["evaluated_count"], 0)
        for item in res["creatives"]:
            self.assertIsNone(item["ctr_drop_pct"])
            self.assertIsNone(item["cpa_increase_pct"])
            self.assertIsNone(item["fatigued_candidate"])
        cpa_only = dict(CREATIVE, clicks_prior_7d=0, conversions_7d=10, click_basis="link")
        self.assertEqual(self.fatigue(cpa_only)["fatigued_candidates"][0]["signals"],
                         ["frequency_rising", "cpa_spike"])

    def test_partial_rates_cannot_exclude_fatigue_with_rising_frequency(self):
        rows = [dict(CREATIVE, clicks_7d=200, conversions_7d=9),
                dict(CREATIVE, creative_id="other", clicks_prior_7d=9, conversions_7d=20)]
        result = self.fatigue(rows)
        self.assertEqual(result["evaluated_count"], 0)
        self.assertEqual([row["fatigued_candidate"] for row in result["creatives"]], [None, None])

    def test_fatigue_inclusive_thresholds(self):
        row = dict(CREATIVE, impressions_prior_7d=3000, impressions_7d=3000,
                   clicks_prior_7d=10, clicks_7d=8, conversions_prior_7d=15, conversions_7d=12)
        result = self.fatigue(row, "--min-impressions", "3000")
        self.assertEqual(result["fatigued_candidates"][0]["signals"], ["frequency_rising", "ctr_decay", "cpa_spike"])
        higher = self.fatigue(row, "--ctr-drop-pct", "21", "--cpa-spike-pct", "26")
        self.assertIs(higher["creatives"][0]["fatigued_candidate"], False)

    def test_zero_conversions_with_spend_is_not_a_cpa_spike(self):
        row = dict(CREATIVE, conversions_7d=0, clicks_7d=200)
        item = self.fatigue(row)["creatives"][0]
        self.assertTrue(item["zero_conversions_with_spend"])
        self.assertIsNone(item["cpa_7d"])
        self.assertIsNone(item["cpa_increase_pct"])
        self.assertNotIn("cpa_spike", item["signals"])
        self.assertIsNone(item["fatigued_candidate"])
        small = self.fatigue(dict(row, spend_7d=1))["creatives"][0]
        self.assertTrue(small["zero_conversions_with_spend"])
        self.assertIsNone(small["fatigued_candidate"])
        self.assertFalse(self.fatigue(dict(row, spend_7d=0))["creatives"][0]["zero_conversions_with_spend"])

    def test_concentration_requires_known_funded_concepts(self):
        rows = [dict(CREATIVE, creative_id=c, concept_id=c, spend_7d=spend)
                for c, spend in zip("abc", (500000, 300000, 200000))]
        diversity = self.fatigue(rows)["concept_diversity"]
        self.assertEqual(diversity["top_2_concept_spend_share_pct"], "80.0")
        self.assertTrue(diversity["concentration_warning"])
        for concept in (None, " ", "UNKNOWN"):
            diversity = self.fatigue(rows + [dict(CREATIVE, concept_id=concept)])["concept_diversity"]
            self.assertEqual(diversity["unknown_concept_creative_count"], 1)
            self.assertEqual(diversity["unique_concept_count"], 3)
            self.assertIsNone(diversity["top_2_concept_spend_share_pct"])
            self.assertIsNone(diversity["concentration_warning"])
        rows[-1]["spend_7d"] = 0
        self.assertIsNone(self.fatigue(rows)["concept_diversity"]["concentration_warning"])

    def test_view_share(self):
        res = self.invoke("view-share", SPLIT)
        self.assertEqual(res["coverage"], "complete")
        self.assertEqual(res["total_conversions"], 50)
        self.assertEqual(res["view_share_pct"], "30.0")
        self.assertEqual(res["click_share_pct"], "50.0")
        self.assertEqual(res["ev_share_pct"], "20.0")
        self.assertTrue(res["sufficient_sample"])
        self.assertTrue(res["view_inflation_warning"])
        self.assertEqual(res["value_split"]["value_view_share_pct"], "30.0")
        self.invoke("view-share", dict(SPLIT, total_conversions=40), invalid=True)
        self.invoke("view-share", dict(SPLIT, total_value=1000), invalid=True)
        self.invoke("view-share", dict(SPLIT, attribution_basis="maybe"), invalid=True)
        self.invoke("cohort", dict(CONTEXT, customers=10, spend=100, margin=.5, d1=50, d30=100, d60=150, d90=200),
                    "--threshold-pct", "30", invalid=True)

    def test_unknown_ev_is_not_zero(self):
        row = dict(CONTEXT, conv_1d_view=15, conv_7d_click=25)
        old = self.invoke("view-share", row)
        self.assertIsNone(old["conv_1d_ev"])
        self.assertIsNone(old["total_conversions"])
        self.assertIsNone(old["view_share_pct"])
        self.assertIsNone(old["view_inflation_warning"])
        row.update(attribution_basis="disjoint", total_conversions=40, value_1d_view=15,
                   value_7d_click=25, value_1d_ev="", total_value=40)
        partial = self.invoke("view-share", row)
        self.assertEqual(partial["coverage"], "missing_component")
        self.assertIsNone(partial["view_share_pct"])
        self.assertIsNone(partial["unattributed_or_other_conversions"])
        self.assertIsNone(partial["value_split"]["value_1d_ev"])
        self.assertIsNone(partial["value_split"]["value_view_share_pct"])
        row["conv_1d_ev"] = 0
        observed = self.invoke("view-share", row)
        self.assertEqual(observed["view_share_pct"], "37.500")
        self.assertEqual(observed["ev_share_pct"], "0")
        self.assertEqual(observed["value_split"]["coverage"], "missing_component")
        self.assertEqual(self.invoke("view-share", dict(row, value_1d_ev=0))["value_split"]["value_ev_share_pct"], "0")

    def test_view_share_requires_basis_totals_and_sample(self):
        for basis in (None, "overlapping"):
            self.invoke("view-share", dict(SPLIT, attribution_basis=basis, conv_1d_view=400, total_conversions=40), invalid=True)
            self.invoke("view-share", dict(SPLIT, attribution_basis=basis, value_1d_ev=5000001), invalid=True)
            res = self.invoke("view-share", dict(SPLIT, attribution_basis=basis, total_conversions=40))
            self.assertEqual(res["coverage"], "unverified_split")
            self.assertIsNone(res["view_share_pct"])
            self.assertIsNone(res["value_split"]["value_view_share_pct"])
            self.assertIsNone(res["view_inflation_warning"])
        res = self.invoke("view-share", dict(SPLIT, total_conversions=None, total_value=None))
        self.assertEqual(res["coverage"], "missing_total")
        self.assertIsNone(res["total_conversions"])
        self.assertIsNone(res["value_split"]["total_value"])
        self.assertIsNone(res["view_inflation_warning"])
        residual = self.invoke("view-share", dict(SPLIT, total_conversions=60))
        self.assertEqual(residual["coverage"], "residual")
        self.assertEqual(residual["unattributed_or_other_conversions"], 10)
        self.assertIsNone(residual["view_inflation_warning"])
        small = dict(CONTEXT, attribution_basis="disjoint", conv_1d_view=8, conv_7d_click=2,
                     conv_1d_ev=0, total_conversions=10)
        res = self.invoke("view-share", small)
        self.assertFalse(res["sufficient_sample"])
        self.assertIsNone(res["view_inflation_warning"])
        zero = dict(small, conv_1d_view=0, conv_7d_click=0, total_conversions=0)
        self.assertIsNone(self.invoke("view-share", zero)["view_share_pct"])


if __name__ == "__main__":
    unittest.main()
