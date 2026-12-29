#!/usr/bin/env python3
"""Offline contract tests: actual installed SDK, substituted HTTP, no credentials.

Run with the Python beside `meta`, e.g.:
~/.local/share/pipx/venvs/meta-ads/bin/python tests/_dotads-meta-provider-test.py
"""

import copy
import builtins
import importlib.metadata
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

from facebook_business.api import FacebookAdsApi
from facebook_business.session import FacebookSession
from requests.exceptions import Timeout


ROOT = Path(__file__).resolve().parent.parent
NODE_BIN = shutil.which("node")
SPEC = importlib.util.spec_from_file_location("dotads_provider", ROOT / "bin" / "_dotads-meta-provider.py")
provider = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(provider)
SDK_VERSION = importlib.metadata.version("facebook-business")
TOKEN = "synthetic-offline-token-DO-NOT-USE"
ACCOUNT = {"id": "act_123", "account_id": "123", "name": "Fixture Account", "currency": "IDR",
           "timezone_name": "Asia/Jakarta", "account_status": 1}
REQUEST = {"operation": "collect", "account_id": "act_123", "since": "2026-09-01", "until": "2026-09-30"}


def insight(level="ad", **values):
    row = {"account_id": "123", "account_currency": "IDR", "date_start": "2026-09-01",
           "date_stop": "2026-09-30", "spend": "123.45", "impressions": "42"}
    for entity, identity in (("campaign", "10"), ("adset", "20"), ("ad", "30")):
        if provider.LEVELS.index(entity) <= provider.LEVELS.index(level):
            row[entity + "_id"] = identity
    return {**row, **values}


class HTTPResponse:
    def __init__(self, body, status=200):
        self.text = body if isinstance(body, str) else json.dumps(body)
        self.status_code = status
        self.headers = {"Content-Type": "application/json"}


class Transport:
    def __init__(self, routes):
        self.routes = {key: list(value) for key, value in routes.items()}
        self.calls = []

    def __call__(self, method, url, **kwargs):
        self.calls.append({"method": method, "url": url, **copy.deepcopy(kwargs)})
        if method != "GET" or urlsplit(url).netloc != "graph.facebook.com":
            raise AssertionError("Provider attempted an unexpected transport target or mutation")
        parts = urlsplit(url).path.strip("/").split("/")
        key = "/".join(parts[1:])
        if key not in self.routes or not self.routes[key]:
            raise AssertionError("Unexpected fixture request")
        response = self.routes[key].pop(0)
        if isinstance(response, Exception):
            raise response
        return response if isinstance(response, HTTPResponse) else HTTPResponse(response)


def base_routes():
    return {"act_123": [ACCOUNT], "act_123/campaigns": [{"data": [{"id": "10", "account_id": "123"}]}],
            "act_123/adsets": [{"data": [{"id": "20", "account_id": "123", "campaign_id": "10"}]}],
            "act_123/ads": [{"data": [{"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20",
                                        "creative": {"id": "40"}}]}],
            "act_123/adcreatives": [{"data": [{"id": "40", "account_id": "123"}]}],
            "act_123/insights": [{"data": [insight(level)]} for level in provider.LEVELS]}


