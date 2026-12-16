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


class AnalystTests(unittest.TestCase):
    def invoke(self, name, data, *args, invalid=False):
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
            self.assertEqual(output["context"], CONTEXT)
            self.assertTrue(output["limit"])
            return output

    def test_mer(self):
        row = dict(CONTEXT, spend=100, revenue=400, new_revenue=150, margin=.4,
                   fixed_cost=20, attributed={"search": 200, "social": 250})
        r = self.invoke("mer", row)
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
        groups = self.invoke("breakdown", csv, "--by", "region")["groups"]
        self.assertEqual(groups["A, B"]["roas"], "2")
        self.assertEqual(groups["C"]["zero_revenue_spend"], "25")
        self.assertIsNone(groups["D"]["roas"])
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


if __name__ == "__main__":
    unittest.main()
