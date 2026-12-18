"""Pure analysis functions. Inputs are lists of dicts; nothing here calls the API."""
import calendar
import datetime as dt
import re
from collections import Counter, defaultdict

# ---------------------------------------------------------------- search terms

JUNK_INTENT = ["free", "download", "pdf", "jobs", "job", "salary", "course", "training", "certification",
               "internship", "meaning", "what is", "wikipedia", "for home", "home wifi", "cheap", "crack",
               "login", "customer care", "tutorial", "interview questions", "syllabus", "resume"]
STOP = {"the", "a", "an", "for", "in", "of", "and", "to", "best", "india", "with", "vs", "on", "what", "is"}


def triage_search_terms(records, waste, junk=JUNK_INTENT, protect=()):
    """records: dicts with term, cost, clicks, conversions. Returns (flagged, recurring_words)."""
    flagged, words = [], Counter()
    for r in records:
        term = (r["term"] or "").strip().lower()
        if not term or any(p.lower() in term for p in protect):
            continue
        reason = None
        if any(re.search(r"(?<![a-z])" + re.escape(j) + r"(?![a-z])", term) for j in junk):
            reason = "unwanted intent"
        elif r["conversions"] == 0 and r["cost"] >= waste:
            reason = f"spent {r['cost']:,.0f} with no conversions"
        if reason:
            flagged.append({**r, "term": term, "reason": reason, "suggested_negative": f"[{term}]"})
            if r["conversions"] == 0:
                words.update(w for w in re.findall(r"[a-z0-9\-]+", term) if w not in STOP and len(w) > 2)
    recurring = [(w, n) for w, n in words.most_common(15) if n >= 3 and not any(p.lower() in w for p in protect)]
    return sorted(flagged, key=lambda x: -x["cost"]), recurring


# ---------------------------------------------------------- conversion actions

LEAD_CATEGORIES = {"SUBMIT_LEAD_FORM", "IMPORTED_LEAD", "QUALIFIED_LEAD", "CONVERTED_LEAD", "CONTACT",
                   "REQUEST_QUOTE", "BOOK_APPOINTMENT", "SIGNUP", "PHONE_CALL_LEAD"}
SOFT_CATEGORIES = {"PAGE_VIEW", "ENGAGEMENT", "DEFAULT", "UNKNOWN", "UNSPECIFIED", "OUTBOUND_CLICK"}


def audit_conversions(actions, counts=None, accepted_leads=None):
    """actions: dicts with name, status, category, primary_for_goal, counting_type,
    include_in_conversions, origin. counts: {name: conversions in the period}.
    accepted_leads: leads sales accepted in the same period, if known.
    Returns a list of findings: (severity, message)."""
    counts = counts or {}
    findings = []
    enabled = [a for a in actions if a["status"] == "ENABLED"]
    primary = [a for a in enabled if a["primary_for_goal"]]
    if not primary:
        findings.append(("high", "No enabled primary conversion action. Bidding has nothing to optimise for."))
    if len(primary) > 1:
        findings.append(("medium", f"{len(primary)} primary actions: {', '.join(a['name'] for a in primary)}. "
                                   "For lead generation, keep one primary lead action and make the rest secondary."))
    for a in primary:
        n = counts.get(a["name"], 0)
        if a["category"] in SOFT_CATEGORIES:
            findings.append(("high", f"'{a['name']}' is primary but its category is {a['category']}. "
                                     f"Page views and engagement inflate conversions ({n:g} in the period). "
                                     "Make it secondary and use a submit-confirmed lead action."))
        if a["category"] in LEAD_CATEGORIES and a["counting_type"] == "MANY_PER_CLICK":
            findings.append(("medium", f"'{a['name']}' counts every conversion per click. "
                                       "For leads, count one per click so a double submit isn't two leads."))
        if n == 0:
            findings.append(("medium", f"'{a['name']}' is primary but recorded nothing in the period. "
                                       "Check the tag fires on a test submission."))
    for a in enabled:
        if not a["primary_for_goal"] and a["include_in_conversions"]:
            findings.append(("low", f"'{a['name']}' is secondary but still included in Conversions."))
    if accepted_leads is not None and primary:
        reported = sum(counts.get(a["name"], 0) for a in primary)
        if accepted_leads == 0 and reported > 0 or accepted_leads and reported > 2 * accepted_leads:
            findings.append(("high", f"Primary actions report {reported:g} conversions but sales accepted "
                                     f"{accepted_leads} leads. Tracking is counting something that isn't a lead."))
    stale = [a["name"] for a in actions if a["status"] == "ENABLED" and a.get("origin") == "WEBSITE"
             and counts.get(a["name"], 0) == 0 and not a["primary_for_goal"]]
    if stale:
        findings.append(("low", f"Enabled website actions with no conversions: {', '.join(stale)}. Remove old tags."))
    order = {"high": 0, "medium": 1, "low": 2}
    return sorted(findings, key=lambda f: order[f[0]])


# ------------------------------------------------------------- monthly report

