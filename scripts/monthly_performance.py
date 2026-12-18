#!/usr/bin/env python3
"""Month-by-month spend, clicks, conversions and cost per conversion. Read-only.

Give it a CSV of the leads sales accepted (one row per lead, with a date column) and it
also reports cost per accepted lead, which is the number that matters:
  CPL = Ads spend / leads sales accepted from Ads

Usage:
  python scripts/monthly_performance.py --months 6
  python scripts/monthly_performance.py --months 6 --leads leads.csv --lead-date-col "Created" --lead-source-col Source --lead-source google
"""
import argparse
import csv
import datetime as dt
from collections import Counter

import _common  # noqa: F401
from adskit.analyze import monthly
from adskit.client import customer_id, get_client
from adskit.query import money, rows, write_csv


def read_leads(path, date_col, source_col=None, source=None):
    counts = Counter()
    with open(path, newline="", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            if source_col and source and source.lower() not in (r.get(source_col) or "").lower():
                continue
            raw = (r.get(date_col) or "").strip()
            for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%m/%d/%Y", "%d %b %Y", "%Y-%m-%d %H:%M:%S"):
                try:
                    counts[dt.datetime.strptime(raw[:19], fmt).strftime("%Y-%m")] += 1
                    break
                except ValueError:
                    continue
    return dict(counts)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--customer-id")
    ap.add_argument("--months", type=int, default=6)
    ap.add_argument("--leads", help="CSV of accepted leads")
    ap.add_argument("--lead-date-col", default="date")
    ap.add_argument("--lead-source-col")
    ap.add_argument("--lead-source", help="only count leads whose source contains this, e.g. google")
    ap.add_argument("--out", default="monthly_performance.csv")
    a = ap.parse_args()
    cid = customer_id(a.customer_id)
    today = dt.date.today()
    start = (today.replace(day=1) - dt.timedelta(days=31 * (a.months - 1))).replace(day=1)
    gaql = f"""
        SELECT segments.month, campaign.name, metrics.cost_micros, metrics.clicks,
               metrics.impressions, metrics.conversions
        FROM campaign
        WHERE segments.date BETWEEN '{start}' AND '{today}'"""
    data = [{"month": r["segments.month"], "campaign": r["campaign.name"], "cost": money(r["metrics.cost_micros"]),
             "clicks": r["metrics.clicks"], "impressions": r["metrics.impressions"],
             "conversions": r["metrics.conversions"]} for r in rows(get_client(), cid, gaql)]
    leads = read_leads(a.leads, a.lead_date_col, a.lead_source_col, a.lead_source) if a.leads else None
    table = monthly(data, leads)
    write_csv(a.out, table)
    cols = list(table[0].keys()) if table else []
    print("  ".join(f"{c:>14}" for c in cols))
    for row in table:
        print("  ".join(f"{('-' if v is None else v):>14}" for v in row.values()))
    print(f"-> {a.out}. The current month is partial.")


if __name__ == "__main__":
    main()
