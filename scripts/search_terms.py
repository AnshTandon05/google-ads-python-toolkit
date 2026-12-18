#!/usr/bin/env python3
"""Pull the search terms report and flag waste. Read-only.

Writes every search term with its cost and conversions to a CSV, and a second CSV of
terms worth adding as negatives (wrong intent, or spend with no conversions).

Usage:
  python scripts/search_terms.py --days 30 --waste 1000
  python scripts/search_terms.py --start 2027-01-01 --end 2027-01-31 --protect sd-wan firewall
"""
import argparse

import _common  # noqa: F401
from adskit.analyze import triage_search_terms
from adskit.client import customer_id, get_client
from adskit.query import date_range, money, rows, write_csv


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--customer-id")
    ap.add_argument("--days", type=int, default=30)
    ap.add_argument("--start")
    ap.add_argument("--end")
    ap.add_argument("--waste", type=float, default=1000, help="spend with zero conversions that counts as waste")
    ap.add_argument("--protect", nargs="*", default=[], help="words never to suggest as negatives (your product terms)")
    ap.add_argument("--out", default="search_terms.csv")
    a = ap.parse_args()
    cid = customer_id(a.customer_id)
    gaql = f"""
        SELECT search_term_view.search_term, search_term_view.status, campaign.name, ad_group.name,
               metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions
        FROM search_term_view
        WHERE {date_range(a)} AND metrics.impressions > 0
        ORDER BY metrics.cost_micros DESC"""
    data = [{"term": r["search_term_view.search_term"], "status": r["search_term_view.status"],
             "campaign": r["campaign.name"], "ad_group": r["ad_group.name"],
             "impressions": r["metrics.impressions"], "clicks": r["metrics.clicks"],
             "cost": money(r["metrics.cost_micros"]), "conversions": r["metrics.conversions"]}
            for r in rows(get_client(), cid, gaql)]
    write_csv(a.out, data)
    flagged, recurring = triage_search_terms(data, a.waste, protect=a.protect)
    neg = a.out.replace(".csv", "") + "_negatives_to_review.csv"
    write_csv(neg, flagged, ["term", "campaign", "ad_group", "cost", "clicks", "conversions", "reason", "suggested_negative"])
    total = sum(d["cost"] for d in data)
    waste = sum(f["cost"] for f in flagged)
    print(f"{len(data)} search terms, {total:,.0f} spent -> {a.out}")
    print(f"{len(flagged)} to review, {waste:,.0f} spent on them ({100 * waste / total if total else 0:.0f}%) -> {neg}")
    if recurring:
        print("Words recurring in wasted terms (phrase negative candidates):")
        for w, n in recurring:
            print(f'  "{w}" in {n} terms')
    print("Nothing was changed in the account. Review the file, then use scripts/negatives.py.")


if __name__ == "__main__":
    main()
