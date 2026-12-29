#!/usr/bin/env python3
"""Read-only Meta reporting adapter. One JSON request on stdin, one on stdout.
--plan validates and describes scope without SDK, environment, or network access.

Uses the official SDK installed beside the Meta CLI without changing its version.
Schemas reviewed against facebook-python-business-sdk tag 24.0.1 on 2026-10-27:
https://github.com/facebook/facebook-python-business-sdk/tree/24.0.1
The SDK request version is recorded; no server version is inferred from it.
"""

import copy
import datetime as dt
import importlib.metadata
import json
import os
import re
import sys
import time


LEVELS = ("account", "campaign", "adset", "ad")
ACCOUNT_FIELDS = ("id", "account_id", "name", "account_status", "currency", "timezone_name")
RESOURCE_FIELDS = {
    "campaigns": ("id", "account_id", "name", "objective", "status", "configured_status",
                  "effective_status", "daily_budget", "lifetime_budget", "created_time", "updated_time"),
    "adsets": ("id", "account_id", "campaign_id", "name", "status", "configured_status",
               "effective_status", "daily_budget", "lifetime_budget", "optimization_goal", "billing_event",
               "promoted_object", "targeting", "start_time", "end_time", "attribution_spec",
               "is_dynamic_creative", "created_time", "updated_time"),
    "ads": ("id", "account_id", "campaign_id", "adset_id", "name", "status", "configured_status",
            "effective_status", "creative{id}", "conversion_domain", "tracking_specs", "created_time", "updated_time"),
    "creatives": ("id", "account_id", "name", "status", "title", "body", "object_type",
                  "object_story_id", "effective_object_story_id", "object_story_spec", "asset_feed_spec",
                  "image_hash", "image_url", "thumbnail_url", "video_id", "link_url", "object_url",
                  "object_store_url", "template_url",
                  "url_tags", "call_to_action_type", "product_set_id",
                  "instagram_permalink_url", "effective_instagram_media_id", "degrees_of_freedom_spec"),
}
# Extra inventory fields for the Shopee CPAS 1-1-1 audit (bid strategy and constraints, deep-link contract, learning
# state). Added only with metric_profile cpas_v1, so the default inventory request, its scope hash and its query IDs
# stay exactly what they were; appended after the legacy list to keep that prefix stable.
CPAS_INVENTORY_FIELDS = {
    "campaigns": ("bid_strategy", "smart_promotion_type", "promoted_object", "spend_cap"),
    "adsets": ("bid_strategy", "bid_amount", "bid_constraints", "destination_type", "learning_stage_info", "issues_info"),
    "ads": (),
    "creatives": ("template_url_spec", "applink_treatment"),
}


def inventory_fields(profile="legacy"):
    """Inventory fields per resource for a metric profile; legacy returns RESOURCE_FIELDS unchanged."""
    if profile == "cpas_v1":
        return {resource: tuple(fields) + tuple(name for name in CPAS_INVENTORY_FIELDS[resource] if name not in fields)
                for resource, fields in RESOURCE_FIELDS.items()}
    return RESOURCE_FIELDS


RESOURCE_REQUIRED_FIELDS = {
    "campaigns": ("id", "account_id"),
    "adsets": ("id", "account_id", "campaign_id"),
    "ads": ("id", "account_id", "campaign_id", "adset_id"),
    "creatives": ("id", "account_id"),
}
RESOURCE_STATUSES = {
    # Live v26 rejects DELETED (100/1815001), even alone. Keep it outside the declared scope.
    "campaigns": ("ACTIVE", "ARCHIVED", "IN_PROCESS", "PAUSED", "WITH_ISSUES"),
    "adsets": ("ACTIVE", "ARCHIVED", "CAMPAIGN_PAUSED", "IN_PROCESS", "PAUSED", "WITH_ISSUES"),
    "ads": ("ACTIVE", "ADSET_PAUSED", "ARCHIVED", "CAMPAIGN_PAUSED", "DISAPPROVED", "IN_PROCESS",
            "PAUSED", "PENDING_BILLING_INFO", "PENDING_REVIEW", "PREAPPROVED", "WITH_ISSUES"),
}
ACTIVE_RESOURCE_STATUSES = {
    "campaigns": ("ACTIVE", "IN_PROCESS", "WITH_ISSUES"),
    "adsets": ("ACTIVE", "IN_PROCESS", "WITH_ISSUES"),
    "ads": ("ACTIVE", "IN_PROCESS", "WITH_ISSUES", "PENDING_REVIEW", "PENDING_BILLING_INFO", "PREAPPROVED"),
}
INVENTORY_SCOPES = ("all", "active_or_spent")
INSIGHT_FIELDS = ("account_id", "account_name", "account_currency", "date_start", "date_stop",
                  "spend", "impressions", "reach", "frequency", "clicks", "inline_link_clicks",
                  "outbound_clicks", "actions", "action_values", "purchase_roas", "website_purchase_roas",
                  "video_thruplay_watched_actions")
# Opt-in Shopee CPAS (Collaborative Ads) segment metrics: list<AdsActionStats>, estimated,
# retailer-reported. Product-level converted_product_* needs a separate breakdown and is not
# requested here (SDK enum gap). Absent profile keeps the legacy request byte-identical.
METRIC_PROFILES = {"legacy": (), "cpas_v1": ("catalog_segment_actions", "catalog_segment_value",
                                             "catalog_segment_value_omni_purchase_roas",
                                             "catalog_segment_value_website_purchase_roas",
                                             "catalog_segment_value_mobile_purchase_roas")}
# Deliberately bounded surface; unsupported combinations fail visibly at Meta.
BREAKDOWNS = frozenset(("age", "gender", "country", "region", "dma", "device_platform",
                        "impression_device", "publisher_platform", "platform_position", "conversion_destination"))
DATE_PRESETS = frozenset(("today", "yesterday", "this_month", "last_month", "this_quarter", "last_quarter",
                         "this_year", "last_year", "last_3d", "last_7d", "last_14d", "last_28d", "last_30d",
                         "last_90d", "this_week_mon_today", "this_week_sun_today", "last_week_mon_sun",
                         "last_week_sun_sat", "maximum", "data_maximum"))
ATTRIBUTION_WINDOWS = frozenset(("1d_click", "7d_click", "28d_click", "1d_view", "1d_ev", "dda", "default",
                                "skan_click", "skan_view", "skan_click_second_postback", "skan_view_second_postback",
                                "skan_click_third_postback", "skan_view_third_postback"))
