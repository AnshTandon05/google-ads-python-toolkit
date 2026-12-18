#!/usr/bin/env python3
"""A first look at an account: bidding against conversion volume, broad match, and spend with no results. Read-only.

Usage:
  python scripts/account_snapshot.py
  python scripts/account_snapshot.py --min-conversions 50
"""
import argparse

import _common  # noqa: F401
from adskit.analyze import snapshot
from adskit.client import customer_id, get_client
from adskit.query import money, rows, write_csv


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--customer-id")
    ap.add_argument("--min-conversions", type=float, default=30,
                    help="monthly conversions below which Smart Bidding is flagged")
    ap.add_argument("--out", default="campaigns_30d.csv")
    a = ap.parse_args()
    cid = customer_id(a.customer_id)
    client = get_client()
    campaigns = [{"campaign": r["campaign.name"], "status": r["campaign.status"],
                  "channel": r["campaign.advertising_channel_type"], "bidding": r["campaign.bidding_strategy_type"],
                  "daily_budget": money(r["campaign_budget.amount_micros"]), "cost": money(r["metrics.cost_micros"]),
                  "clicks": r["metrics.clicks"], "conversions": r["metrics.conversions"]}
                 for r in rows(client, cid, """
        SELECT campaign.name, campaign.status, campaign.advertising_channel_type, campaign.bidding_strategy_type,
               campaign_budget.amount_micros, metrics.cost_micros, metrics.clicks, metrics.conversions
        FROM campaign
        WHERE segments.date DURING LAST_30_DAYS AND campaign.status != 'REMOVED'""")]
    keywords = [{"campaign": r["campaign.name"], "match_type": r["ad_group_criterion.keyword.match_type"],
                 "status": r["ad_group_criterion.status"]}
                for r in rows(client, cid, """
        SELECT campaign.name, ad_group_criterion.keyword.match_type, ad_group_criterion.status
        FROM keyword_view
        WHERE campaign.status = 'ENABLED' AND ad_group.status = 'ENABLED'
          AND ad_group_criterion.negative = FALSE""")]
    write_csv(a.out, campaigns)
    print(f"{'Campaign':40} {'Channel':12} {'Bidding':24} {'Cost 30d':>10} {'Conv':>6}")
    for c in sorted(campaigns, key=lambda c: -c["cost"]):
        print(f"{c['campaign'][:40]:40} {c['channel'][:12]:12} {c['bidding'][:24]:24} {c['cost']:>10,.0f} {c['conversions']:>6g}")
    findings = snapshot(campaigns, keywords, a.min_conversions)
    print("\nFindings:" if findings else "\nNothing flagged.")
    for sev, msg in findings:
        print(f"  [{sev.upper()}] {msg}")


if __name__ == "__main__":
    main()
