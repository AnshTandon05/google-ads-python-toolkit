#!/usr/bin/env python3
"""Add negative keywords to a shared negative list. The only script here that can change the account.

Three modes, safest first:
  (default)     print what would be added. No API call.
  --validate    send the change to Google with validate_only, so it is checked but not applied.
  --apply       add the keywords. Asks for confirmation unless --yes.

Input: a CSV with a `keyword` column and an optional `match_type` column (EXACT, PHRASE, BROAD;
default PHRASE). Brackets and quotes in the keyword set the match type too: [term] is exact,
"term" is phrase. The *_negatives_to_review.csv from search_terms.py works after you delete
the rows you want to keep (rename suggested_negative to keyword, or pass --column).

Usage:
  python scripts/negatives.py negatives.csv --list "Account exclusions"
  python scripts/negatives.py negatives.csv --list "Account exclusions" --validate
  python scripts/negatives.py negatives.csv --list "Account exclusions" --apply
"""
import argparse
import csv
import re
import sys

import _common  # noqa: F401


def parse(raw, default="PHRASE"):
    raw = raw.strip()
    if raw.startswith("[") and raw.endswith("]"):
        return raw[1:-1].strip().lower(), "EXACT"
    if raw.startswith('"') and raw.endswith('"'):
        return raw[1:-1].strip().lower(), "PHRASE"
    return raw.lower(), default.upper()


def read(path, column, default):
    out, seen = [], set()
    with open(path, newline="", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            if not (r.get(column) or "").strip():
                continue
            text, mt = parse(r[column], r.get("match_type") or default)
            if mt not in {"EXACT", "PHRASE", "BROAD"}:
                raise SystemExit(f"bad match type '{mt}' for '{text}'")
            if len(text) > 80 or len(text.split()) > 10:
                raise SystemExit(f"'{text}' is too long for a keyword (80 characters, 10 words)")
            if re.search(r"[!@%^*()={};~`<>?\\|,]", text):
                raise SystemExit(f"'{text}' has characters keywords can't contain")
            if (text, mt) not in seen:
                seen.add((text, mt))
                out.append((text, mt))
    return out


def main():
    ap = argparse.ArgumentParser(description="Add negatives to a shared negative keyword list.")
    ap.add_argument("csv")
    ap.add_argument("--list", required=True, help="name of the shared negative keyword list")
    ap.add_argument("--column", default="keyword")
    ap.add_argument("--match-type", default="PHRASE")
    ap.add_argument("--customer-id")
    ap.add_argument("--validate", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--yes", action="store_true")
    a = ap.parse_args()
    kws = read(a.csv, a.column, a.match_type)
    print(f"{len(kws)} negatives for list '{a.list}':")
    for t, m in kws:
        print(f"  {m:6} {t}")
    if not (a.validate or a.apply):
        print("\nDry run: nothing sent. Add --validate to check with Google, --apply to add them.")
        return 0

    from adskit.client import customer_id, get_client
    from adskit.query import rows
    cid = customer_id(a.customer_id)
    client = get_client()
    safe_name = a.list.replace("'", "\\'")
    found = rows(client, cid, f"""
        SELECT shared_set.resource_name, shared_set.name, shared_set.member_count
        FROM shared_set
        WHERE shared_set.type = 'NEGATIVE_KEYWORDS' AND shared_set.status = 'ENABLED'
          AND shared_set.name = '{safe_name}'""")
    if not found:
        raise SystemExit(f"No enabled negative keyword list called '{a.list}'. Create it in the UI first.")
    shared_set = found[0]["shared_set.resource_name"]
    existing = {(r["shared_criterion.keyword.text"].lower(), r["shared_criterion.keyword.match_type"])
                for r in rows(client, cid, f"""
        SELECT shared_criterion.keyword.text, shared_criterion.keyword.match_type
        FROM shared_criterion WHERE shared_set.resource_name = '{shared_set}'""")}
    new = [k for k in kws if k not in existing]
    print(f"\n{len(kws) - len(new)} already on the list, {len(new)} new.")
    if not new:
        return 0
    if a.apply and not a.yes:
        if input(f"Add {len(new)} negatives to '{a.list}'? Type yes: ").strip().lower() != "yes":
            print("Cancelled.")
            return 1
    ops = []
    for text, mt in new:
        op = client.get_type("SharedCriterionOperation")
        op.create.shared_set = shared_set
        op.create.keyword.text = text
        op.create.keyword.match_type = getattr(client.enums.KeywordMatchTypeEnum, mt)
        ops.append(op)
    req = client.get_type("MutateSharedCriteriaRequest")
    req.customer_id = cid
    req.operations.extend(ops)
    req.validate_only = not a.apply
    client.get_service("SharedCriterionService").mutate_shared_criteria(request=req)
    print("Validated by Google; nothing changed." if not a.apply else f"Added {len(new)} negatives.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
