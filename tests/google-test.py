"""Offline CLI contracts for the Google validator/planner."""

import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


CLI = Path(__file__).resolve().parents[1] / "bin/dotads-google"


def valid_manifest():
    return {
        "schema_version": 1,
        "customer": {
            "customer_id": "1234567890",
            "login_customer_id": "9876543210",
            "currency_code": "IDR",
            "time_zone": "Asia/Jakarta",
        },
        "measurement": {
            "consent_mode_v2": {"ad_user_data": "GRANTED", "ad_personalization": "DENIED"},
            "conversion_actions": [{"name": "Purchase", "category": "PURCHASE", "primary": True}],
        },
        "campaign": {
            "name": "Offline search validation",
            "channel": "SEARCH",
            "status": "PAUSED",
            "budget": {"amount_micros": 100_000_000},
            "bidding": {"strategy": "MANUAL_CPC"},
        },
        "ad_groups": [{
            "name": "Exact terms",
            "cpc_bid_micros": 2_000_000,
            "keywords": [{"text": "sepatu kerja", "match_type": "EXACT"}],
            "ads": [{
                "final_urls": ["https://example.invalid/products"],
                "headlines": ["Sepatu Kerja"],
                "descriptions": ["Katalog sintetis untuk validasi."],
            }],
        }],
    }


class GoogleCliTests(unittest.TestCase):
    def invoke(self, *args, data=None):
        with tempfile.TemporaryDirectory() as directory:
            command = [str(CLI), *args]
            fixture = None
            if data is not None:
                fixture = Path(directory) / "campaign.json"
                fixture.write_text(json.dumps(data))
                command = [str(CLI), args[0], str(fixture), *args[1:]]
            result = subprocess.run(command, cwd=directory, capture_output=True, text=True, timeout=15,
                                    env={"PATH": os.environ["PATH"], "HOME": directory})
            if data is not None:
                self.assertEqual(list(Path(directory).iterdir()), [fixture])
            return result

    def assert_invalid(self, manifest, text):
        result = self.invoke("validate", data=manifest)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(text, result.stderr)
        self.assertNotIn("Traceback", result.stderr)

    def test_valid_manifest_and_plan_are_validate_only(self):
        result = self.invoke("validate", data=valid_manifest())
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Validation PASSED", result.stdout)
        plan_result = self.invoke("plan", data=valid_manifest())
        self.assertEqual(plan_result.returncode, 0, plan_result.stderr)
        plan = json.loads(plan_result.stdout)
        self.assertTrue(plan["dry_run"])
        self.assertTrue(plan["validate_only"])
        self.assertEqual(plan["mutations_executed"], 0)
        self.assertEqual(plan["network_requests"], 0)
        services = [operation["service"] for operation in plan["operations"]]
        self.assertLess(services.index("CampaignBudgetService"), services.index("CampaignService"))
        self.assertLess(services.index("CampaignService"), services.index("AdGroupService"))
        self.assertEqual(plan["operations"][1]["resource"]["status"], "PAUSED")

    def test_mcc_and_customer_id_isolation(self):
        manifest = valid_manifest()
        manifest["customer"]["customer_id"] = "123-456-7890"
        self.assert_invalid(manifest, "without hyphens")
        manifest = valid_manifest()
        manifest["customer"]["login_customer_id"] = manifest["customer"]["customer_id"]
        self.assert_invalid(manifest, "distinct manager account")

    def test_micro_budget_contract(self):
        for budget, expected in [
            ({"amount_micros": 100.5}, "integer number of micros"),
            ({"amount_micros": 1_000_000, "total_amount_micros": 2_000_000}, "exactly one"),
            ({"daily_budget": 100}, "major-unit/ambiguous"),
            ({"amount_micros": True}, "integer number of micros"),
            ({"amount_micros": 0}, "positive integer"),
            ({"amount_micros": -1}, "positive integer"),
        ]:
            manifest = valid_manifest()
            manifest["campaign"]["budget"] = budget
            self.assert_invalid(manifest, expected)

    def test_consent_and_conversion_prerequisites(self):
        manifest = valid_manifest()
        del manifest["measurement"]["consent_mode_v2"]
        self.assert_invalid(manifest, "consent_mode_v2 is required")
        manifest = valid_manifest()
        manifest["measurement"]["consent_mode_v2"]["ad_user_data"] = "UNKNOWN"
        self.assert_invalid(manifest, "explicitly GRANTED or DENIED")
        manifest = valid_manifest()
        manifest["measurement"]["conversion_actions"] = [
            {"name": "A", "category": "PURCHASE", "primary": True},
            {"name": "B", "category": "LEAD", "primary": True},
        ]
        self.assert_invalid(manifest, "exactly one primary")

    def test_invalid_structure_is_reported_without_crash(self):
        for mutate, expected in [
            (lambda m: m.update(customer=[]), "customer must be an object"),
            (lambda m: m.update(measurement=5), "measurement must be an object"),
            (lambda m: m.update(campaign=None), "campaign must be an object"),
            (lambda m: m["measurement"].update(consent_mode_v2="x"), "consent_mode_v2 must be an object"),
        ]:
            manifest = valid_manifest()
            mutate(manifest)
            self.assert_invalid(manifest, expected)
        broken = valid_manifest()
        del broken["customer"]
        result = self.invoke("diagnose", "--json", data=broken)
        self.assertEqual(result.returncode, 1)
        output = json.loads(result.stdout)
        self.assertFalse(output["valid"])
        self.assertTrue(any("customer" in error for error in output["errors"]))
        self.assertIsNone(output["account_access_boundary"]["customer_id"])
        broken = valid_manifest()
        del broken["ad_groups"]
        result = self.invoke("diagnose", "--json", data=broken)
        self.assertEqual(result.returncode, 1)
        self.assertEqual(json.loads(result.stdout)["inventory"], {"campaigns": 1, "ad_groups": 0, "keywords": 0, "ads": 0})

    def test_url_duplicate_and_plan_safety(self):
        manifest = valid_manifest()
        manifest["ad_groups"][0]["ads"][0]["final_urls"] = ["http://example.invalid/"]
        self.assert_invalid(manifest, "HTTPS")
        manifest = valid_manifest()
        manifest["ad_groups"][0]["keywords"].append({"text": "SEPATU KERJA", "match_type": "PHRASE"})
        self.assert_invalid(manifest, "duplicates keyword")
        result = self.invoke("plan", "--apply", data=valid_manifest())
        self.assertEqual(result.returncode, 2)
        self.assertIn("never mutate", result.stderr)

    def test_diagnose_and_doctor_are_offline(self):
        result = self.invoke("diagnose", "--json", data=valid_manifest())
        self.assertEqual(result.returncode, 0, result.stderr)
        output = json.loads(result.stdout)
        self.assertTrue(output["read_only"])
        self.assertEqual(output["network_requests"], 0)
        self.assertEqual(output["mutations_executed"], 0)
        self.assertEqual(len(output["read_only_queries"]), 3)
        doctor = self.invoke("doctor", "--json")
        self.assertEqual(doctor.returncode, 0)
        self.assertFalse(json.loads(doctor.stdout)["credentials_read"])
        unknown = self.invoke("unknown")
        self.assertEqual(unknown.returncode, 2)


if __name__ == "__main__":
    unittest.main()