class ProviderTests(unittest.TestCase):
    def setUp(self):
        # No inherited credential can reach a test. Both network escape paths fail.
        self.environment = patch.dict(os.environ, {}, clear=True)
        self.environment.start()
        self.network = patch.object(socket.socket, "connect", side_effect=AssertionError("Real network forbidden"))
        self.blocked_network = self.network.start()
        self.http = patch("requests.sessions.Session.request", side_effect=AssertionError("Uncontrolled HTTP forbidden"))
        self.blocked_http = self.http.start()
        self.addCleanup(self.environment.stop)
        self.addCleanup(self.network.stop)
        self.addCleanup(self.http.stop)

    def tearDown(self):
        self.assertEqual(self.blocked_network.call_count, 0, "A real socket was attempted")
        self.assertEqual(self.blocked_http.call_count, 0, "HTTP escaped the controlled SDK session")

    def collect(self, routes=None, request=None):
        self.transport = Transport(base_routes() if routes is None else routes)
        self.api = FacebookAdsApi(FacebookSession(access_token=TOKEN, timeout=provider.TIMEOUT))
        self.delays = []
        with patch.object(self.api._session.requests, "request", side_effect=self.transport):
            return provider.run(REQUEST if request is None else request, api=self.api,
                                sdk_version=SDK_VERSION, sleep=self.delays.append)

    def insights(self, pages, **params):
        return self.collect({"act_123": [ACCOUNT], "act_123/insights": pages},
                            {**REQUEST, "operation": "insights", "levels": ["ad"], **params})

    def test_validation_precedes_sdk_and_credentials(self):
        invalid = [None, [], {}, {"operation": "unknown"}, {"operation": "accounts", "account_id": "act_123"},
                   {**REQUEST, "access_token": TOKEN}, {**REQUEST, "account_id": "123"},
                   {**REQUEST, "account_id": "act_123/ads"}, {**REQUEST, "account_id": "act_0"},
                   {**REQUEST, "since": "2026-02-30"}, {**REQUEST, "since": "2026-9-01"},
                   {**REQUEST, "until": "2026-08-01"}, {**REQUEST, "date_preset": "last_7d"},
                   {**REQUEST, "operation": "insights", "date_preset": "last_7d"},
                   {**REQUEST, "levels": []}, {**REQUEST, "levels": ["ad", "ad"]},
                   {**REQUEST, "levels": ["creative"]}, {**REQUEST, "levels": [{}]},
                   {**REQUEST, "breakdowns": ["made_up"]}, {**REQUEST, "breakdowns": ["country", "country"]},
                   {**REQUEST, "max_pages": True}, {**REQUEST, "max_pages": 0}, {**REQUEST, "max_pages": 1001},
                   {**REQUEST, "attribution": {"made_up": True}},
                   {**REQUEST, "attribution": {"use_account_attribution_setting": "true"}},
                   {**REQUEST, "attribution": {"action_attribution_windows": ["7d_view"]}},
                   {**REQUEST, "attribution": {"action_attribution_windows": ["7d_click"], "use_unified_attribution_setting": True}},
                   {**REQUEST, "attribution": {"use_account_attribution_setting": True, "use_unified_attribution_setting": True}},
                   {**REQUEST, "action_report_time": "made_up"}]
        with patch.object(provider, "create_api") as factory:
            for request in invalid:
                with self.subTest(request=request), self.assertRaises(provider.ProviderError) as caught:
                    provider.run(request)
                self.assertEqual(caught.exception.detail["code"], "INVALID_REQUEST")
            factory.assert_not_called()

    def test_real_sdk_is_configured_without_performing_http(self):
        with patch.dict(os.environ, {"ACCESS_TOKEN": TOKEN}):
            api, version = provider.create_api()
        self.assertEqual(version, SDK_VERSION)
        self.assertEqual(api._api_version, FacebookAdsApi.API_VERSION)
        self.assertEqual(api._session.timeout, (10, 60))
        self.assertFalse(api._enable_debug_logger)
        self.assertEqual(api._num_requests_attempted, 0)

    def test_declared_fields_filters_and_parameters_exist_in_installed_sdk(self):
        from facebook_business.adobjects.adaccount import AdAccount
        from facebook_business.adobjects.adcreative import AdCreative
        from facebook_business.adobjects.ad import Ad
        from facebook_business.adobjects.adset import AdSet
        from facebook_business.adobjects.campaign import Campaign
        from facebook_business.adobjects.adsinsights import AdsInsights
        fields = [(AdAccount, provider.ACCOUNT_FIELDS), (AdsInsights, provider.INSIGHT_FIELDS)]
        objects = {"campaigns": Campaign, "adsets": AdSet, "ads": Ad, "creatives": AdCreative}
        fields += [(objects[resource], names) for resource, names in provider.RESOURCE_FIELDS.items()]
        for model, names in fields:
            self.assertTrue({field.split("{", 1)[0] for field in names}.issubset(set(vars(model.Field).values())))
        for resource, statuses in provider.RESOURCE_STATUSES.items():
            self.assertTrue(set(statuses).issubset(set(vars(objects[resource].EffectiveStatus).values())))
        self.assertTrue(provider.ATTRIBUTION_WINDOWS.issubset(set(vars(AdsInsights.ActionAttributionWindows).values())))
        self.assertTrue(provider.DATE_PRESETS.issubset(set(vars(AdsInsights.DatePreset).values())))
        self.assertTrue(provider.BREAKDOWNS.issubset(set(vars(AdsInsights.Breakdowns).values())))

    def test_business_discovery_and_bound_name_refresh(self):
        first, second = {"id": "123", "name": "BM One"}, {"id": "456", "name": "Two"}
        result = self.collect({"me/businesses": [
            {"data": [{**first, "secret_extra": TOKEN}], "paging": {"next": "unused", "cursors": {"after": "cursor"}}},
            {"data": [second]}]}, {"operation": "businesses"})
        self.assertEqual(result["businesses"], [first, second])
        self.assertTrue(result["coverage"]["pagination_exhausted"])
        self.assertEqual(self.transport.calls[1]["params"]["after"], "cursor")
        self.assertTrue(all(call["url"].endswith("/me/businesses") for call in self.transport.calls))
        bad = self.collect({"me/businesses": [{"data": [first, first, {"id": "789"}]}]}, {"operation": "businesses"})
        self.assertEqual(bad["coverage"]["status"], "partial")
        req = {"operation": "business", "business_id": "123"}
        self.assertEqual(self.collect({"123": [{**first, "private": TOKEN}]}, req)["businesses"], [first])
        with self.assertRaises(provider.ProviderError):
            self.collect({"123": [second]}, req)
        for invalid in ({**req, "business_id": "me/accounts"}, {**req, "fields": ["email"]},
                        {"operation": "businesses", "business_id": "123"}):
            with self.assertRaises(provider.ProviderError):
                provider.plan(invalid)

    def test_research_membership_uses_both_business_edges_not_token_visibility(self):
        req = {"operation": "business_accounts", "business_id": "12"}
        other = {**ACCOUNT, "id": "act_456", "account_id": "456", "account_status": 2}
        routes = {"12/owned_ad_accounts": [{"data": [ACCOUNT]}],
                  "12/client_ad_accounts": [{"data": [other]}]}
        result = self.collect(routes, req)
        self.assertTrue(result["complete"])
        self.assertEqual(result["accounts"][1], {"id": "act_456", "status": 2,
                                                 "relationship": "client_ad_accounts"})
        self.assertNotIn("name", result["accounts"][0])
        with self.assertRaises(provider.ProviderError):
            provider.validate({**req, "business_id": "me"})
        with self.assertRaises(provider.ProviderError):
            self.collect({"12/owned_ad_accounts": [{"data": [ACCOUNT, ACCOUNT]}]}, req)

    def test_research_membership_keeps_denial_and_throttle(self):
        for code, status in [(200, 403), (17, 429)]:
            denied = HTTPResponse({"error": {"code": code, "message": TOKEN}}, status)
            with self.assertRaises(provider.ProviderError) as caught:
                self.collect({"12/owned_ad_accounts": [denied]},
                             {"operation": "business_accounts", "business_id": "12"})
            detail = caught.exception.detail
            self.assertEqual(detail["rate_limited"], status == 429)
            if status == 403:
                self.assertEqual((detail["api_code"], detail["http_status"]), (200, 403))
            self.assertNotIn(TOKEN, json.dumps(detail))

    def test_accounts_paginate_using_cursor_without_following_next_url(self):
        other = {**ACCOUNT, "id": "act_456", "account_id": "456"}
        result = self.collect({"me/adaccounts": [
            {"data": [ACCOUNT], "paging": {"next": "https://evil.invalid/?access_token=" + TOKEN, "cursors": {"after": "cursor-a"}}},
            {"data": [other], "paging": {"cursors": {"after": "last-cursor"}}}]}, {"operation": "accounts"})
        self.assertEqual([row["id"] for row in result["accounts"]], ["act_123", "act_456"])
        self.assertEqual(result["coverage"], {"status": "complete", "pagination_exhausted": True})
        self.assertEqual(self.transport.calls[1]["params"]["after"], "cursor-a")
        self.assertTrue(all(call["url"].endswith("/me/adaccounts") for call in self.transport.calls))
        self.assertNotIn(TOKEN, json.dumps(result))

    def test_accounts_empty_success_and_denial_are_distinct(self):
        result = self.collect({"me/adaccounts": [{"data": []}]}, {"operation": "accounts"})
        self.assertEqual(result["coverage"]["status"], "complete")
        self.assertEqual(result["accounts"], [])
        denied = {"error": {"code": 190, "message": "secret " + TOKEN, "error_subcode": 463}}
        result = self.collect({"me/adaccounts": [HTTPResponse(denied, 400)]}, {"operation": "accounts"})
        self.assertEqual(result["coverage"], {"status": "unavailable", "pagination_exhausted": False})
        self.assertEqual(result["errors"][0]["api_code"], 190)
        self.assertNotIn(TOKEN, json.dumps(result))

    def test_collect_requires_all_resources_and_preserves_all_requested_levels(self):
        result = self.collect()
        self.assertEqual(result["schema_version"], 1)
        self.assertEqual(set(result["resources"]), set(provider.RESOURCE_FIELDS))
        self.assertTrue(all(resource["status"] == "complete" for resource in result["resources"].values()))
        self.assertEqual([row["query"]["level"] for row in result["insights"]], list(provider.LEVELS))
        self.assertTrue(all(row["coverage"]["status"] == "complete" for row in result["insights"]))
        self.assertEqual(result["source"]["sdk_version"], SDK_VERSION)
        self.assertEqual(result["source"]["api_version"], self.api._api_version)
        self.assertIsNone(result["source"]["effective_api_version"])
        self.assertLessEqual(result["source"]["started_at"], result["source"]["finished_at"])
        self.assertNotIn("actions", result["insights"][0]["rows"][0])
        self.assertEqual(len(self.transport.calls), 9)

    def test_insights_uses_explicit_grain_dates_breakdowns_and_attribution(self):
        policy = {"action_attribution_windows": ["7d_click", "1d_view"]}
        result = self.insights([{"data": [insight(country="ID")]}], breakdowns=["country"],
                               attribution=policy, action_report_time="impression")
        query = result["insights"][0]["query"]
        wire = self.transport.calls[-1]["params"]
        self.assertEqual(wire["level"], "ad")
        self.assertEqual(json.loads(wire["time_range"]), {"since": REQUEST["since"], "until": REQUEST["until"]})
        self.assertEqual(json.loads(wire["action_attribution_windows"]), ["7d_click", "1d_view"])
        self.assertEqual(json.loads(wire["breakdowns"]), ["country"])
        self.assertEqual(wire["time_increment"], "all_days")
        self.assertEqual(wire["action_report_time"], "impression")
        self.assertIn("ad_id", json.loads(wire["fields"]))
        self.assertEqual(query["attribution"], policy)
        self.assertEqual(result["resources"], {})

    def test_date_preset_is_preserved_without_inventing_absolute_dates(self):
        request = {"operation": "insights", "account_id": "act_123", "date_preset": "last_7d", "levels": ["ad"],
                   "attribution": {"use_unified_attribution_setting": True}}
        result = self.collect({"act_123": [ACCOUNT], "act_123/insights": [{"data": []}]}, request)
        query, wire = result["insights"][0]["query"], self.transport.calls[-1]["params"]
        self.assertIsNone(query["since"])
        self.assertIsNone(query["until"])
        self.assertEqual(query["date_preset"], "last_7d")
        self.assertEqual(wire["date_preset"], "last_7d")
        self.assertNotIn("time_range", wire)
        self.assertEqual(wire["use_unified_attribution_setting"], "true")

    def test_account_identity_and_context_fail_before_inventory(self):
        invalid = [{**ACCOUNT, "id": "act_456", "account_id": "456"}, {**ACCOUNT, "account_id": "456"},
                   {**ACCOUNT, "currency": None}, {**ACCOUNT, "timezone_name": ""}]
        for account in invalid:
            with self.subTest(account=account), self.assertRaises(provider.ProviderError):
                self.collect({"act_123": [account]})
            self.assertEqual(len(self.transport.calls), 1)

    def test_missing_optional_account_name_uses_verified_account_id(self):
        routes = base_routes()
        routes["act_123"] = [{key: value for key, value in ACCOUNT.items() if key != "name"}]
        result = self.collect(routes)
        self.assertEqual(result["account"]["name"], "act_123")
        self.assertTrue(all(item["coverage"]["status"] == "complete" for item in result["insights"]))

    def test_supported_outbound_and_video_metrics_are_preserved_without_invented_aliases(self):
        result = self.insights([{"data": [insight(outbound_clicks=[{"action_type": "outbound_click", "value": "3"}],
            video_thruplay_watched_actions=[{"action_type": "video_view", "value": "7"}])]}])["insights"][0]
        self.assertIn("outbound_clicks", result["query"]["fields"])
        self.assertIn("video_thruplay_watched_actions", result["query"]["fields"])
        self.assertNotIn("video_3_sec_watched_actions", result["query"]["fields"])
        self.assertEqual(result["rows"][0]["outbound_clicks"][0]["value"], "3")
        self.assertEqual(result["rows"][0]["video_thruplay_watched_actions"][0]["value"], "7")

    def test_cpas_v1_profile_adds_segment_fields_only_when_opted_in(self):
        legacy = provider.plan(REQUEST)
        self.assertNotIn("metric_profile", legacy["request"])
        self.assertNotIn("metric_profile", legacy["scope"])
        self.assertEqual(provider.plan({**REQUEST, "metric_profile": "legacy"}), legacy, "explicit legacy is byte-identical")
        cpas = provider.plan({**REQUEST, "metric_profile": "cpas_v1"})
        self.assertEqual(cpas["scope"]["metric_profile"], "cpas_v1")
        self.assertNotEqual(cpas["scope"], legacy["scope"])
        with self.assertRaises(provider.ProviderError):
            provider.plan({**REQUEST, "metric_profile": "cpas_v2"})
        segment = [{"action_type": "purchase", "value": "3"}]
        result = self.insights([{"data": [insight(catalog_segment_actions=segment, catalog_segment_value=[{"action_type": "purchase", "value": "450"}])]}],
                               metric_profile="cpas_v1")
        fields = result["insights"][0]["query"]["fields"]
        for name in provider.METRIC_PROFILES["cpas_v1"]:
            self.assertIn(name, fields)
        self.assertFalse(any(name.startswith("converted_product") for name in fields), "product reporting stays a separate capability")
        self.assertEqual(result["insights"][0]["rows"][0]["catalog_segment_actions"], segment)
        plain = self.insights([{"data": [insight()]}])["insights"][0]["query"]["fields"]
        self.assertFalse(any(name.startswith("catalog_segment") for name in plain))

    def test_cpas_inventory_fields_are_opt_in_and_legacy_stays_exact(self):
        # The default inventory request (and therefore its scope hash and query IDs) must stay the one shipped
        # in 6e38288; the CPAS-only inventory fields are added only with metric_profile cpas_v1.
        legacy_fields = {
            "campaigns": ("id", "account_id", "name", "objective", "status", "configured_status", "effective_status",
                          "daily_budget", "lifetime_budget", "created_time", "updated_time"),
            "adsets": ("id", "account_id", "campaign_id", "name", "status", "configured_status", "effective_status",
                       "daily_budget", "lifetime_budget", "optimization_goal", "billing_event", "promoted_object",
                       "targeting", "start_time", "end_time", "attribution_spec", "is_dynamic_creative",
                       "created_time", "updated_time"),
            "creatives": ("id", "account_id", "name", "status", "title", "body", "object_type", "object_story_id",
                          "effective_object_story_id", "object_story_spec", "asset_feed_spec", "image_hash", "image_url",
                          "thumbnail_url", "video_id", "link_url", "object_url", "object_store_url", "template_url",
                          "url_tags", "call_to_action_type", "product_set_id", "instagram_permalink_url",
                          "effective_instagram_media_id", "degrees_of_freedom_spec"),
        }
        plan = provider.plan(REQUEST)
        for resource, names in legacy_fields.items():
            self.assertEqual(tuple(plan["scope"]["inventory_fields"][resource]), names, resource)
        cpas = provider.plan({**REQUEST, "metric_profile": "cpas_v1"})
        added = {"campaigns": {"bid_strategy", "smart_promotion_type", "promoted_object", "spend_cap"},
                 "adsets": {"bid_strategy", "bid_amount", "bid_constraints", "destination_type", "learning_stage_info", "issues_info"},
                 "creatives": {"template_url_spec", "applink_treatment"}}
        for resource, names in added.items():
            fields = set(cpas["scope"]["inventory_fields"][resource])
            self.assertTrue(names <= fields, resource)
            self.assertTrue(fields >= set(legacy_fields[resource]), resource)
            self.assertFalse(names & set(plan["scope"]["inventory_fields"][resource]), resource)
        self.assertEqual(provider.plan({**REQUEST, "metric_profile": "legacy"}), plan)

    def test_bad_rows_do_not_discard_valid_partial_rows_or_other_resources(self):
        routes = base_routes()
        routes["act_123/campaigns"] = [{"data": [{"id": "10", "account_id": "123"}, {"id": "11", "account_id": "456"}]}]
        routes["act_123/adcreatives"] = [HTTPResponse({"error": {"code": 200, "message": TOKEN}}, 400)] * 2
        result = self.collect(routes)
        campaign = result["resources"]["campaigns"]
        self.assertEqual(campaign["status"], "partial")
        self.assertTrue(campaign["pagination_exhausted"])
        self.assertEqual([row["id"] for row in campaign["rows"]], ["10"])
        self.assertEqual(result["resources"]["creatives"]["status"], "unavailable")
        self.assertEqual(result["resources"]["ads"]["status"], "complete")
        self.assertEqual(result["insights"][0]["coverage"]["status"], "complete")

    def test_inventory_declares_status_scope_and_optional_field_fallback_stays_partial(self):
        routes = base_routes()
        routes["act_123/adsets"] = [HTTPResponse({"error": {"code": 100, "message": TOKEN}}, 400),
                                   {"data": [{"id": "20", "account_id": "123", "campaign_id": "10"}]}]
        result = self.collect(routes)
        self.assertEqual(result["scope"]["collection_contract_version"], 1)
        for resource in ("campaigns", "adsets", "ads"):
            self.assertIn("ARCHIVED", result["resources"][resource]["query"]["effective_status"])
            self.assertNotIn("DELETED", result["resources"][resource]["query"]["effective_status"])
            self.assertEqual(result["resources"][resource]["query"]["excluded_statuses"], ["DELETED"])
            self.assertEqual(result["scope"]["inventory_filters"][resource]["effective_status"],
                             result["resources"][resource]["query"]["effective_status"])
        adsets = result["resources"]["adsets"]
        self.assertEqual(result["scope"]["inventory_fields"]["adsets"], adsets["query"]["fields"])
        self.assertEqual(result["scope"]["required_inventory_fields"]["adsets"], adsets["query"]["fetched_fields"])
        self.assertEqual(adsets["status"], "partial")
        self.assertEqual(len(adsets["rows"]), 1)
        self.assertEqual(adsets["errors"][0]["api_code"], 100)
        self.assertIn("targeting", adsets["query"]["fields"])
        self.assertEqual(adsets["query"]["fetched_fields"], ["id", "account_id", "campaign_id"])
        self.assertEqual(adsets["observed_fields"], ["account_id", "campaign_id", "id"])
        self.assertTrue(adsets["pagination_exhausted"])

    def test_full_creative_fields_use_bounded_smaller_pages_without_discarding_rows(self):
        routes = base_routes()
        routes["act_123/adcreatives"] = [
            {"data": [{"id": "40", "account_id": "123", "body": "First creative"}],
             "paging": {"next": "https://graph.facebook.com/ignored", "cursors": {"after": "creative-next"}}},
            {"data": [{"id": "41", "account_id": "123", "body": "Second creative"}]}]
        result = self.collect(routes)
        creative = result["resources"]["creatives"]
        calls = [call for call in self.transport.calls if urlsplit(call["url"]).path.endswith("/adcreatives")]
        self.assertEqual(len(calls), 2)
        self.assertTrue(all(call["params"]["limit"] == 25 for call in calls))
        self.assertEqual(calls[1]["params"]["after"], "creative-next")
        self.assertEqual(creative["query"]["limit"], 25)
        self.assertEqual(creative["query"]["fields"], list(provider.RESOURCE_FIELDS["creatives"]))
        self.assertEqual(creative["status"], "complete")
        self.assertTrue(creative["pagination_exhausted"])
        self.assertEqual([row["id"] for row in creative["rows"]], ["40", "41"])
        limited = self.collect(routes, {**REQUEST, "max_pages": 1})["resources"]["creatives"]
        self.assertEqual(limited["status"], "partial")
        self.assertFalse(limited["pagination_exhausted"])
        self.assertEqual(limited["errors"][0]["code"], "PAGE_LIMIT")

    def test_oversized_creatives_reduce_same_cursor_without_dropping_fields_or_rows(self):
        routes = base_routes()
        too_large = HTTPResponse({"error": {"code": 1, "message": f"Please reduce the amount of data {TOKEN}"}}, 500)
        routes["act_123/adcreatives"] = [
            {"data": [{"id": "40", "account_id": "123"}],
             "paging": {"next": "https://not-followed.invalid/", "cursors": {"after": "next-creative"}}},
            too_large, too_large,
            {"data": [{"id": "41", "account_id": "123"}],
             "paging": {"next": "https://not-followed.invalid/", "cursors": {"after": "last-creative"}}},
            {"data": [{"id": "42", "account_id": "123"}]}]
        result = self.collect(routes)
        creative = result["resources"]["creatives"]
        calls = [call["params"] for call in self.transport.calls if urlsplit(call["url"]).path.endswith("/adcreatives")]
        self.assertEqual([call["limit"] for call in calls], [25, 25, 10, 1, 1])
        self.assertEqual([call.get("after") for call in calls], [None, "next-creative", "next-creative", "next-creative", "last-creative"])
        self.assertTrue(all(json.loads(call["fields"]) == list(provider.RESOURCE_FIELDS["creatives"]) for call in calls))
        self.assertEqual(creative["status"], "complete")
        self.assertEqual([row["id"] for row in creative["rows"]], ["40", "41", "42"])
        self.assertEqual(creative["errors"], [])
        self.assertEqual(creative["page_size_reductions"], [
            {"page": 2, "from": 25, "to": 10, "reason": "META_REDUCE_PAYLOAD"},
            {"page": 2, "from": 10, "to": 1, "reason": "META_REDUCE_PAYLOAD"}])
        self.assertEqual(self.delays, [])
        self.assertNotIn(TOKEN, json.dumps(result))
        limited = self.collect(routes, {**REQUEST, "max_pages": 2})["resources"]["creatives"]
        self.assertEqual(limited["status"], "partial")
        self.assertEqual([row["id"] for row in limited["rows"]], ["40", "41"])
        self.assertEqual(limited["errors"][-1]["code"], "PAGE_LIMIT")

    def test_oversized_creatives_stop_at_size_one_and_keep_prior_rows(self):
        routes = base_routes()
        too_large = HTTPResponse({"error": {"code": 1, "message": "Please reduce the amount of data"}}, 500)
        routes["act_123/adcreatives"] = [
            {"data": [{"id": "40", "account_id": "123"}],
             "paging": {"next": "https://not-followed.invalid/", "cursors": {"after": "next"}}},
            too_large, too_large, too_large]
        creative = self.collect(routes)["resources"]["creatives"]
        self.assertEqual(creative["status"], "partial")
        self.assertFalse(creative["pagination_exhausted"])
        self.assertEqual([row["id"] for row in creative["rows"]], ["40"])
        self.assertEqual(creative["errors"][-1]["api_code"], 1)
        self.assertEqual(creative["errors"][-1]["attempts"], 1)
        self.assertTrue(creative["errors"][-1]["reduce_payload"])
        self.assertEqual(len(creative["page_size_reductions"]), 2)

    def test_other_creative_failures_do_not_trigger_payload_reduction(self):
        for code, status, message in [(1, 500, "Temporary error"), (100, 400, "Please reduce the amount of data")]:
            with self.subTest(code=code, status=status):
                routes = base_routes()
                failure = HTTPResponse({"error": {"code": code, "message": message}}, status)
                routes["act_123/adcreatives"] = [failure] * provider.ATTEMPTS
                creative = self.collect(routes)["resources"]["creatives"]
                self.assertEqual(creative["status"], "unavailable")
                self.assertNotIn("page_size_reductions", creative)
                calls = [call for call in self.transport.calls if urlsplit(call["url"]).path.endswith("/adcreatives")]
                self.assertTrue(all(call["params"]["limit"] == 25 for call in calls))
                self.assertEqual(len(calls), provider.ATTEMPTS if status == 500 else 2)  # Existing optional-field fallback.

    def test_payload_hint_on_other_resources_preserves_existing_retries(self):
        routes = base_routes()
        failure = HTTPResponse({"error": {"code": 1, "message": "Please reduce the amount of data"}}, 500)
        routes["act_123/campaigns"] = [failure] * provider.ATTEMPTS
        campaign = self.collect(routes)["resources"]["campaigns"]
        self.assertEqual(campaign["status"], "unavailable")
        self.assertEqual(campaign["errors"][-1]["attempts"], provider.ATTEMPTS)
        self.assertNotIn("page_size_reductions", campaign)
        calls = [call for call in self.transport.calls if urlsplit(call["url"]).path.endswith("/campaigns")]
        self.assertEqual(len(calls), provider.ATTEMPTS)
        self.assertTrue(all(call["params"]["limit"] == provider.PAGE_SIZE for call in calls))

    def test_canonical_scope_contains_full_and_required_inventory_field_contracts(self):
        planned = provider.plan(REQUEST)
        collected = self.collect()
        for resource in provider.RESOURCE_FIELDS:
            self.assertEqual(planned["scope"]["inventory_fields"][resource], collected["resources"][resource]["query"]["fields"])
            self.assertEqual(planned["scope"]["required_inventory_fields"][resource], list(provider.RESOURCE_REQUIRED_FIELDS[resource]))
            self.assertTrue(set(planned["scope"]["required_inventory_fields"][resource]).issubset(
                planned["scope"]["inventory_fields"][resource]))
        # A requested-field change must change scope even with an unchanged contract version.
        changed_fields = {**provider.RESOURCE_FIELDS, "campaigns": provider.RESOURCE_FIELDS["campaigns"] + ("buying_type",)}
        with patch.object(provider, "RESOURCE_FIELDS", changed_fields):
            changed = provider.plan(REQUEST)["scope"]
        self.assertNotEqual(planned["scope"], changed)
        self.assertEqual(planned["scope"]["collection_contract_version"], changed["collection_contract_version"])
        # Required identity changes are independently part of scope semantics.
        required = {**provider.RESOURCE_REQUIRED_FIELDS, "campaigns": ("id", "account_id", "name")}
        with patch.object(provider, "RESOURCE_REQUIRED_FIELDS", required):
            self.assertNotEqual(planned["scope"], provider.plan(REQUEST)["scope"])

    def test_insight_identity_parent_dates_currency_and_breakdown_are_required(self):
        invalid = [insight(account_id="456"), insight(ad_id=None), insight(campaign_id=None),
                   insight(adset_id="act_20"), insight(date_start="2026-08-01"), insight(date_stop="not-a-date"),
                   insight(date_start="2026-09-30", date_stop="2026-09-01"), insight(account_currency="MYR"),
                   {key: value for key, value in insight().items() if key != "ad_id"}]
        for row in invalid:
            with self.subTest(row=row):
                result = self.insights([{"data": [row, insight(ad_id="31")]}])["insights"][0]
                self.assertEqual(result["coverage"]["status"], "partial")
                self.assertEqual(len(result["rows"]), 1)
                self.assertEqual(result["rows"][0]["ad_id"], "31")
        missing_dimension = self.insights([{"data": [insight()]}], breakdowns=["country"])["insights"][0]
        self.assertEqual(missing_dimension["errors"][0]["code"], "GRAIN_MISMATCH")
        wrong_level = self.insights([{"data": [insight()]}], levels=["account"])["insights"][0]
        self.assertEqual(wrong_level["coverage"]["status"], "unavailable")

    def test_same_entity_different_breakdowns_remain_separate_and_duplicates_fail(self):
        rows = [insight(country="ID"), insight(country="MY")]
        result = self.insights([{"data": rows}], breakdowns=["country"])["insights"][0]
        self.assertEqual(result["coverage"]["status"], "complete")
        self.assertEqual(len(result["rows"]), 2)
        result = self.insights([{"data": rows + [rows[0]]}], breakdowns=["country"])["insights"][0]
        self.assertEqual(result["coverage"]["status"], "partial")
        self.assertEqual(result["errors"][0]["code"], "DUPLICATE_ROW")
        self.assertEqual(len(result["rows"]), 2)

    def test_loop_and_page_limit_preserve_partial_rows(self):
        page = {"data": [insight()], "paging": {"next": "ignored", "cursors": {"after": "same"}}}
        result = self.insights([page], max_pages=1)["insights"][0]
        self.assertEqual(result["coverage"], {"status": "partial", "pagination_exhausted": False})
        self.assertEqual(result["errors"][0]["code"], "PAGE_LIMIT")
        second = copy.deepcopy(page)
        second["data"][0]["ad_id"] = "31"
        result = self.insights([page, second])["insights"][0]
        self.assertEqual(result["errors"][0]["code"], "PAGINATION_LOOP")
        self.assertEqual(len(result["rows"]), 2)
        self.assertEqual(len(self.transport.calls), 3)

    def test_empty_success_final_cursor_and_malformed_responses(self):
        result = self.insights([{"data": [], "paging": {"cursors": {"after": "last"}}}])["insights"][0]
        self.assertEqual(result["coverage"], {"status": "complete", "pagination_exhausted": True})
        invalid = [{}, {"data": {}}, {"data": [None]}, {"data": [], "paging": []},
                   {"data": [], "paging": {"next": "ignored"}}, {"data": [], "paging": {"next": True}},
                   {"data": [], "paging": {"next": "ignored", "cursors": {"after": "bad\ncursor"}}},
                   HTTPResponse("{broken"), {"data": [insight(spend=float("nan"))]}]
        for page in invalid:
            with self.subTest(page=page):
                result = self.insights([page])["insights"][0]
                self.assertEqual(result["coverage"]["status"], "unavailable")
                self.assertTrue(result["errors"])
                self.assertFalse(result["rows"])

    def test_transient_api_failure_retries_but_permission_denial_does_not(self):
        transient = HTTPResponse({"error": {"code": 2, "is_transient": True, "message": TOKEN}}, 503)
        result = self.insights([transient, transient, {"data": [insight()]}])["insights"][0]
        self.assertEqual(result["coverage"]["status"], "complete")
        self.assertEqual(self.delays, [1, 2])
        denied = HTTPResponse({"error": {"code": 200, "error_subcode": 99, "message": TOKEN}}, 400)
        result = self.insights([denied])["insights"][0]
        self.assertEqual(len(self.transport.calls), 2)
        self.assertEqual(self.delays, [])
        self.assertEqual(result["errors"][0]["attempts"], 1)
        self.assertEqual(result["errors"][0]["api_subcode"], 99)
        self.assertNotIn(TOKEN, json.dumps(result))

    def test_rate_error_and_timeout_are_bounded_with_partial_preservation(self):
        rate = HTTPResponse({"error": {"code": 80004, "message": TOKEN}}, 400)
        result = self.insights([rate])["insights"][0]
        self.assertEqual(result["errors"][0]["attempts"], 1)
        self.assertTrue(result["errors"][0]["rate_limited"])
        self.assertEqual(self.delays, [])
        page = {"data": [insight()], "paging": {"next": "ignored", "cursors": {"after": "next"}}}
        result = self.insights([page, Timeout(TOKEN), Timeout(TOKEN), Timeout(TOKEN)])["insights"][0]
        self.assertEqual(result["coverage"], {"status": "partial", "pagination_exhausted": False})
        self.assertEqual(result["errors"][0]["code"], "TRANSPORT_ERROR")
        self.assertEqual(len(result["rows"]), 1)
        self.assertNotIn(TOKEN, json.dumps(result))

    def test_rate_limit_stops_remaining_requests_and_marks_source(self):
        for code, status in ((17, 400), (4, 400), (613, 400), (80004, 400), (80014, 400), (1, 429)):
            with self.subTest(code=code, status=status):
                routes = base_routes()
                routes["act_123/adsets"] = [HTTPResponse({"error": {"code": code, "message": TOKEN}}, status)]
                result = self.collect(routes)
                paths = [urlsplit(call["url"]).path.split("/", 2)[-1] for call in self.transport.calls]
                self.assertEqual(paths, ["act_123", "act_123/campaigns", "act_123/adsets"])
                self.assertEqual(self.delays, [])
                self.assertTrue(result["source"]["rate_limited"])
                self.assertEqual(result["resources"]["campaigns"]["status"], "complete")
                self.assertTrue(result["resources"]["adsets"]["errors"][0]["rate_limited"])
                for resource in ("ads", "creatives"):
                    self.assertEqual(result["resources"][resource]["status"], "unavailable")
                    self.assertEqual(result["resources"][resource]["errors"][0]["code"], "RATE_LIMITED_SKIPPED")
                self.assertEqual(len(result["insights"]), len(provider.LEVELS))
                self.assertTrue(all(item["coverage"]["status"] == "unavailable" and not item["rows"]
                                    for item in result["insights"]))
                self.assertNotIn(TOKEN, json.dumps(result))

    def test_unthrottled_collection_has_no_rate_limit_marker(self):
        self.assertNotIn("rate_limited", self.collect()["source"])

    def test_nonstandard_http_failure_with_data_body_is_not_success(self):
        result = self.insights([HTTPResponse({"data": []}, 500)] * 3)["insights"][0]
        self.assertEqual(result["coverage"]["status"], "unavailable")
        self.assertEqual(result["errors"][0]["http_status"], 500)
        self.assertEqual(result["errors"][0]["attempts"], 3)

    def test_nested_credentials_and_raw_exception_text_never_reach_output(self):
        routes = base_routes()
        routes["act_123/adcreatives"][0]["data"][0].update(
            name=TOKEN, object_story_spec={"access_token": TOKEN, "link_data": {"link": "https://example.test/?access_token=" + TOKEN}})
        with patch.dict(os.environ, {"ACCESS_TOKEN": TOKEN}):
            result = self.collect(routes)
        text = json.dumps(result)
        self.assertNotIn(TOKEN, text)
        self.assertNotIn('"access_token":', text)
        result = self.insights([ValueError("https://graph.facebook.com/?access_token=" + TOKEN)])["insights"][0]
        self.assertEqual(result["errors"][0]["code"], "PROVIDER_ERROR")
        self.assertNotIn("graph.facebook.com", json.dumps(result))
        self.assertNotIn(TOKEN, json.dumps(result))

    def test_stdin_protocol_errors_are_json_and_sanitized_without_sdk_access(self):
        samples = ["{broken", '{"operation":"accounts","operation":"collect"}',
                   '{"operation":"accounts","max_pages":NaN}', '"' + TOKEN + '"', "x" * 65537,
                   json.dumps({"operation": "accounts"})]
        for raw in samples:
            with self.subTest(raw_length=len(raw)), patch.object(sys, "stdin", io.StringIO(raw)), \
                    patch.object(sys, "stdout", io.StringIO()) as output, patch.object(sys, "argv", ["provider"]):
                status = provider.main()
                result = json.loads(output.getvalue())
                self.assertEqual(status, 1)
                self.assertIn(result["error"]["code"], ("INVALID_REQUEST", "AUTH_REQUIRED"))
                self.assertNotIn(TOKEN, output.getvalue())

    def test_stdin_protocol_success_uses_real_sdk_with_controlled_http(self):
        api = FacebookAdsApi(FacebookSession(access_token=TOKEN, timeout=provider.TIMEOUT))
        transport = Transport(base_routes())
        with patch.object(api._session.requests, "request", side_effect=transport), \
                patch.object(provider, "create_api", return_value=(api, SDK_VERSION)), \
                patch.object(sys, "stdin", io.StringIO(json.dumps(REQUEST))), \
                patch.object(sys, "stdout", io.StringIO()) as output, patch.object(sys, "argv", ["provider"]):
            status = provider.main()
        result = json.loads(output.getvalue())
        self.assertEqual(status, 0)
        self.assertEqual(len(result["insights"]), 4)
        self.assertEqual(len(output.getvalue().splitlines()), 1)
        self.assertEqual(result["source"]["sdk_version"], SDK_VERSION)

    def test_plan_stdout_matches_collection_scope_without_sdk_environment_or_network(self):
        import_call = builtins.__import__

        def no_sdk_import(name, *args, **kwargs):
            if name.startswith("facebook_business"):
                raise AssertionError("Plan must not import the SDK")
            return import_call(name, *args, **kwargs)

        class NoEnvironment(dict):
            def get(self, *args, **kwargs):
                raise AssertionError("Plan must not access credentials or environment")

            def __getitem__(self, key):
                raise AssertionError("Plan must not access credentials or environment")

        with patch.object(provider, "create_api", side_effect=AssertionError("SDK initialization forbidden")) as factory, \
                patch.object(provider.os, "environ", NoEnvironment()), \
                patch("builtins.__import__", side_effect=no_sdk_import), \
                patch.object(sys, "stdin", io.StringIO(json.dumps(REQUEST))), \
                patch.object(sys, "stdout", io.StringIO()) as output, patch.object(sys, "argv", ["provider", "--plan"]):
            status = provider.main()
        planned = json.loads(output.getvalue())
        factory.assert_not_called()
        self.assertEqual(status, 0)
        self.assertEqual(len(output.getvalue().splitlines()), 1)
        self.assertEqual(planned["request"], provider.validate(REQUEST))
        self.assertEqual(planned["scope"], self.collect()["scope"])
        self.assertEqual(planned["scope"]["collection_contract_version"], 1)
        self.assertNotIn("DELETED", planned["scope"]["inventory_filters"]["ads"]["effective_status"])

    def test_plan_preserves_insights_preset_scope_and_rejects_invalid_scope(self):
        request = {"operation": "insights", "account_id": "act_123", "levels": ["ad"], "date_preset": "last_7d"}
        with patch.object(provider, "create_api", side_effect=AssertionError("SDK initialization forbidden")):
            planned = provider.plan(request)
            self.assertIsNone(planned["scope"]["since"])
            self.assertIsNone(planned["scope"]["until"])
            self.assertEqual(planned["scope"]["date_preset"], "last_7d")
            self.assertEqual(planned["scope"]["inventory_filters"], {})
            self.assertEqual(planned["scope"]["inventory_fields"], {})
            self.assertEqual(planned["scope"]["required_inventory_fields"], {})
            self.assertEqual(provider.validate(planned["request"]), planned["request"])
            self.assertEqual(provider.plan({"operation": "accounts"})["scope"], {})
            with patch.object(sys, "stdin", io.StringIO(json.dumps({**REQUEST, "account_id": "wrong"}))), \
                    patch.object(sys, "stdout", io.StringIO()) as output, patch.object(sys, "argv", ["provider", "--plan"]):
                status = provider.main()
            self.assertEqual(status, 1)
            self.assertEqual(json.loads(output.getvalue())["error"]["code"], "INVALID_REQUEST")

    def test_active_or_spent_fetches_insights_first_and_scopes_inventory_without_adcreatives_edge(self):
        legacy = provider.plan(REQUEST)
        self.assertNotIn("inventory_scope", legacy["request"])
        self.assertNotIn("inventory_scope", legacy["scope"])
        self.assertEqual(provider.plan({**REQUEST, "inventory_scope": "all"}), legacy, "explicit all stays byte-identical")
        scoped_req = {**REQUEST, "inventory_scope": "active_or_spent"}
        scoped_plan = provider.plan(scoped_req)
        self.assertEqual(scoped_plan["scope"]["inventory_scope"], "active_or_spent")
        self.assertEqual(scoped_plan["scope"]["inventory_filters"]["creatives"], {"mode": "referenced_by_ads"})
        self.assertNotEqual(scoped_plan["scope"], legacy["scope"])
        for bad in ({"operation": "accounts", "inventory_scope": "active_or_spent"},
                    {**REQUEST, "operation": "insights", "inventory_scope": "active_or_spent"},
                    {**REQUEST, "inventory_scope": "bogus"}):
            with self.subTest(bad=bad), self.assertRaises(provider.ProviderError) as caught:
                provider.plan(bad)
            self.assertEqual(caught.exception.detail["code"], "INVALID_REQUEST")

        routes = {
            "act_123": [ACCOUNT],
            "act_123/insights": [
                {"data": [insight("account")]},
                {"data": [insight("campaign", campaign_id="10"), insight("campaign", campaign_id="11")]},
                {"data": [insight("adset", campaign_id="10", adset_id="20"), insight("adset", campaign_id="11", adset_id="21")]},
                {"data": [insight("ad", campaign_id="10", adset_id="20", ad_id="30"),
                          insight("ad", campaign_id="11", adset_id="21", ad_id="31")]},
            ],
            "act_123/ads": [{"data": [
                {"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "ACTIVE",
                 "creative": {"id": "40", "account_id": "123", "name": "Shared Creative"}},
                {"id": "32", "account_id": "123", "campaign_id": "12", "adset_id": "22", "effective_status": "ACTIVE",
                 "creative": {"id": "40", "name": "Shared Creative"}},  # omits account_id on nested creative
            ]}],
            # Paused ad 31 spent in range -> fetched by direct single-node GET with inline creative.
            "31": [{"id": "31", "account_id": "123", "campaign_id": "11", "adset_id": "21", "effective_status": "PAUSED",
                    "creative": {"id": "41", "account_id": "123", "name": "Paused Ad Creative"}}],
            "act_123/adsets": [{"data": [{"id": "20", "account_id": "123", "campaign_id": "10", "effective_status": "ACTIVE"}]}],
            # Adset 21 (spent, paused) and 22 (parent of active ad 32) fetched by single-node GET.
            "21": [{"id": "21", "account_id": "123", "campaign_id": "11", "effective_status": "PAUSED"}],
            "22": [{"id": "22", "account_id": "123", "campaign_id": "12", "effective_status": "PAUSED"}],
            "act_123/campaigns": [{"data": [{"id": "10", "account_id": "123", "effective_status": "ACTIVE"}]}],
            "11": [{"id": "11", "account_id": "123", "effective_status": "ARCHIVED"}],
            "12": [{"id": "12", "account_id": "123", "effective_status": "PAUSED"}],
        }
        result = self.collect(routes, scoped_req)
        self.assertEqual(result["scope"], scoped_plan["scope"])
        paths = [urlsplit(call["url"]).path.split("/", 2)[-1] for call in self.transport.calls]
        self.assertNotIn("act_123/adcreatives", paths, "active_or_spent must never scan lifetime /adcreatives")
        self.assertEqual(paths[1:5], ["act_123/insights"] * 4, "insights run before inventory in active_or_spent")
        self.assertTrue(all(res["status"] == "complete" and res["pagination_exhausted"] for res in result["resources"].values()))
        self.assertEqual([r["id"] for r in result["resources"]["campaigns"]["rows"]], ["10", "11", "12"])
        self.assertEqual([r["id"] for r in result["resources"]["adsets"]["rows"]], ["20", "21", "22"])
        self.assertEqual([r["id"] for r in result["resources"]["ads"]["rows"]], ["30", "32", "31"])
        # Ad rows keep normalized {"id": ...} creative references, while creatives are deduplicated.
        self.assertEqual([r["creative"] for r in result["resources"]["ads"]["rows"]], [{"id": "40"}, {"id": "40"}, {"id": "41"}])
        self.assertEqual([r["id"] for r in result["resources"]["creatives"]["rows"]], ["40", "41"])
        self.assertTrue(all(r["account_id"] == "123" for r in result["resources"]["creatives"]["rows"]))

    def test_active_or_spent_handles_deleted_fallback_reduce_payload_cross_account_and_rate_limit(self):
        scoped_req = {**REQUEST, "inventory_scope": "active_or_spent"}
        # 1) Inline creative expansion denied (100) on /ads -> falls back to plain /ads + GET /<creative_id>,
        #    and DELETED single-node lookup is excluded cleanly.
        routes = {
            "act_123": [ACCOUNT],
            "act_123/insights": [
                {"data": [insight("account")]},
                {"data": [insight("campaign", campaign_id="10")]},
                {"data": [insight("adset", campaign_id="10", adset_id="20")]},
                {"data": [insight("ad", campaign_id="10", adset_id="20", ad_id="30"),
                          insight("ad", campaign_id="10", adset_id="20", ad_id="99")]},
            ],
            "act_123/ads": [
                HTTPResponse({"error": {"code": 100, "message": TOKEN}}, 400),
                {"data": [{"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20",
                           "effective_status": "ACTIVE", "creative": {"id": "40"}}]},
            ],
            "99": [{"id": "99", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "DELETED"}],
            "40": [{"id": "40", "account_id": "123", "name": "Fetched Via Node"}],
            "act_123/adsets": [{"data": [{"id": "20", "account_id": "123", "campaign_id": "10", "effective_status": "ACTIVE"}]}],
            "act_123/campaigns": [{"data": [{"id": "10", "account_id": "123", "effective_status": "ACTIVE"}]}],
        }
        result = self.collect(routes, scoped_req)
        self.assertEqual(result["resources"]["ads"]["status"], "complete")
        self.assertEqual([r["id"] for r in result["resources"]["ads"]["rows"]], ["30"])
        self.assertEqual(result["resources"]["creatives"]["status"], "complete")
        self.assertEqual(result["resources"]["creatives"]["query"]["edge"], "creative_nodes")
        self.assertEqual([r["id"] for r in result["resources"]["creatives"]["rows"]], ["40"])

        # 2) Expanded /ads reduces page size on META_REDUCE_PAYLOAD and rejects cross-account nested creatives.
        too_large = HTTPResponse({"error": {"code": 1, "message": "Please reduce the amount of data"}}, 500)
        routes2 = {
            "act_123": [ACCOUNT],
            "act_123/insights": [{"data": []}] * 4,
            "act_123/ads": [
                too_large,
                {"data": [{"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20",
                           "creative": {"id": "40", "account_id": "999"}}]},
            ],
            "act_123/adsets": [{"data": [{"id": "20", "account_id": "123", "campaign_id": "10"}]}],
            "act_123/campaigns": [{"data": [{"id": "10", "account_id": "123"}]}],
        }
        res2 = self.collect(routes2, scoped_req)
        self.assertEqual(res2["resources"]["ads"]["status"], "unavailable")
        self.assertEqual(res2["resources"]["ads"]["errors"][0]["code"], "ACCOUNT_MISMATCH")
        self.assertEqual(res2["resources"]["ads"]["page_size_reductions"],
                         [{"page": 1, "from": 25, "to": 10, "reason": "META_REDUCE_PAYLOAD"}])
        self.assertEqual(res2["resources"]["creatives"]["status"], "unavailable")
        self.assertEqual(res2["resources"]["creatives"]["rows"], [])
        self.assertTrue(any(e.get("code") == "PARENT_ADS_INCOMPLETE" for e in res2["resources"]["creatives"]["errors"]))

        # 2b) Payload reduction exhaustion at limit 1 (both page 1 and multi-page) falls back to plain /ads + node creatives,
        #     discovering active ads absent from Insights while preserving earlier expanded rows and non-payload errors.
        routes_exhaust_p1 = {
            "act_123": [ACCOUNT],
            "act_123/insights": [
                {"data": [insight("account")]},
                {"data": [insight("campaign", campaign_id="10")]},
                {"data": [insight("adset", campaign_id="10", adset_id="20")]},
                {"data": [insight("ad", campaign_id="10", adset_id="20", ad_id="30")]},
            ],
            "act_123/ads": [
                too_large, too_large, too_large,  # 25 -> 10 -> 1 exhausted on expanded /ads
                {"data": [
                    {"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "ACTIVE", "creative": {"id": "40"}},
                    {"id": "31", "account_id": "123", "campaign_id": "11", "adset_id": "21", "effective_status": "ACTIVE", "creative": {"id": "41"}},
                ]},
            ],
            "40": [{"id": "40", "account_id": "123", "name": "Creative 40"}],
            "41": [{"id": "41", "account_id": "123", "name": "Creative 41"}],
            "act_123/adsets": [{"data": [
                {"id": "20", "account_id": "123", "campaign_id": "10", "effective_status": "ACTIVE"},
                {"id": "21", "account_id": "123", "campaign_id": "11", "effective_status": "ACTIVE"},
            ]}],
            "act_123/campaigns": [{"data": [
                {"id": "10", "account_id": "123", "effective_status": "ACTIVE"},
                {"id": "11", "account_id": "123", "effective_status": "ACTIVE"},
            ]}],
        }
        res_ex1 = self.collect(routes_exhaust_p1, scoped_req)
        self.assertTrue(all(r["status"] == "complete" and r["pagination_exhausted"] for r in res_ex1["resources"].values()))
        self.assertEqual([r["id"] for r in res_ex1["resources"]["ads"]["rows"]], ["30", "31"])
        self.assertEqual([r["id"] for r in res_ex1["resources"]["creatives"]["rows"]], ["40", "41"])
        self.assertEqual(res_ex1["resources"]["creatives"]["query"]["edge"], "creative_nodes")

        routes_exhaust_p2 = {
            "act_123": [ACCOUNT],
            "act_123/insights": [{"data": []}] * 4,
            "act_123/ads": [
                {"data": [
                    {"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "ACTIVE",
                     "creative": {"id": "40", "account_id": "123", "name": "Expanded P1"}},
                    {"id": "88", "account_id": "999", "campaign_id": "10", "adset_id": "20", "effective_status": "ACTIVE"},
                ], "paging": {"next": "ignored", "cursors": {"after": "p2"}}},
                too_large, too_large, too_large,  # page 2 exhausts 25 -> 10 -> 1
                {"data": [
                    {"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "ACTIVE", "creative": {"id": "40"}},
                    {"id": "31", "account_id": "123", "campaign_id": "11", "adset_id": "21", "effective_status": "ACTIVE", "creative": {"id": "41"}},
                ]},
            ],
            "41": [{"id": "41", "account_id": "123", "name": "Fetched P2 Creative"}],
            "act_123/adsets": [{"data": [
                {"id": "20", "account_id": "123", "campaign_id": "10", "effective_status": "ACTIVE"},
                {"id": "21", "account_id": "123", "campaign_id": "11", "effective_status": "ACTIVE"},
            ]}],
            "act_123/campaigns": [{"data": [
                {"id": "10", "account_id": "123", "effective_status": "ACTIVE"},
                {"id": "11", "account_id": "123", "effective_status": "ACTIVE"},
            ]}],
        }
        res_ex2 = self.collect(routes_exhaust_p2, scoped_req)
        # Prior expanded ad 30 kept (no GET /40 call), active ad 31 discovered + GET /41 fetched, page-1 ACCOUNT_MISMATCH preserved.
        ex2_paths = [urlsplit(call["url"]).path.split("/", 2)[-1] for call in self.transport.calls]
        self.assertNotIn("40", ex2_paths)
        self.assertIn("41", ex2_paths)
        self.assertEqual([r["id"] for r in res_ex2["resources"]["ads"]["rows"]], ["30", "31"])
        self.assertEqual([r["id"] for r in res_ex2["resources"]["creatives"]["rows"]], ["40", "41"])
        self.assertEqual(res_ex2["resources"]["ads"]["status"], "partial")
        self.assertFalse(res_ex2["resources"]["ads"]["pagination_exhausted"])
        self.assertTrue(any(e.get("code") == "ACCOUNT_MISMATCH" for e in res_ex2["resources"]["ads"]["errors"]))

        # Even with ZERO surviving expanded rows on page 1 (only rejected rows) followed by page-2 payload exhaustion,
        # the plain-edge fallback must still retain page-1 ACCOUNT_MISMATCH and never claim complete.
        routes_exhaust_zero_prior = {
            "act_123": [ACCOUNT],
            "act_123/insights": [{"data": []}] * 4,
            "act_123/ads": [
                {"data": [
                    {"id": "88", "account_id": "999", "campaign_id": "10", "adset_id": "20", "effective_status": "ACTIVE"},
                ], "paging": {"next": "ignored", "cursors": {"after": "p2"}}},
                too_large, too_large, too_large,
                {"data": [
                    {"id": "31", "account_id": "123", "campaign_id": "11", "adset_id": "21", "effective_status": "ACTIVE", "creative": {"id": "41"}},
                ]},
            ],
            "41": [{"id": "41", "account_id": "123", "name": "Creative 41"}],
            "act_123/adsets": [{"data": [{"id": "21", "account_id": "123", "campaign_id": "11", "effective_status": "ACTIVE"}]}],
            "act_123/campaigns": [{"data": [{"id": "11", "account_id": "123", "effective_status": "ACTIVE"}]}],
        }
        res_ex_zero = self.collect(routes_exhaust_zero_prior, scoped_req)
        self.assertEqual([r["id"] for r in res_ex_zero["resources"]["ads"]["rows"]], ["31"])
        self.assertEqual(res_ex_zero["resources"]["ads"]["status"], "partial")
        self.assertFalse(res_ex_zero["resources"]["ads"]["pagination_exhausted"])
        self.assertTrue(any(e.get("code") == "ACCOUNT_MISMATCH" for e in res_ex_zero["resources"]["ads"]["errors"]))
        self.assertEqual(res_ex_zero["resources"]["creatives"]["status"], "partial")
        self.assertEqual(res_ex_zero["resources"]["adsets"]["status"], "partial")
        self.assertEqual(res_ex_zero["resources"]["campaigns"]["status"], "partial")

        # 3) Partial ads propagates PARENT_ADS_INCOMPLETE to creatives and CHILD_INVENTORY_INCOMPLETE to adsets/campaigns.
        routes3 = {
            "act_123": [ACCOUNT],
            "act_123/insights": [{"data": []}] * 4,
            "act_123/ads": [{"data": [{"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20",
                                       "creative": {"id": "40", "account_id": "123"}}],
                             "paging": {"next": "ignored", "cursors": {"after": "next-page"}}}],
            "act_123/adsets": [{"data": [{"id": "20", "account_id": "123", "campaign_id": "10"}]}],
            "act_123/campaigns": [{"data": [{"id": "10", "account_id": "123"}]}],
        }
        res3 = self.collect(routes3, {**scoped_req, "max_pages": 1})
        self.assertEqual(res3["resources"]["ads"]["status"], "partial")
        self.assertEqual(res3["resources"]["creatives"]["status"], "partial")
        self.assertFalse(res3["resources"]["creatives"]["pagination_exhausted"])
        self.assertTrue(any(e.get("code") == "PARENT_ADS_INCOMPLETE" for e in res3["resources"]["creatives"]["errors"]))
        for parent in ("adsets", "campaigns"):
            self.assertEqual(res3["resources"][parent]["status"], "partial", parent)
            self.assertFalse(res3["resources"][parent]["pagination_exhausted"], parent)
            self.assertTrue(any(e.get("code") == "CHILD_INVENTORY_INCOMPLETE" for e in res3["resources"][parent]["errors"]), parent)

        # 4) Rate limit during insights stops all inventory calls immediately and populates query/observed_fields uniformly.
        routes4 = {
            "act_123": [ACCOUNT],
            "act_123/insights": [HTTPResponse({"error": {"code": 17, "message": TOKEN}}, 400)],
        }
        res4 = self.collect(routes4, scoped_req)
        self.assertTrue(res4["source"]["rate_limited"])
        paths4 = [urlsplit(call["url"]).path.split("/", 2)[-1] for call in self.transport.calls]
        self.assertEqual(paths4, ["act_123", "act_123/insights"])
        for name in ("campaigns", "adsets", "ads", "creatives"):
            self.assertEqual(res4["resources"][name]["status"], "unavailable")
            self.assertEqual(res4["resources"][name]["errors"][0]["code"], "RATE_LIMITED_SKIPPED")
            self.assertIn("query", res4["resources"][name])
            self.assertEqual(res4["resources"][name]["observed_fields"], [])

    def test_active_or_spent_propagates_incomplete_insights_excludes_edge_deleted_and_supports_resolve_entities(self):
        scoped_req = {**REQUEST, "inventory_scope": "active_or_spent"}
        # 1) Ad-level Insights truncated by PAGE_LIMIT -> ads, creatives, adsets, campaigns must not claim complete.
        routes_trunc = {
            "act_123": [ACCOUNT],
            "act_123/insights": [
                {"data": [insight("account")]},
                {"data": [insight("campaign", campaign_id="10")]},
                {"data": [insight("adset", campaign_id="10", adset_id="20")]},
                {"data": [insight("ad", campaign_id="10", adset_id="20", ad_id="30")],
                 "paging": {"next": "ignored", "cursors": {"after": "more-ads"}}},
            ],
            "act_123/ads": [{"data": [
                {"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "ACTIVE",
                 "creative": {"id": "40", "account_id": "123"}},
                # Even if Meta ignores effective_status filter and returns DELETED on a scoped edge, exclude it.
                {"id": "98", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "DELETED",
                 "creative": {"id": "99", "account_id": "123"}},
            ]}],
            "act_123/adsets": [{"data": [{"id": "20", "account_id": "123", "campaign_id": "10"}]}],
            "act_123/campaigns": [{"data": [{"id": "10", "account_id": "123"}]}],
        }
        res_trunc = self.collect(routes_trunc, {**scoped_req, "max_pages": 1})
        self.assertEqual([r["id"] for r in res_trunc["resources"]["ads"]["rows"]], ["30"], "DELETED row on scoped edge excluded")
        self.assertEqual([r["id"] for r in res_trunc["resources"]["creatives"]["rows"]], ["40"])
        for name in ("ads", "adsets", "campaigns"):
            self.assertEqual(res_trunc["resources"][name]["status"], "partial", name)
            self.assertFalse(res_trunc["resources"][name]["pagination_exhausted"], name)
            self.assertTrue(any(e.get("code") == "UPSTREAM_INSIGHTS_INCOMPLETE" for e in res_trunc["resources"][name]["errors"]), name)
        self.assertEqual(res_trunc["resources"]["creatives"]["status"], "partial")
        self.assertFalse(res_trunc["resources"]["creatives"]["pagination_exhausted"])

        # 2) Transport error on ad-level Insights -> scoped inventory cannot claim complete.
        routes_err = {
            "act_123": [ACCOUNT],
            "act_123/insights": [
                {"data": [insight("account")]},
                {"data": [insight("campaign", campaign_id="10")]},
                {"data": [insight("adset", campaign_id="10", adset_id="20")]},
                Timeout(TOKEN), Timeout(TOKEN), Timeout(TOKEN),
            ],
            "act_123/ads": [{"data": [{"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20",
                                       "creative": {"id": "40", "account_id": "123"}}]}],
            "act_123/adsets": [{"data": [{"id": "20", "account_id": "123", "campaign_id": "10"}]}],
            "act_123/campaigns": [{"data": [{"id": "10", "account_id": "123"}]}],
        }
        res_err = self.collect(routes_err, scoped_req)
        self.assertEqual(res_err["insights"][3]["coverage"]["status"], "unavailable")
        for name in ("ads", "adsets", "campaigns", "creatives"):
            self.assertNotEqual(res_err["resources"][name]["status"], "complete", name)
            self.assertFalse(res_err["resources"][name]["pagination_exhausted"], name)

        # 3) resolve_entities fetches ONLY requested missing entity IDs + parents + creatives without edge scans.
        for bad in ({"operation": "resolve_entities", "account_id": "act_123", "entity_ids": {"bad": ["1"]}},
                    {"operation": "resolve_entities", "account_id": "act_123", "entity_ids": {"ads": ["0"]}},
                    {"operation": "resolve_entities", "account_id": "act_123", "entity_ids": {"ads": ["1", "1"]}},
                    {"operation": "resolve_entities", "account_id": "act_123", "entity_ids": {}, "since": "2026-09-01"}):
            with self.subTest(bad=bad), self.assertRaises(provider.ProviderError) as caught:
                provider.plan(bad)
            self.assertEqual(caught.exception.detail["code"], "INVALID_REQUEST")
        delta_req = {"operation": "resolve_entities", "account_id": "act_123",
                     "entity_ids": {"ads": ["31"], "adsets": [], "campaigns": []}}
        self.assertEqual(provider.plan(delta_req)["scope"], {})
        delta_routes = {
            "act_123": [ACCOUNT],
            "31": [{"id": "31", "account_id": "123", "campaign_id": "11", "adset_id": "21", "effective_status": "PAUSED",
                    "creative": {"id": "41", "account_id": "123", "name": "Delta Creative"}}],
            "21": [{"id": "21", "account_id": "123", "campaign_id": "11", "effective_status": "PAUSED"}],
            "11": [{"id": "11", "account_id": "123", "effective_status": "ARCHIVED"}],
        }
        delta = self.collect(delta_routes, delta_req)
        delta_paths = [urlsplit(call["url"]).path.split("/", 2)[-1] for call in self.transport.calls]
        self.assertEqual(delta_paths, ["act_123", "31", "21", "11"], "resolve_entities never scans account edges")
        for call in self.transport.calls:
            self.assertEqual(call["method"], "GET")
            self.assertNotIn("ids", call.get("params", {}))
            self.assertNotIn("filtering", call.get("params", {}))
            self.assertFalse(urlsplit(call["url"]).path.endswith("/adcreatives"))
        self.assertEqual([r["id"] for r in delta["resources"]["ads"]["rows"]], ["31"])
        self.assertEqual([r["id"] for r in delta["resources"]["adsets"]["rows"]], ["21"])
        self.assertEqual([r["id"] for r in delta["resources"]["campaigns"]["rows"]], ["11"])
        self.assertEqual([r["id"] for r in delta["resources"]["creatives"]["rows"]], ["41"])
        self.assertTrue(all(r["status"] == "complete" for r in delta["resources"].values()))

        # 4) Identity checks MUST precede DELETED exclusion on both scoped edge and node lookups,
        #    including foreign-account embedded creatives on DELETED ads.
        routes_foreign_deleted = {
            "act_123": [ACCOUNT],
            "act_123/insights": [
                {"data": [insight("account")]},
                {"data": [insight("campaign", campaign_id="10")]},
                {"data": [insight("adset", campaign_id="10", adset_id="20")]},
                {"data": [insight("ad", campaign_id="10", adset_id="20", ad_id="31"),
                          insight("ad", campaign_id="10", adset_id="20", ad_id="32"),
                          insight("ad", campaign_id="10", adset_id="20", ad_id="34")]},
            ],
            "act_123/ads": [{"data": [
                {"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "ACTIVE",
                 "creative": {"id": "40", "account_id": "123"}},
                {"id": "88", "account_id": "999", "campaign_id": "10", "adset_id": "20", "effective_status": "DELETED"},
                {"id": "89", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "DELETED",
                 "creative": {"id": "49", "account_id": "999"}},
            ]}],
            "31": [{"id": "31", "account_id": "999", "campaign_id": "10", "adset_id": "20", "effective_status": "DELETED"}],
            "32": [{"id": "999", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "DELETED"}],
            "34": [{"id": "34", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "DELETED",
                    "creative": {"id": "50", "account_id": "999"}}],
            "act_123/adsets": [{"data": [{"id": "20", "account_id": "123", "campaign_id": "10"}]}],
            "act_123/campaigns": [{"data": [{"id": "10", "account_id": "123"}]}],
        }
        res_foreign = self.collect(routes_foreign_deleted, scoped_req)
        ad_error_codes = [e["code"] for e in res_foreign["resources"]["ads"]["errors"]]
        self.assertEqual(ad_error_codes.count("ACCOUNT_MISMATCH"), 4, ad_error_codes)
        self.assertIn("INVALID_ROW", ad_error_codes)
        self.assertEqual(res_foreign["resources"]["ads"]["status"], "partial")

        # 5) Runtime golden parity: omitted inventory_scope vs explicit inventory_scope="all" (including partial error).
        def normalize_ts(payload):
            copy_payload = copy.deepcopy(payload)
            copy_payload["source"]["started_at"] = copy_payload["source"]["finished_at"] = "FIXED"
            return copy_payload
        routes_legacy = base_routes()
        routes_legacy["act_123/adsets"] = [
            HTTPResponse({"error": {"code": 100, "message": TOKEN}}, 400),
            {"data": [{"id": "20", "account_id": "123", "campaign_id": "10"}]},
        ]
        omitted = normalize_ts(self.collect(routes_legacy, REQUEST))
        omitted_calls = [(c["method"], c["url"], c["params"]) for c in self.transport.calls]
        explicit_all = normalize_ts(self.collect(routes_legacy, {**REQUEST, "inventory_scope": "all"}))
        explicit_calls = [(c["method"], c["url"], c["params"]) for c in self.transport.calls]
        self.assertEqual(omitted, explicit_all)
        self.assertEqual(omitted_calls, explicit_calls)

        # 6) Retained ad whose parent adset returns DELETED marks adsets MISSING_PARENT_ENTITY and campaigns CHILD_INVENTORY_INCOMPLETE.
        routes_del_parent = {
            "act_123": [ACCOUNT],
            "act_123/insights": [{"data": []}] * 4,
            "act_123/ads": [{"data": [
                {"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "ACTIVE",
                 "creative": {"id": "40", "account_id": "123"}},
                # Duplicate creative ID 40 with conflicting account_id must still trigger ACCOUNT_MISMATCH before dedup.
                {"id": "33", "account_id": "123", "campaign_id": "10", "adset_id": "20", "effective_status": "ACTIVE",
                 "creative": {"id": "40", "account_id": "999"}},
            ]}],
            "act_123/adsets": [{"data": []}],
            "20": [{"id": "20", "account_id": "123", "campaign_id": "10", "effective_status": "DELETED"}],
            "act_123/campaigns": [{"data": [{"id": "10", "account_id": "123", "effective_status": "ACTIVE"}]}],
        }
        res_del_parent = self.collect(routes_del_parent, scoped_req)
        self.assertEqual(res_del_parent["resources"]["ads"]["status"], "partial")
        self.assertEqual([r["id"] for r in res_del_parent["resources"]["ads"]["rows"]], ["30"])
        self.assertTrue(any(e.get("code") == "ACCOUNT_MISMATCH" for e in res_del_parent["resources"]["ads"]["errors"]))
        self.assertEqual(res_del_parent["resources"]["adsets"]["status"], "unavailable")
        self.assertFalse(res_del_parent["resources"]["adsets"]["pagination_exhausted"])
        self.assertTrue(any(e.get("code") == "MISSING_PARENT_ENTITY" for e in res_del_parent["resources"]["adsets"]["errors"]))
        self.assertEqual(res_del_parent["resources"]["campaigns"]["status"], "partial")
        self.assertTrue(any(e.get("code") == "CHILD_INVENTORY_INCOMPLETE" for e in res_del_parent["resources"]["campaigns"]["errors"]))
        self.assertEqual(res_del_parent["resources"]["creatives"]["status"], "partial")
        self.assertEqual([r["id"] for r in res_del_parent["resources"]["creatives"]["rows"]], ["40"])
        self.assertTrue(any(e.get("code") == "PARENT_ADS_INCOMPLETE" for e in res_del_parent["resources"]["creatives"]["errors"]))

        # 8) Cross-language contract parity: real Python provider outputs must pass JS validateCollection
        #    and match JS applyScopedCoverage completeness decisions identically across all scoped scenarios.
        res_complete = self.collect({
            "act_123": [ACCOUNT],
            "act_123/insights": [
                {"data": [insight("account")]},
                {"data": [insight("campaign", campaign_id="10")]},
                {"data": [insight("adset", campaign_id="10", adset_id="20")]},
                {"data": [insight("ad", campaign_id="10", adset_id="20", ad_id="30")]},
            ],
            "act_123/ads": [{"data": [{"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20",
                                       "effective_status": "ACTIVE", "creative": {"id": "40", "account_id": "123"}}]}],
            "act_123/adsets": [{"data": [{"id": "20", "account_id": "123", "campaign_id": "10", "effective_status": "ACTIVE"}]}],
            "act_123/campaigns": [{"data": [{"id": "10", "account_id": "123", "effective_status": "ACTIVE"}]}],
        }, scoped_req)
        res_rl = self.collect({
            "act_123": [ACCOUNT],
            "act_123/insights": [HTTPResponse({"error": {"code": 17, "message": TOKEN}}, 400)],
        }, scoped_req)
        node_script = (
            "import fs from 'node:fs';"
            "import { validateCollection, applyScopedCoverage } from './bin/_dotads-workspace.mjs';"
            "const cases = JSON.parse(fs.readFileSync(0, 'utf8'));"
            "for (const [name, payload] of Object.entries(cases)) {"
            "  validateCollection(payload);"
            "  const before = Object.fromEntries(Object.entries(payload.resources).map(([k, v]) => [k, [v.status, v.pagination_exhausted]]));"
            "  const cloned = structuredClone(payload.resources);"
            "  applyScopedCoverage(cloned, payload.insights);"
            "  const after = Object.fromEntries(Object.entries(cloned).map(([k, v]) => [k, [v.status, v.pagination_exhausted]]));"
            "  if (JSON.stringify(before) !== JSON.stringify(after)) {"
            "    throw new Error(`Parity mismatch on ${name}: ${JSON.stringify(before)} vs ${JSON.stringify(after)}`);"
            "  }"
            "}"
        )
        parity_cases = {
            "complete": res_complete,
            "rate_limited": res_rl,
            "truncated_insights": res_trunc,
            "insights_error": res_err,
            "foreign_deleted": res_foreign,
            "deleted_parent": res_del_parent,
        }
        self.assertIsNotNone(NODE_BIN, "node binary required for Python/JS scoped parity check")
        parity_run = subprocess.run(
            [NODE_BIN, "--input-type=module", "-e", node_script],
            input=json.dumps(parity_cases),
            cwd=str(ROOT),
            env={},
            text=True,
            capture_output=True,
            check=False,
        )
        self.assertEqual(parity_run.returncode, 0, parity_run.stderr)

        # 7) resolve_entities with scan_active_edges=True scans active edges + missing nodes once.
        edge_resolve_req = {"operation": "resolve_entities", "account_id": "act_123",
                            "entity_ids": {"ads": ["31"], "adsets": [], "campaigns": []}, "scan_active_edges": True}
        edge_resolve_routes = {
            "act_123": [ACCOUNT],
            "act_123/ads": [{"data": [{"id": "30", "account_id": "123", "campaign_id": "10", "adset_id": "20",
                                       "creative": {"id": "40", "account_id": "123"}}]}],
            "31": [{"id": "31", "account_id": "123", "campaign_id": "11", "adset_id": "21", "effective_status": "PAUSED",
                    "creative": {"id": "41", "account_id": "123"}}],
            "act_123/adsets": [{"data": [{"id": "20", "account_id": "123", "campaign_id": "10"}]}],
            "21": [{"id": "21", "account_id": "123", "campaign_id": "11", "effective_status": "PAUSED"}],
            "act_123/campaigns": [{"data": [{"id": "10", "account_id": "123"}]}],
            "11": [{"id": "11", "account_id": "123", "effective_status": "PAUSED"}],
        }
        edge_resolved = self.collect(edge_resolve_routes, edge_resolve_req)
        self.assertTrue(all(r["status"] == "complete" for r in edge_resolved["resources"].values()))
        self.assertEqual(sorted(r["id"] for r in edge_resolved["resources"]["ads"]["rows"]), ["30", "31"])
        self.assertEqual(sorted(r["id"] for r in edge_resolved["resources"]["campaigns"]["rows"]), ["10", "11"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