PAGE_SIZE = 100
ATTEMPTS = 3
# Account/app/user throttles recover in minutes; second-scale retries only spend more quota.
RATE_LIMIT_CODES = (4, 17, 32, 613, 80004, 80014)
TIMEOUT = (10, 60)


class ProviderError(Exception):
    def __init__(self, code, message, **details):
        super().__init__(message)
        self.detail = {"code": code, "message": message, **details}


def require(condition, message):
    if not condition:
        raise ProviderError("INVALID_REQUEST", message)


def date_value(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("invalid date")
    return dt.date.fromisoformat(value)


def validate(request):
    require(isinstance(request, dict), "Request must be a JSON object.")
    if request.get("operation") in ("business", "business_accounts"):
        require(set(request) == {"operation", "business_id"} and isinstance(request["business_id"], str)
                and re.fullmatch(r"[1-9][0-9]{0,31}", request["business_id"]),
                "Name refresh requires a previously selected numeric business ID.")
        return copy.deepcopy(request)
    require(not set(request) - {"operation", "account_id", "since", "until", "date_preset", "levels",
                               "breakdowns", "attribution", "action_report_time", "max_pages", "metric_profile",
                               "inventory_scope", "entity_ids", "scan_active_edges"},
            "Request contains unsupported parameters.")
    operation = request.get("operation")
    require(operation in ("businesses", "accounts", "collect", "insights", "resolve_entities"), "Unsupported operation.")
    result = copy.deepcopy(request)
    pages = result.setdefault("max_pages", 100)
    require(type(pages) is int and 1 <= pages <= 1000, "max_pages must be an integer from 1 to 1000.")
    if operation in ("accounts", "businesses"):
        require(not set(request) - {"operation", "max_pages"}, "Discovery accepts only max_pages.")
        return result
    require(isinstance(result.get("account_id"), str) and
            re.fullmatch(r"act_[1-9]\d*", result["account_id"]) is not None,
            "account_id must be act_ followed by a positive numeric account ID.")
    profile = result.get("metric_profile", "legacy")
    require(isinstance(profile, str) and profile in METRIC_PROFILES, "metric_profile must be legacy or cpas_v1.")
    if profile == "legacy":
        result.pop("metric_profile", None)
    if operation == "resolve_entities":
        require(not set(request) - {"operation", "account_id", "entity_ids", "metric_profile", "max_pages", "scan_active_edges"},
                "resolve_entities accepts only account_id, entity_ids, metric_profile, max_pages, and scan_active_edges.")
        scan_edges = result.get("scan_active_edges", False)
        require(type(scan_edges) is bool, "scan_active_edges must be boolean.")
        result["scan_active_edges"] = scan_edges
        raw_ids = result.get("entity_ids")
        require(isinstance(raw_ids, dict) and not (set(raw_ids) - {"campaigns", "adsets", "ads"}),
                "entity_ids must be an object with optional campaigns, adsets, ads arrays.")
        normalized_ids = {}
        for resource in ("campaigns", "adsets", "ads"):
            values = raw_ids.get(resource, [])
            require(isinstance(values, list) and len(values) <= 5000 and
                    all(isinstance(v, str) and re.fullmatch(r"[1-9]\d*", v) for v in values) and
                    len(set(values)) == len(values),
                    f"entity_ids.{resource} must be a list of unique positive numeric IDs.")
            normalized_ids[resource] = list(values)
        result["entity_ids"] = normalized_ids
        return result
    require("entity_ids" not in request and "scan_active_edges" not in request,
            "entity_ids and scan_active_edges are supported only for resolve_entities.")
    preset = result.get("date_preset")
    if preset is not None:
        require(operation == "insights" and isinstance(preset, str) and preset in DATE_PRESETS,
                "date_preset is supported only for Insights and must be a supported preset.")
        require(result.get("since") is None and result.get("until") is None, "Use absolute dates or date_preset, not both.")
        result.update(since=None, until=None)
    else:
        try:
            since, until = date_value(result.get("since")), date_value(result.get("until"))
        except (ValueError, TypeError):
            raise ProviderError("INVALID_REQUEST", "since and until must be valid YYYY-MM-DD dates.") from None
        require(since <= until, "since must be on or before until.")
    levels = result.setdefault("levels", list(LEVELS))
    require(isinstance(levels, list) and 1 <= len(levels) <= 4 and
            all(isinstance(value, str) and value in LEVELS for value in levels) and len(set(levels)) == len(levels),
            "levels must be a nonempty unique list of account, campaign, adset, ad.")
    breakdowns = result.setdefault("breakdowns", [])
    require(isinstance(breakdowns, list) and len(breakdowns) <= len(BREAKDOWNS) and
            all(isinstance(value, str) and value in BREAKDOWNS for value in breakdowns) and
            len(set(breakdowns)) == len(breakdowns), "breakdowns contains an unsupported or repeated dimension.")
    attribution = result.setdefault("attribution", {})
    require(isinstance(attribution, dict) and not set(attribution) - {
        "action_attribution_windows", "use_account_attribution_setting", "use_unified_attribution_setting"},
        "attribution contains unsupported parameters.")
    for key in ("use_account_attribution_setting", "use_unified_attribution_setting"):
        require(key not in attribution or type(attribution[key]) is bool, "Attribution setting flags must be boolean.")
    require(not (attribution.get("use_account_attribution_setting") and attribution.get("use_unified_attribution_setting")),
            "Select one attribution setting source.")
    if "action_attribution_windows" in attribution:
        windows = attribution["action_attribution_windows"]
        require(isinstance(windows, list) and bool(windows) and
                all(isinstance(value, str) and value in ATTRIBUTION_WINDOWS for value in windows) and
                len(set(windows)) == len(windows), "Attribution windows contain unsupported or repeated values.")
        require(not (attribution.get("use_account_attribution_setting") or attribution.get("use_unified_attribution_setting")),
                "Explicit attribution windows cannot be combined with an attribution setting source.")
    inv_scope = result.get("inventory_scope", "all")
    require(isinstance(inv_scope, str) and inv_scope in INVENTORY_SCOPES,
            "inventory_scope must be all or active_or_spent.")
    if inv_scope == "all":
        result.pop("inventory_scope", None)
    else:
        require(operation == "collect", "inventory_scope is supported only for collect.")
    report_time = result.setdefault("action_report_time", "conversion")
    require(report_time in ("conversion", "impression", "mixed", "lifetime"), "Unsupported action_report_time.")
    return result


def utc_now():
    return dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")


def planned_scope(request):
    """Canonical scope from a validated request; no SDK or environment access."""
    if request["operation"] in ("business", "business_accounts", "businesses", "accounts", "resolve_entities"):
        return {}
    scope = {key: copy.deepcopy(request[key]) for key in
             ("since", "until", "levels", "breakdowns", "attribution", "action_report_time")}
    scope["collection_contract_version"] = 1
    if request["operation"] == "collect" and request.get("inventory_scope") == "active_or_spent":
        scope["inventory_scope"] = "active_or_spent"
        scope["inventory_filters"] = {
            **{resource: {"mode": "active_or_spent", "effective_status": list(ACTIVE_RESOURCE_STATUSES[resource]),
                          "include_insight_entities": True, "excluded_statuses": ["DELETED"]}
               for resource in ("campaigns", "adsets", "ads")},
            "creatives": {"mode": "referenced_by_ads"},
        }
    else:
        scope["inventory_filters"] = ({resource: {"effective_status": list(RESOURCE_STATUSES[resource])}
                                       if resource in RESOURCE_STATUSES else {} for resource in RESOURCE_FIELDS}
                                      if request["operation"] == "collect" else {})
    scope["inventory_fields"] = ({resource: list(fields)
                                  for resource, fields in inventory_fields(request.get("metric_profile", "legacy")).items()}
                                 if request["operation"] == "collect" else {})
    scope["required_inventory_fields"] = ({resource: list(fields) for resource, fields in RESOURCE_REQUIRED_FIELDS.items()}
                                          if request["operation"] == "collect" else {})
    if request.get("date_preset"):
        scope["date_preset"] = request["date_preset"]
    if request.get("metric_profile"):
        scope["metric_profile"] = request["metric_profile"]
    return scope


def plan(request):
    request = validate(request)
    return {"request": request, "scope": planned_scope(request)}


def create_api():
    token = os.environ.get("ACCESS_TOKEN", "")
    if not token.strip():
        raise ProviderError("AUTH_REQUIRED", "ACCESS_TOKEN must be supplied through the process environment.")
    try:
        from facebook_business.api import FacebookAdsApi
        from facebook_business.session import FacebookSession
        version = importlib.metadata.version("facebook-business")
    except (ImportError, importlib.metadata.PackageNotFoundError):
        raise ProviderError("SDK_UNAVAILABLE", "Run the provider with the installed Meta CLI's Python environment.") from None
    return FacebookAdsApi(FacebookSession(access_token=token, timeout=TIMEOUT), enable_debug_logger=False), version


def safe_error(error):
    """Never stringify SDK/HTTP exceptions: their text contains URLs and params."""
    if isinstance(error, ProviderError):
        return error.detail
    from facebook_business.exceptions import FacebookRequestError
    from requests.exceptions import ConnectionError, Timeout
    if isinstance(error, FacebookRequestError):
        code, subcode, status = error.api_error_code(), error.api_error_subcode(), error.http_status()
        message = error.api_error_message()
        reduce_payload = (code == 1 and status == 500 and isinstance(message, str) and
                          "reduce the amount of data" in message.lower())
        rate_limited = code in RATE_LIMIT_CODES or status == 429
        retryable = not rate_limited and (error.api_transient_error() is True or
                                          status in (500, 502, 503, 504) or code in (1, 2))
        result = {"code": "API_ERROR", "message": "Meta rejected the reporting request.", "retryable": retryable}
        if rate_limited:
            result["rate_limited"] = True
        if reduce_payload:
            result["reduce_payload"] = True
        for key, value in (("api_code", code), ("api_subcode", subcode), ("http_status", status)):
            if type(value) is int:
                result[key] = value
        return result
    if isinstance(error, (Timeout, ConnectionError)):
        return {"code": "TRANSPORT_ERROR", "message": "Meta reporting transport failed.", "retryable": True}
    return {"code": "PROVIDER_ERROR", "message": "Meta reporting failed without a valid response.", "retryable": False}


def api_get(api, path, params, sleep, reduce_on_payload=False):
    for attempt in range(ATTEMPTS):
        try:
            response = api.call("GET", path, params=copy.deepcopy(params))
            status = response.status()
            if type(status) is not int:
                raise ProviderError("MALFORMED_RESPONSE", "Meta response omitted its HTTP status.")
            if not 200 <= status < 300:
                raise ProviderError("HTTP_ERROR", "Meta returned an unsuccessful HTTP status.",
                                    http_status=status, retryable=status in (500, 502, 503, 504),
                                    **({"rate_limited": True} if status == 429 else {}))
            body = response.json()
            if not isinstance(body, dict) or "error" in body:
                raise ProviderError("MALFORMED_RESPONSE", "Meta returned an invalid response object.")
            return body
        except Exception as error:
            detail = safe_error(error)
            if detail.get("reduce_payload") and (reduce_on_payload or path[-1] == "adcreatives"):
                detail["retryable"] = False
            if detail.get("retryable") and attempt < ATTEMPTS - 1:
                sleep(2 ** attempt)
                continue
            raise ProviderError(**{**detail, "attempts": attempt + 1}) from None


def account_record(row, expected=None):
    if not isinstance(row, dict) or not isinstance(row.get("id"), str) or not re.fullmatch(r"act_[1-9]\d*", row["id"]):
        raise ProviderError("ACCOUNT_MISMATCH", "Account response lacks a valid account identity.")
    if row.get("account_id") != row["id"][4:] or (expected and row["id"] != expected):
        raise ProviderError("ACCOUNT_MISMATCH", "Account response does not match the requested identity.")
    record = {field: row.get(field) for field in ACCOUNT_FIELDS}
    try:
        json.dumps(record, allow_nan=False)
    except (TypeError, ValueError, RecursionError):
        raise ProviderError("MALFORMED_RESPONSE", "Account response is not valid JSON data.") from None
    return record


def row_identity(row, resource, account_id, query=None, currency=None):
    if not isinstance(row, dict):
        raise ProviderError("INVALID_ROW", "Meta returned a row that is not an object.")
    try:
        json.dumps(row, allow_nan=False)
    except (TypeError, ValueError, RecursionError):
        raise ProviderError("INVALID_ROW", "Meta returned a row that is not valid JSON data.") from None
    if resource == "businesses":
        if not (isinstance(row.get("id"), str) and re.fullmatch(r"[1-9][0-9]{0,31}", row["id"])
                and isinstance(row.get("name"), str) and row["name"].strip() and len(row["name"]) <= 160):
            raise ProviderError("INVALID_ROW", "Invalid business identity.")
        return row["id"]
    if resource == "accounts":
        return account_record(row)["id"]
    if row.get("account_id") != account_id[4:]:
        raise ProviderError("ACCOUNT_MISMATCH", "A reporting row does not match the requested account.")
    if resource == "ads" and isinstance(row.get("creative"), dict):
        embedded_account = row["creative"].get("account_id")
        if embedded_account is not None and embedded_account != account_id[4:]:
            raise ProviderError("ACCOUNT_MISMATCH", "An embedded creative does not match the requested account.")
    required = [field for field in RESOURCE_REQUIRED_FIELDS[resource] if field != "account_id"] if not query else []
    if query:
        depth = LEVELS.index(query["level"])
        required.extend(level + "_id" for level in LEVELS[1:depth + 1])
        if any(row.get(level + "_id") for level in LEVELS[depth + 1:]):
            raise ProviderError("GRAIN_MISMATCH", "Insights returned a different entity level.")
        if row.get("account_currency") not in (None, currency):
            raise ProviderError("CURRENCY_MISMATCH", "Insights returned a different account currency.")
        try:
            start, stop = date_value(row.get("date_start")), date_value(row.get("date_stop"))
            if start > stop or (query["since"] and
                                (start < date_value(query["since"]) or stop > date_value(query["until"]))):
                raise ValueError("scope mismatch")
        except (ValueError, TypeError):
            raise ProviderError("DATE_MISMATCH", "Insights returned an invalid or out-of-scope date bucket.") from None
        if any(key not in row or row[key] is None for key in query["breakdowns"]):
            raise ProviderError("GRAIN_MISMATCH", "Insights omitted a requested breakdown dimension.")
    if any(not isinstance(row.get(key), str) or not re.fullmatch(r"[1-9]\d*", row[key]) for key in required):
        raise ProviderError("INVALID_ROW", "A reporting row is missing a required entity or parent ID.")
    identity = [row.get(key) for key in required] or [row["account_id"]]
    if query:
        identity += [row["date_start"], row["date_stop"]] + [row[key] for key in query["breakdowns"]]
    return json.dumps(identity, sort_keys=True, separators=(",", ":"), allow_nan=False)


def paginate(api, path, params, max_pages, resource, account_id=None, query=None, currency=None, sleep=time.sleep,
             wanted_fields=None, allow_payload_reduction=False, exclude_deleted=False):
    rows, errors, seen_cursors, seen_rows = [], [], set(), set()
    reductions = []
    exhausted = False
    can_reduce = resource == "creatives" or allow_payload_reduction
    for page_number in range(max_pages):
        try:
            while True:
                try:
                    body = api_get(api, path, params, sleep, reduce_on_payload=can_reduce)
                    break
                except ProviderError as error:
                    limit = params.get("limit")
                    if not can_reduce or not error.detail.get("reduce_payload") or type(limit) is not int or limit <= 1:
                        raise
                    smaller = 10 if limit > 10 else 1
                    reductions.append({"page": page_number + 1, "from": limit, "to": smaller,
                                       "reason": "META_REDUCE_PAYLOAD"})
                    params = {**params, "limit": smaller}
            if not isinstance(body.get("data"), list):
                raise ProviderError("MALFORMED_RESPONSE", "Meta edge response is missing its data array.")
            for row in body["data"]:
                try:
                    identity = row_identity(row, resource, account_id, query, currency)
                    if exclude_deleted and resource in RESOURCE_STATUSES and row.get("effective_status") == "DELETED":
                        continue
                    if identity in seen_rows:
                        raise ProviderError("DUPLICATE_ROW", "Meta repeated a reporting row in the same query.")
                    seen_rows.add(identity)
                    fields = (query["fields"] + query["breakdowns"] if query else
                              ACCOUNT_FIELDS if resource == "accounts" else wanted_fields or params["fields"])
                    wanted = {field.split("{", 1)[0] for field in fields}
                    rows.append({key: value for key, value in row.items() if key in wanted})
                except ProviderError as error:
                    if len(errors) < 100:
                        errors.append(error.detail)
            paging = body.get("paging", {})
            if not isinstance(paging, dict):
                raise ProviderError("MALFORMED_PAGING", "Meta returned invalid pagination metadata.")
            next_page = paging.get("next")
            if next_page is None:
                exhausted = True
                break
            if not isinstance(next_page, str) or not next_page:
                raise ProviderError("MALFORMED_PAGING", "Meta returned an invalid next-page marker.")
            cursors = paging.get("cursors")
            after = cursors.get("after") if isinstance(cursors, dict) else None
            if not isinstance(after, str) or not after or len(after) > 8192 or any(ord(char) < 32 for char in after):
                raise ProviderError("MALFORMED_PAGING", "Meta continuation lacks a valid after cursor.")
            if after in seen_cursors:
                raise ProviderError("PAGINATION_LOOP", "Meta repeated a pagination cursor.")
            seen_cursors.add(after)
            if page_number + 1 == max_pages:
                raise ProviderError("PAGE_LIMIT", "Collection stopped at max_pages before pagination was exhausted.")
            params = {**params, "after": after}
        except ProviderError as error:
            errors.append(error.detail)
            break
    return {"status": "partial" if rows and errors else "unavailable" if errors else "complete",
            "pagination_exhausted": exhausted, "rows": rows, "errors": errors,
            **({"page_size_reductions": reductions} if reductions else {})}


def redact(value, token=""):
    if isinstance(value, dict):
        return {key: redact(item, token) for key, item in value.items()
                if key.lower() not in {"access_token", "appsecret_proof", "authorization"}}
    if isinstance(value, list):
        return [redact(item, token) for item in value]
    if isinstance(value, str):
        if token:
            value = value.replace(token, "[REDACTED]")
        return re.sub(r"(?i)([?&](?:access_token|appsecret_proof)=)[^&#\s]*", r"\1[REDACTED]", value)
    return value


def fetch_node(api, node_id, fields, resource, account_id, sleep, wanted_fields=None, reduce_on_payload=False):
    row = api_get(api, (node_id,), {"fields": list(fields)}, sleep, reduce_on_payload=reduce_on_payload)
    if not isinstance(row, dict):
        raise ProviderError("INVALID_ROW", "Meta returned a node that is not an object.")
    row_identity(row, resource, account_id)
    if row.get("id") != node_id:
        raise ProviderError("INVALID_ROW", "Meta returned a node with a different entity ID.")
    if resource in RESOURCE_STATUSES and row.get("effective_status") == "DELETED":
        return None
    wanted = {field.split("{", 1)[0] for field in (wanted_fields or fields)}
    return {key: value for key, value in row.items() if key in wanted}


def _collect_insights(api, account_id, account, request, sleep, throttled, skipped, limited):
    insights = []
    for level in request["levels"]:
        fields = list(INSIGHT_FIELDS) + list(METRIC_PROFILES[request.get("metric_profile", "legacy")])
        for entity in LEVELS[1:LEVELS.index(level) + 1]:
            fields.extend((entity + "_id", entity + "_name"))
        query = {"account_id": account_id, "since": request["since"], "until": request["until"],
                 "level": level, "fields": fields, "breakdowns": request["breakdowns"], "time_increment": "all_days",
                 "attribution": request["attribution"], "action_report_time": request["action_report_time"]}
        params = {"fields": fields, "level": level, "breakdowns": request["breakdowns"], "time_increment": "all_days",
                  "limit": PAGE_SIZE, "action_report_time": request["action_report_time"], **request["attribution"]}
        if request.get("date_preset"):
            query["date_preset"] = params["date_preset"] = request["date_preset"]
        else:
            params["time_range"] = {"since": request["since"], "until": request["until"]}
        result = skipped() if throttled else paginate(
            api, (account_id, "insights"), params, request["max_pages"], "insights",
            account_id=account_id, query=query, currency=account["currency"], sleep=sleep)
        throttled = throttled or limited(result)
        insights.append({"query": query, "coverage": {key: result[key] for key in ("status", "pagination_exhausted")},
                         "rows": result["rows"], "errors": result["errors"]})
    return insights, throttled


def _finalize_scoped_resource(result, query, dependencies=()):
    errors = result["errors"]
    rows = result["rows"]
    already_skipped = any(error.get("code") == "RATE_LIMITED_SKIPPED" for error in errors)
    if not already_skipped:
        for ok, code, message in dependencies:
            if not ok:
                errors.append({"code": code, "message": message})
                result["pagination_exhausted"] = False
    if any(error.get("rate_limited") or error.get("code") in ("RATE_LIMITED_SKIPPED", "PAGE_LIMIT", "TRANSPORT_ERROR")
           for error in errors):
        result["pagination_exhausted"] = False
    incomplete = bool(errors) or not result["pagination_exhausted"]
    result["status"] = "partial" if rows and incomplete else "unavailable" if incomplete else "complete"
    result["query"] = query
    result["observed_fields"] = sorted({key for row in rows for key in row})
    return result


def _is_complete(result):
    return result["status"] == "complete" and result["pagination_exhausted"] is True


def _fetch_edge_with_core_fallback(api, account_id, resource, edge, params, max_pages, fields, sleep, limited,
                                   allow_payload_reduction=False, exclude_deleted=False):
    result = paginate(api, (account_id, edge), params, max_pages, resource, account_id=account_id, sleep=sleep,
                      wanted_fields=list(fields), allow_payload_reduction=allow_payload_reduction,
                      exclude_deleted=exclude_deleted)
    throttled = limited(result)
    fetched_fields = list(fields)
    if not throttled and not result["rows"] and any(error.get("api_code") in (100, 200) for error in result["errors"]):
        fetched_fields = list(RESOURCE_REQUIRED_FIELDS[resource])
        core = paginate(api, (account_id, edge), {**params, "fields": fetched_fields}, max_pages, resource,
                        account_id=account_id, sleep=sleep, wanted_fields=list(fields), exclude_deleted=exclude_deleted)
        core["errors"] = result["errors"] + core["errors"]
        core["status"] = "partial" if core["rows"] else "unavailable"
        result = core
        throttled = limited(result)
    return result, fetched_fields, throttled


def _fetch_node_with_fallback(api, node_id, resource, account_id, fields, sleep, fetched_fields, errors,
                              expand_inline=False, expanded_fields=None):
    """Fetch a single node with bounded inline-creative and core-field fallbacks.
    Returns (row, was_expanded, fallback_creative_id, rate_limited).
    """
    req_fields = expanded_fields if (expand_inline and expanded_fields) else fields
    try:
        row = fetch_node(api, node_id, req_fields, resource, account_id, sleep,
                         wanted_fields=fields, reduce_on_payload=bool(expand_inline and expanded_fields))
        return row, bool(row is not None and expand_inline and expanded_fields), None, False
    except ProviderError as error:
        if error.detail.get("rate_limited"):
            errors.append(error.detail)
            return None, False, None, True
        if expand_inline and expanded_fields and (error.detail.get("reduce_payload") or error.detail.get("api_code") in (100, 200)):
            try:
                row = fetch_node(api, node_id, fields, resource, account_id, sleep, wanted_fields=fields)
                cid = row["creative"]["id"] if (row and isinstance(row.get("creative"), dict) and row["creative"].get("id")) else None
                return row, False, cid, False
            except ProviderError as plain_error:
                error = plain_error
                if error.detail.get("rate_limited"):
                    errors.append(error.detail)
                    return None, False, None, True
        if error.detail.get("api_code") in (100, 200):
            errors.append(error.detail)
            core_fields = list(RESOURCE_REQUIRED_FIELDS[resource])
            try:
                core_row = fetch_node(api, node_id, core_fields, resource, account_id, sleep, wanted_fields=fields)
                if core_row is not None:
                    fetched_fields[:] = core_fields
                return core_row, False, None, False
            except ProviderError as core_error:
                errors.append(core_error.detail)
                return None, False, None, bool(core_error.detail.get("rate_limited"))
        errors.append(error.detail)
        return None, False, None, False


def _collect_scoped_inventory(api, account_id, request, target_ids, incomplete_insight_levels, sleep, throttled,
                              skipped, limited, scan_active_edges=True):
    profile = request.get("metric_profile", "legacy")
    fields_by_resource = inventory_fields(profile)

    def fetch_missing_nodes(resource, result, missing_ids, fields, fetched_fields, expand_inline=False,
                            expanded_fields=None):
        nonlocal throttled
        seen_ids = {row["id"] for row in result["rows"]}
        expanded_ids, fallback_cids = set(), set()
        for node_id in sorted(missing_ids - seen_ids):
            if throttled:
                result["errors"].append(skipped()["errors"][0])
                result["pagination_exhausted"] = False
                break
            row, was_expanded, fallback_cid, rate_limited = _fetch_node_with_fallback(
                api, node_id, resource, account_id, fields, sleep, fetched_fields, result["errors"],
                expand_inline=expand_inline, expanded_fields=expanded_fields)
            if rate_limited:
                throttled = True
                result["pagination_exhausted"] = False
            if row is not None:
                result["rows"].append(row)
                seen_ids.add(row["id"])
                if was_expanded:
                    expanded_ids.add(row["id"])
                if fallback_cid:
                    fallback_cids.add(fallback_cid)
        return expanded_ids, fallback_cids

    def empty_result():
        return {"status": "complete", "pagination_exhausted": True, "rows": [], "errors": []}

    def scoped_query(resource, fields, fetched_fields, limit, extra_count, edge=None):
        query = {"account_id": account_id, "edge": edge or resource, "inventory_scope": "active_or_spent",
                 "fields": list(fields), "fetched_fields": list(fetched_fields), "requested_extra_ids": extra_count}
        if resource in ACTIVE_RESOURCE_STATUSES:
            query["excluded_statuses"] = ["DELETED"]
            if scan_active_edges:
                query["effective_status"] = list(ACTIVE_RESOURCE_STATUSES[resource])
                query["limit"] = limit
        return query

    # 1. Ads + inline creative expansion (avoids scanning lifetime /act_<id>/adcreatives).
    ads_fields = list(fields_by_resource["ads"])
    creative_fields = list(fields_by_resource["creatives"])
    expanded_ads_fields = [f"creative{{{','.join(creative_fields)}}}" if field == "creative{id}" else field
                           for field in ads_fields]
    ads_fetched = list(ads_fields)
    expand_inline = True
    ads_limit = 25
    expanded_ad_ids, fallback_creative_ids = set(), set()
    if throttled:
        ads_res = _finalize_scoped_resource(skipped(), scoped_query("ads", ads_fields, ads_fetched, ads_limit, 0))
        creatives_res = _finalize_scoped_resource(
            skipped(),
            {"account_id": account_id, "edge": "ads.creative", "inventory_scope": "active_or_spent",
             "fields": creative_fields, "fetched_fields": list(creative_fields), "referenced_creative_ids": 0},
        )
    else:
        if scan_active_edges:
            ads_params = {"fields": expanded_ads_fields, "limit": 25, "effective_status": list(ACTIVE_RESOURCE_STATUSES["ads"])}
            ads_res = paginate(api, (account_id, "ads"), ads_params, request["max_pages"], "ads",
                               account_id=account_id, sleep=sleep, wanted_fields=ads_fields,
                               allow_payload_reduction=True, exclude_deleted=True)
            throttled = throttled or limited(ads_res)
            hit_reduce = any(error.get("reduce_payload") for error in ads_res["errors"])
            hit_denied = not ads_res["rows"] and any(error.get("api_code") in (100, 200) for error in ads_res["errors"])
            if not throttled and (hit_denied or hit_reduce):
                # Retry active ads without inline creative expansion before falling back to core ad fields.
                prior_rows = list(ads_res["rows"])
                prior_non_fallback_errors = [
                    error for error in ads_res["errors"]
                    if not (error.get("reduce_payload") or (hit_denied and error.get("api_code") in (100, 200)))
                ]
                prior_reductions = ads_res.get("page_size_reductions")
                if prior_rows:
                    expanded_ad_ids.update(row["id"] for row in prior_rows)
                expand_inline = False
                ads_limit = PAGE_SIZE
                plain_params = {"fields": ads_fields, "limit": PAGE_SIZE, "effective_status": list(ACTIVE_RESOURCE_STATUSES["ads"])}
                plain_res, ads_fetched, edge_throttled = _fetch_edge_with_core_fallback(
                    api, account_id, "ads", "ads", plain_params, request["max_pages"], ads_fields, sleep, limited,
                    exclude_deleted=True)
                throttled = throttled or edge_throttled
                seen_ids = {row["id"] for row in prior_rows}
                merged_rows = prior_rows + [row for row in plain_res["rows"] if row["id"] not in seen_ids]
                merged_errors = prior_non_fallback_errors + plain_res["errors"]
                merged_exhausted = (not prior_non_fallback_errors) and plain_res["pagination_exhausted"]
                incomplete = bool(merged_errors) or not merged_exhausted
                ads_res = {
                    "status": "partial" if merged_rows and incomplete else "unavailable" if incomplete else "complete",
                    "pagination_exhausted": merged_exhausted,
                    "rows": merged_rows,
                    "errors": merged_errors,
                    **({"page_size_reductions": prior_reductions} if prior_reductions else {}),
                }
        else:
            ads_res = empty_result()
        if expand_inline:
            expanded_ad_ids.update(row["id"] for row in ads_res["rows"])
        missing_ads = set(target_ids["ads"]) - {row["id"] for row in ads_res["rows"]}
        node_expanded, node_fallback_cids = fetch_missing_nodes(
            "ads", ads_res, missing_ads, ads_fields, ads_fetched,
            expand_inline=expand_inline, expanded_fields=expanded_ads_fields)
        expanded_ad_ids.update(node_expanded)
        fallback_creative_ids.update(node_fallback_cids)

        # Extract embedded creatives and normalize ad.creative back to {"id": ...}.
        creatives_rows, creatives_errors = [], []
        seen_creative_ids, referenced_creative_ids = set(), set()
        creative_wanted = {field.split("{", 1)[0] for field in creative_fields}
        for ad_row in ads_res["rows"]:
            raw_creative = ad_row.get("creative")
            if not isinstance(raw_creative, dict):
                continue
            cid = raw_creative.get("id")
            if not isinstance(cid, str) or not re.fullmatch(r"[1-9]\d*", cid):
                continue
            referenced_creative_ids.add(cid)
            ad_row["creative"] = {"id": cid}
            if ad_row["id"] in expanded_ad_ids:
                if cid in seen_creative_ids:
                    continue
                c_row = {key: value for key, value in raw_creative.items() if key in creative_wanted}
                if c_row.get("account_id") is None:
                    c_row["account_id"] = account_id[4:]
                try:
                    row_identity(c_row, "creatives", account_id)
                    seen_creative_ids.add(cid)
                    creatives_rows.append(c_row)
                except ProviderError as error:
                    seen_creative_ids.add(cid)
                    if len(creatives_errors) < 100:
                        creatives_errors.append(error.detail)
            else:
                if cid in seen_creative_ids:
                    continue
                fallback_creative_ids.add(cid)

        # Fetch any creatives that could not be expanded inline.
        creatives_fetched = list(creative_fields)
        used_node_fallback = bool(fallback_creative_ids - seen_creative_ids)
        for cid in sorted(fallback_creative_ids - seen_creative_ids):
            if throttled:
                creatives_errors.append(skipped()["errors"][0])
                break
            c_row, _, _, rate_limited = _fetch_node_with_fallback(
                api, cid, "creatives", account_id, creative_fields, sleep, creatives_fetched, creatives_errors)
            if rate_limited:
                throttled = True
            if c_row is not None:
                seen_creative_ids.add(cid)
                creatives_rows.append(c_row)

        ads_deps = [(not ("ad" in incomplete_insight_levels), "UPSTREAM_INSIGHTS_INCOMPLETE",
                     "Scoped ads inventory could not verify all spent ads because ad-level Insights was incomplete.")] if scan_active_edges else ()
        _finalize_scoped_resource(
            ads_res,
            scoped_query("ads", ads_fields, ads_fetched, ads_limit, len(missing_ads),
                         edge="ads" if scan_active_edges else "ad_nodes"),
            dependencies=ads_deps,
        )
        missing_creatives = referenced_creative_ids - {row["id"] for row in creatives_rows}
        creatives_res = _finalize_scoped_resource(
            {"status": "complete", "pagination_exhausted": True, "rows": creatives_rows, "errors": creatives_errors},
            {"account_id": account_id,
             "edge": "creative_nodes" if (used_node_fallback and not expand_inline) else "ads.creative",
             "inventory_scope": "active_or_spent", "fields": creative_fields, "fetched_fields": creatives_fetched,
             "referenced_creative_ids": len(referenced_creative_ids)},
            dependencies=[
                (_is_complete(ads_res), "PARENT_ADS_INCOMPLETE",
                 "Creatives were resolved only from incomplete ads inventory."),
                (not missing_creatives, "MISSING_REFERENCED_CREATIVE",
                 "One or more retained ads reference a creative that was excluded or unavailable."),
            ],
        )

    def collect_edge_and_missing(resource, needed_ids, dependencies, required_parent_ids=()):
        nonlocal throttled
        fields = list(fields_by_resource[resource])
        fetched = list(fields)
        if throttled:
            return _finalize_scoped_resource(
                skipped(), scoped_query(resource, fields, fetched, PAGE_SIZE, 0,
                                        edge=resource if scan_active_edges else f"{resource[:-1]}_nodes"))
        if scan_active_edges:
            params = {"fields": fields, "limit": PAGE_SIZE, "effective_status": list(ACTIVE_RESOURCE_STATUSES[resource])}
            res, fetched, edge_throttled = _fetch_edge_with_core_fallback(
                api, account_id, resource, resource, params, request["max_pages"], fields, sleep, limited,
                exclude_deleted=True)
            throttled = throttled or edge_throttled
        else:
            res = empty_result()
        missing = needed_ids - {row["id"] for row in res["rows"]}
        fetch_missing_nodes(resource, res, missing, fields, fetched)
        present_ids = {row["id"] for row in res["rows"]}
        missing_parents = set(required_parent_ids) - present_ids
        all_deps = list(dependencies)
        if missing_parents:
            all_deps.append((False, "MISSING_PARENT_ENTITY",
                             f"One or more retained child rows reference a {resource[:-1]} that was excluded or unavailable."))
        return _finalize_scoped_resource(
            res,
            scoped_query(resource, fields, fetched, PAGE_SIZE, len(missing),
                         edge=resource if scan_active_edges else f"{resource[:-1]}_nodes"),
            dependencies=all_deps,
        )

    # 2. Ad sets (active + observed in Insights + parents of fetched ads).
    child_adset_ids = {row["adset_id"] for row in ads_res["rows"] if row.get("adset_id")}
    needed_adsets = set(target_ids["adsets"]) | child_adset_ids
    adset_deps = [
        (not ({"adset", "ad"} & incomplete_insight_levels), "UPSTREAM_INSIGHTS_INCOMPLETE",
         "Scoped adsets inventory could not verify all spent ad sets because Insights was incomplete."),
        (_is_complete(ads_res), "CHILD_INVENTORY_INCOMPLETE",
         "Scoped adsets inventory could not verify all parent ad sets because ads inventory was incomplete."),
    ] if scan_active_edges else [
        (_is_complete(ads_res), "CHILD_INVENTORY_INCOMPLETE",
         "Delta adsets resolution could not verify all parent ad sets because delta ads resolution was incomplete."),
    ]
    adsets_res = collect_edge_and_missing("adsets", needed_adsets, adset_deps, required_parent_ids=child_adset_ids)

    # 3. Campaigns (active + observed in Insights + parents of fetched ad sets and ads).
    child_campaign_ids = ({row["campaign_id"] for row in adsets_res["rows"] if row.get("campaign_id")} |
                          {row["campaign_id"] for row in ads_res["rows"] if row.get("campaign_id")})
    needed_campaigns = set(target_ids["campaigns"]) | child_campaign_ids
    campaign_deps = [
        (not ({"campaign", "adset", "ad"} & incomplete_insight_levels), "UPSTREAM_INSIGHTS_INCOMPLETE",
         "Scoped campaigns inventory could not verify all spent campaigns because Insights was incomplete."),
        (_is_complete(adsets_res) and _is_complete(ads_res), "CHILD_INVENTORY_INCOMPLETE",
         "Scoped campaigns inventory could not verify all parent campaigns because child inventory was incomplete."),
    ] if scan_active_edges else [
        (_is_complete(adsets_res) and _is_complete(ads_res), "CHILD_INVENTORY_INCOMPLETE",
         "Delta campaigns resolution could not verify all parent campaigns because child resolution was incomplete."),
    ]
    campaigns_res = collect_edge_and_missing("campaigns", needed_campaigns, campaign_deps, required_parent_ids=child_campaign_ids)

    return {"campaigns": campaigns_res, "adsets": adsets_res, "ads": ads_res, "creatives": creatives_res}, throttled


def _collect_active_or_spent(api, account_id, request, insights, sleep, throttled, skipped, limited):
    insight_ids = {"campaigns": set(), "adsets": set(), "ads": set()}
    incomplete_insight_levels = set()
    for envelope in insights:
        cov = envelope["coverage"]
        if cov["status"] != "complete" or not cov["pagination_exhausted"]:
            incomplete_insight_levels.add(envelope["query"]["level"])
        for row in envelope["rows"]:
            for resource, key in (("campaigns", "campaign_id"), ("adsets", "adset_id"), ("ads", "ad_id")):
                value = row.get(key)
                if isinstance(value, str) and re.fullmatch(r"[1-9]\d*", value):
                    insight_ids[resource].add(value)
    return _collect_scoped_inventory(api, account_id, request, insight_ids, incomplete_insight_levels, sleep, throttled,
                                     skipped, limited, scan_active_edges=True)


def run(request, api=None, sdk_version=None, sleep=time.sleep):
    request = validate(request)
    started = utc_now()
    if api is None:
        api, sdk_version = create_api()
    source = {"kind": "META_BUSINESS_SDK", "sdk_version": sdk_version,
              "api_version": api._api_version, "effective_api_version": None, "started_at": started}
    if request["operation"] == "business_accounts":
        # /me/adaccounts is not proof of a relationship with a specific business.
        business_id = request["business_id"]
        response = {"business_id": business_id, "source": source, "accounts": []}
        for edge in ("owned_ad_accounts", "client_ad_accounts"):
            page = paginate(api, (business_id, edge), {"fields": list(ACCOUNT_FIELDS), "limit": PAGE_SIZE},
                            100, "accounts", sleep=sleep)
            if page["errors"] or page["status"] != "complete" or not page["pagination_exhausted"]:
                details = next((e for e in page["errors"] if e.get("http_status") == 403 or
                                e.get("api_code") in (10, 200)), {})
                raise ProviderError("API_ERROR", "Incomplete business membership.",
                                    rate_limited=any(e.get("rate_limited") for e in page["errors"]),
                                    **{k: details[k] for k in ("http_status", "api_code") if k in details})
            response["accounts"].extend({"id": row["id"], "relationship": edge,
                                         "status": row.get("account_status")} for row in page["rows"])
        response["complete"] = True
    elif request["operation"] == "business":
        # Name refresh for a declared ID only. A Graph node lookup is not proof of membership.
        business_id = request["business_id"]
        row = api_get(api, (business_id,), {"fields": ["id", "name"]}, sleep)
        if row_identity(row, "businesses", None) != business_id:
            raise ProviderError("INVALID_ROW", "Business identity mismatch.")
        response = {"businesses": [{"id": business_id, "name": row["name"]}], "source": source,
                    "coverage": {"status": "complete", "pagination_exhausted": True}, "errors": []}
    elif request["operation"] in ("accounts", "businesses"):
        resource = request["operation"]
        edge, fields = ("businesses", ["id", "name"]) if resource == "businesses" else ("adaccounts", list(ACCOUNT_FIELDS))
        result = paginate(api, ("me", edge), {"fields": fields, "limit": PAGE_SIZE},
                          request["max_pages"], resource, sleep=sleep)
        response = {resource: result.pop("rows"), "coverage": {key: result[key] for key in ("status", "pagination_exhausted")},
                    "errors": result["errors"], "source": source}
    else:
        account_id = request["account_id"]
        account = account_record(api_get(api, (account_id,), {"fields": list(ACCOUNT_FIELDS)}, sleep), account_id)
        # Reporting context is required; do not publish an apparently complete unknown-currency report.
        if not all(isinstance(account[field], str) and account[field].strip() for field in ("currency", "timezone_name")):
            raise ProviderError("ACCOUNT_CONTEXT_UNAVAILABLE", "Account response omitted currency or timezone.")
        if not isinstance(account["name"], str) or not account["name"].strip():
            account["name"] = account_id
        scope = planned_scope(request)
        response = {"schema_version": 1, "source": source, "account": account, "scope": scope, "resources": {}, "insights": []}
        throttled = False

        def skipped():
            return {"status": "unavailable", "pagination_exhausted": False, "rows": [], "errors": [
                {"code": "RATE_LIMITED_SKIPPED", "retryable": True,
                 "message": "Not requested after a Meta rate limit in this run; retry later."}]}

        def limited(result):
            return any(error.get("rate_limited") for error in result["errors"])

        if request["operation"] == "resolve_entities":
            response["resources"], throttled = _collect_scoped_inventory(
                api, account_id, request,
                {k: set(v) for k, v in request["entity_ids"].items()},
                set(), sleep, throttled, skipped, limited, scan_active_edges=request["scan_active_edges"])
        elif request["operation"] == "collect" and request.get("inventory_scope") == "active_or_spent":
            response["insights"], throttled = _collect_insights(api, account_id, account, request, sleep, throttled, skipped, limited)
            response["resources"], throttled = _collect_active_or_spent(
                api, account_id, request, response["insights"], sleep, throttled, skipped, limited)
        else:
            if request["operation"] == "collect":
                for resource, fields in inventory_fields(request.get("metric_profile", "legacy")).items():
                    edge = "adcreatives" if resource == "creatives" else resource
                    # Full creative payloads at 100 rows fail with "reduce the amount of data".
                    params = {"fields": list(fields), "limit": 25 if resource == "creatives" else PAGE_SIZE}
                    if resource in RESOURCE_STATUSES:
                        params["effective_status"] = list(RESOURCE_STATUSES[resource])
                    if throttled:
                        result, fetched_fields = skipped(), list(fields)
                    else:
                        result, fetched_fields, edge_throttled = _fetch_edge_with_core_fallback(
                            api, account_id, resource, edge, params, request["max_pages"], fields, sleep, limited)
                        throttled = throttled or edge_throttled
                    result["query"] = {"account_id": account_id, "edge": edge, **params, "fetched_fields": fetched_fields}
                    if resource in RESOURCE_STATUSES:
                        result["query"]["excluded_statuses"] = ["DELETED"]
                    result["observed_fields"] = sorted({key for row in result["rows"] for key in row})
                    response["resources"][resource] = result
            response["insights"], throttled = _collect_insights(api, account_id, account, request, sleep, throttled, skipped, limited)
        if throttled:
            source["rate_limited"] = True
    source["finished_at"] = utc_now()
    return redact(response, os.environ.get("ACCESS_TOKEN", ""))


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate key")
        result[key] = value
    return result


def main():
    try:
        plan_only = sys.argv[1:] == ["--plan"]
        if len(sys.argv) != 1 and not plan_only:
            raise ProviderError("INVALID_REQUEST", "Pass the JSON request on stdin; only --plan is supported as an option.")
        raw = sys.stdin.read(65537)
        if len(raw) > 65536:
            raise ProviderError("INVALID_REQUEST", "JSON request exceeds 64 KiB.")
        try:
            request = json.loads(raw, object_pairs_hook=unique_object,
                                 parse_constant=lambda value: (_ for _ in ()).throw(ValueError("nonfinite")))
        except (ValueError, RecursionError):
            raise ProviderError("INVALID_REQUEST", "stdin must contain one valid JSON request without duplicate keys.") from None
        result, status = plan(request) if plan_only else run(request), 0
    except ProviderError as error:
        result, status = {"error": error.detail}, 1
    except Exception:
        result, status = {"error": {"code": "PROVIDER_ERROR", "message": "Meta reporting provider failed safely."}}, 1
    try:
        payload = json.dumps(result, ensure_ascii=True, allow_nan=False, separators=(",", ":"))
    except (TypeError, ValueError, RecursionError):
        payload = '{"error":{"code":"PROVIDER_ERROR","message":"Meta reporting response could not be encoded safely."}}'
        status = 1
    print(payload)
    return status


if __name__ == "__main__":
    sys.exit(main())