def monthly(records, leads_by_month=None):
    """records: dicts with month (YYYY-MM-DD), campaign, cost, clicks, impressions, conversions.
    leads_by_month: {"YYYY-MM": accepted leads}. Returns rows per month, oldest first."""
    agg = defaultdict(lambda: {"cost": 0.0, "clicks": 0, "impressions": 0, "conversions": 0.0})
    for r in records:
        m = str(r["month"])[:7]
        for k in ("cost", "clicks", "impressions", "conversions"):
            agg[m][k] += r[k]
    out = []
    for m in sorted(agg):
        a = agg[m]
        row = {"month": m, "cost": round(a["cost"], 2), "clicks": a["clicks"], "impressions": a["impressions"],
               "conversions": round(a["conversions"], 1),
               "ctr_pct": round(100 * a["clicks"] / a["impressions"], 2) if a["impressions"] else 0,
               "cpc": round(a["cost"] / a["clicks"], 2) if a["clicks"] else 0,
               "cost_per_conversion": round(a["cost"] / a["conversions"], 2) if a["conversions"] else None}
        if leads_by_month is not None:
            leads = leads_by_month.get(m, 0)
            row["accepted_leads"] = leads
            row["cost_per_accepted_lead"] = round(a["cost"] / leads, 2) if leads else None
        out.append(row)
    return out


# --------------------------------------------------------------- budget pacing

def pacing(daily, ceiling, today, tax_rate=0.0, search_channels=("SEARCH",)):
    """daily: dicts with date (YYYY-MM-DD), campaign, channel, cost, impressions.
    ceiling: the month's all-in budget, including tax if tax_rate > 0.
    Returns a summary dict and a list of starved (search campaign, date) pairs."""
    first = today.replace(day=1)
    days_in_month = calendar.monthrange(today.year, today.month)[1]
    elapsed = (today - first).days            # full days before today
    media_ceiling = ceiling / (1 + tax_rate)
    spent = sum(r["cost"] for r in daily if first <= dt.date.fromisoformat(str(r["date"])) < today)
    run_rate = spent / elapsed if elapsed else 0.0
    projected = spent + run_rate * (days_in_month - elapsed)
    remaining_days = days_in_month - elapsed
    summary = {
        "month": first.strftime("%Y-%m"),
        "media_budget": round(media_ceiling, 2),
        "spent_to_date": round(spent, 2),
        "spent_pct": round(100 * spent / media_ceiling, 1) if media_ceiling else 0,
        "month_elapsed_pct": round(100 * elapsed / days_in_month, 1),
        "daily_run_rate": round(run_rate, 2),
        "projected_month_end": round(projected, 2),
        "daily_to_land_on_budget": round(max(media_ceiling - spent, 0) / remaining_days, 2) if remaining_days else 0,
    }
    if projected > media_ceiling * 1.05:
        summary["verdict"] = "overspending: lower daily budgets or the month will overrun"
    elif projected < media_ceiling * 0.85:
        summary["verdict"] = "underspending: check for starved campaigns before raising budgets"
    else:
        summary["verdict"] = "on pace"
    by_campaign = defaultdict(dict)
    for r in daily:
        if r["channel"] in search_channels:
            by_campaign[r["campaign"]][str(r["date"])] = r["impressions"]
    starved = []
    for camp, days in by_campaign.items():
        if not any(days.values()):
            continue                           # a paused campaign, not a starved one
        d = first
        while d < today:
            if days.get(d.isoformat(), 0) == 0:
                starved.append((camp, d.isoformat()))
            d += dt.timedelta(days=1)
    return summary, starved


# ------------------------------------------------------------ account snapshot

SMART_BIDDING = {"MAXIMIZE_CONVERSIONS", "MAXIMIZE_CONVERSION_VALUE", "TARGET_CPA", "TARGET_ROAS"}


def snapshot(campaigns, keywords, min_conversions=30):
    """campaigns: dicts with campaign, status, channel, bidding, daily_budget, cost, conversions (last 30 days).
    keywords: dicts with campaign, match_type, status. Returns findings: (severity, message)."""
    findings = []
    live = [c for c in campaigns if c["status"] == "ENABLED"]
    total = sum(c["cost"] for c in live)
    for c in live:
        if c["bidding"] in SMART_BIDDING and c["conversions"] < min_conversions:
            findings.append(("high", f"'{c['campaign']}' uses {c['bidding']} on {c['conversions']:g} conversions in "
                                     f"30 days. Below about {min_conversions}, Smart Bidding has too little to learn from; "
                                     "consider Maximize Clicks or manual CPC with tight keywords."))
        display_heavy = c["channel"] in {"DISPLAY", "DEMAND_GEN"} and total and c["cost"] / total > 0.25
        if c["cost"] > 0 and c["conversions"] == 0 and not display_heavy:
            findings.append(("medium", f"'{c['campaign']}' spent {c['cost']:,.0f} in 30 days with no conversions."))
    broad = Counter(k["campaign"] for k in keywords if k["status"] == "ENABLED" and k["match_type"] == "BROAD")
    for camp, n in broad.items():
        findings.append(("medium", f"'{camp}' has {n} enabled broad match keywords. Check the search terms report "
                                   "for consumer and job queries (scripts/search_terms.py)."))
    for c in live:
        share = c["cost"] / total if total else 0
        if c["channel"] in {"DISPLAY", "DEMAND_GEN"} and share > 0.25 and c["conversions"] < 1:
            findings.append(("medium", f"'{c['campaign']}' ({c['channel']}) takes {share:.0%} of spend with no "
                                       "conversions. Check session recordings for low-quality traffic."))
    order = {"high": 0, "medium": 1, "low": 2}
    return sorted(findings, key=lambda f: order[f[0]])
