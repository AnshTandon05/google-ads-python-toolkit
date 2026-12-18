#!/usr/bin/env python3
"""Month-to-date spend against your monthly ceiling, and Search campaigns that stopped serving. Read-only.

A Search campaign with zero impressions on a day it normally serves usually means the
budget or the prepaid balance ran out. That looks like a lead drop a week later.

Usage:
  python scripts/budget_pacing.py --ceiling 150000 --tax 0.18     # all-in ceiling including 18% GST
  python scripts/budget_pacing.py --ceiling 127000                  # media-only ceiling
"""
import argparse
import datetime as dt

import _common  # noqa: F401
from adskit.analyze import pacing
from adskit.client import customer_id, get_client
from adskit.query import money, rows


def ranges(starved):
    """Group (campaign, date) pairs into (campaign, first day, last day) runs."""
    out = []
    for camp, d in sorted(starved):
        day = dt.date.fromisoformat(d)
        if out and out[-1][0] == camp and dt.date.fromisoformat(out[-1][2]) + dt.timedelta(days=1) == day:
            out[-1] = (camp, out[-1][1], d)
        else:
            out.append((camp, d, d))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--customer-id")
    ap.add_argument("--ceiling", type=float, required=True, help="the month's budget in account currency")
    ap.add_argument("--tax", type=float, default=0.0, help="tax included in the ceiling, e.g. 0.18")
    ap.add_argument("--today", help="YYYY-MM-DD, for testing")
    a = ap.parse_args()
    cid = customer_id(a.customer_id)
    today = dt.date.fromisoformat(a.today) if a.today else dt.date.today()
    first = today.replace(day=1)
    if today == first:
        print("It's the first of the month: nothing to pace yet.")
        return
    gaql = f"""
        SELECT segments.date, campaign.name, campaign.advertising_channel_type, campaign.status,
               metrics.cost_micros, metrics.impressions
        FROM campaign
        WHERE segments.date BETWEEN '{first}' AND '{today - dt.timedelta(days=1)}'
          AND campaign.status = 'ENABLED'"""
    daily = [{"date": r["segments.date"], "campaign": r["campaign.name"],
              "channel": r["campaign.advertising_channel_type"], "cost": money(r["metrics.cost_micros"]),
              "impressions": r["metrics.impressions"]} for r in rows(get_client(), cid, gaql)]
    summary, starved = pacing(daily, a.ceiling, today, a.tax)
    for k, v in summary.items():
        print(f"  {k:24} {v}")
    if starved:
        print("\nSearch campaigns with zero impressions on these days (budget or balance ran out?):")
        for camp, start, end in ranges(starved):
            print(f"  {start}{' to ' + end if end != start else '':14}  {camp}")
    print("\nPrepaid account? Also set a low-balance alert in Billing: this script can't see the balance.")


if __name__ == "__main__":
    main()
