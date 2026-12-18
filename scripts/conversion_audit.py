#!/usr/bin/env python3
"""Audit conversion actions: what's primary, what it counts, and whether it matches real leads. Read-only.

Flags primary actions that are page views or engagement, lead actions counted many per
click, primaries that recorded nothing, several primaries at once, and a big gap between
reported conversions and leads sales accepted.

Usage:
  python scripts/conversion_audit.py --days 30
  python scripts/conversion_audit.py --days 30 --accepted-leads 14
"""
import argparse

import _common  # noqa: F401
from adskit.analyze import audit_conversions
from adskit.client import customer_id, get_client
from adskit.query import date_range, rows, write_csv


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--customer-id")
    ap.add_argument("--days", type=int, default=30)
    ap.add_argument("--start")
    ap.add_argument("--end")
    ap.add_argument("--accepted-leads", type=int, help="leads sales accepted from Ads in the same period")
    ap.add_argument("--out", default="conversion_actions.csv")
    a = ap.parse_args()
    cid = customer_id(a.customer_id)
    client = get_client()
    actions = [{"name": r["conversion_action.name"], "status": r["conversion_action.status"],
                "category": r["conversion_action.category"], "primary_for_goal": r["conversion_action.primary_for_goal"],
                "counting_type": r["conversion_action.counting_type"], "origin": r["conversion_action.origin"],
                "include_in_conversions": r["conversion_action.include_in_conversions_metric"],
                "type": r["conversion_action.type"]}
               for r in rows(client, cid, """
        SELECT conversion_action.name, conversion_action.status, conversion_action.category,
               conversion_action.primary_for_goal, conversion_action.counting_type, conversion_action.origin,
               conversion_action.include_in_conversions_metric, conversion_action.type
        FROM conversion_action
        WHERE conversion_action.status != 'REMOVED'""")]
    counts = {}
    for r in rows(client, cid, f"""
        SELECT segments.conversion_action_name, metrics.all_conversions
        FROM customer
        WHERE {date_range(a)}"""):
        name = r["segments.conversion_action_name"]
        counts[name] = counts.get(name, 0) + r["metrics.all_conversions"]
    for x in actions:
        x["conversions_in_period"] = round(counts.get(x["name"], 0), 1)
    write_csv(a.out, actions)
    print(f"{len(actions)} conversion actions -> {a.out}\n")
    for x in sorted(actions, key=lambda x: (not x["primary_for_goal"], x["name"])):
        tag = "PRIMARY  " if x["primary_for_goal"] else "secondary"
        print(f"  {tag}  {x['name'][:40]:40}  {x['category']:18}  {x['counting_type']:15}  {x['conversions_in_period']:>8g}")
    findings = audit_conversions(actions, counts, a.accepted_leads)
    print("\nFindings:" if findings else "\nNo problems found.")
    for sev, msg in findings:
        print(f"  [{sev.upper()}] {msg}")
    print("\nNext: docs/conversion-audit-checklist.md walks through fixing each finding.")


if __name__ == "__main__":
    main()
