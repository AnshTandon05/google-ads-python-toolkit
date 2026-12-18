"""Run GAQL and get plain dicts back.

rows(client, cid, gaql) streams the query and returns one dict per row, keyed by the
field paths in the SELECT clause ("campaign.name", "metrics.cost_micros"). Enums come
back as their names ("ENABLED"), and resource names as strings.
"""
import csv
import re


def select_fields(gaql):
    m = re.search(r"select\s+(.*?)\s+from\s", gaql, flags=re.I | re.S)
    if not m:
        raise ValueError("query has no SELECT ... FROM")
    return [f.strip() for f in m.group(1).split(",") if f.strip()]


def _value(obj, path):
    for part in path.split("."):
        obj = getattr(obj, part)
    name = getattr(obj, "name", None)
    if name is not None and isinstance(obj, int):      # proto-plus enums are IntEnums
        return name
    return obj


def rows(client, cid, gaql):
    fields = select_fields(gaql)
    service = client.get_service("GoogleAdsService")
    out = []
    for batch in service.search_stream(customer_id=cid, query=gaql):
        for row in batch.results:
            out.append({f: _value(row, f) for f in fields})
    return out


def money(micros):
    return round((micros or 0) / 1_000_000, 2)


def write_csv(path, records, fields=None):
    records = list(records)
    fields = fields or (list(records[0].keys()) if records else [])
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(records)
    return path


def date_range(args):
    """GAQL WHERE fragment from --days or --start/--end."""
    if getattr(args, "start", None) and getattr(args, "end", None):
        return f"segments.date BETWEEN '{args.start}' AND '{args.end}'"
    days = getattr(args, "days", 30)
    named = {7: "LAST_7_DAYS", 14: "LAST_14_DAYS", 30: "LAST_30_DAYS"}
    if days in named:
        return f"segments.date DURING {named[days]}"
    import datetime as dt
    end = dt.date.today() - dt.timedelta(days=1)
    start = end - dt.timedelta(days=days - 1)
    return f"segments.date BETWEEN '{start}' AND '{end}'"
