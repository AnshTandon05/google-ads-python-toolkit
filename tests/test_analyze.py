"""Tests for the pure parts of adskit. No API, no google-ads library needed."""
import datetime as dt
import os
import pathlib
import sys
import tempfile
import types
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from adskit import analyze, env, query  # noqa: E402
import negatives  # noqa: E402
import budget_pacing  # noqa: E402


def action(name, category="SUBMIT_LEAD_FORM", primary=True, counting="ONE_PER_CLICK", status="ENABLED",
           include=True, origin="WEBSITE"):
    return {"name": name, "status": status, "category": category, "primary_for_goal": primary,
            "counting_type": counting, "include_in_conversions": include, "origin": origin}


class SearchTerms(unittest.TestCase):
    def test_triage(self):
        data = [
            {"term": "sd-wan vendors india", "cost": 4200, "clicks": 40, "conversions": 2},
            {"term": "router jobs bangalore", "cost": 300, "clicks": 9, "conversions": 0},
            {"term": "router price list", "cost": 1650, "clicks": 22, "conversions": 0},
            {"term": "router price 4g", "cost": 1200, "clicks": 9, "conversions": 0},
            {"term": "router price dealer", "cost": 1100, "clicks": 9, "conversions": 0},
            {"term": "router price cheap", "cost": 50, "clicks": 1, "conversions": 0},
        ]
        flagged, recurring = analyze.triage_search_terms(data, waste=1000, protect=["sd-wan"])
        reasons = {f["term"]: f["reason"] for f in flagged}
        self.assertNotIn("sd-wan vendors india", reasons)
        self.assertEqual(reasons["router jobs bangalore"], "unwanted intent")
        self.assertEqual(reasons["router price cheap"], "unwanted intent")
        self.assertIn("no conversions", reasons["router price list"])
        self.assertEqual(flagged[0]["term"], "router price list")          # sorted by cost
        self.assertIn(("price", 4), recurring)


class Conversions(unittest.TestCase):
    def test_page_view_primary_and_gap(self):
        f = analyze.audit_conversions([action("About visit", "PAGE_VIEW")], {"About visit": 466}, accepted_leads=9)
        self.assertEqual([s for s, _ in f], ["high", "high"])
        self.assertIn("PAGE_VIEW", f[0][1] + f[1][1])

    def test_clean_setup(self):
        acts = [action("Lead form submit"), action("Call click", "CONTACT", primary=False, include=False)]
        f = analyze.audit_conversions(acts, {"Lead form submit": 12, "Call click": 3}, accepted_leads=10)
        self.assertEqual(f, [])

    def test_many_per_click_multiple_primaries_and_silent(self):
        acts = [action("Form", counting="MANY_PER_CLICK"), action("Demo booking", "BOOK_APPOINTMENT")]
        f = analyze.audit_conversions(acts, {"Form": 5})
        text = " ".join(m for _, m in f)
        self.assertIn("2 primary actions", text)
        self.assertIn("one per click", text)
        self.assertIn("'Demo booking' is primary but recorded nothing", text)

    def test_no_primary(self):
        f = analyze.audit_conversions([action("Form", primary=False)], {})
        self.assertEqual(f[0][0], "high")


class Monthly(unittest.TestCase):
    def test_rollup_and_cpl(self):
        recs = [{"month": "2027-01-01", "campaign": "A", "cost": 60000, "clicks": 1000, "impressions": 20000, "conversions": 8},
                {"month": "2027-01-01", "campaign": "B", "cost": 15000, "clicks": 200, "impressions": 10000, "conversions": 0},
                {"month": "2027-02-01", "campaign": "A", "cost": 50000, "clicks": 800, "impressions": 16000, "conversions": 5}]
        out = analyze.monthly(recs, {"2027-01": 6})
        self.assertEqual([r["month"] for r in out], ["2027-01", "2027-02"])
        jan = out[0]
        self.assertEqual(jan["cost"], 75000)
        self.assertEqual(jan["ctr_pct"], 4.0)
        self.assertEqual(jan["cost_per_accepted_lead"], 12500)
        self.assertIsNone(out[1]["cost_per_accepted_lead"])


class Pacing(unittest.TestCase):
    def test_pacing_and_starved(self):
        today = dt.date(2027, 1, 11)                     # 10 full days elapsed
        daily = []
        for d in range(1, 11):
            day = dt.date(2027, 1, d).isoformat()
            starved = 5 <= d <= 7
            daily.append({"date": day, "campaign": "Search", "channel": "SEARCH",
                          "cost": 0 if starved else 3000, "impressions": 0 if starved else 500})
            daily.append({"date": day, "campaign": "Display", "channel": "DISPLAY", "cost": 750, "impressions": 0})
        summary, starved = analyze.pacing(daily, ceiling=150000, today=today, tax_rate=0.18)
        self.assertEqual(summary["spent_to_date"], 21000 + 7500)
        self.assertAlmostEqual(summary["media_budget"], 127118.64, places=2)
        self.assertEqual(summary["daily_run_rate"], 2850)
        self.assertEqual(summary["verdict"], "underspending: check for starved campaigns before raising budgets")
        self.assertEqual(starved, [("Search", "2027-01-05"), ("Search", "2027-01-06"), ("Search", "2027-01-07")])
        self.assertEqual(budget_pacing.ranges(starved), [("Search", "2027-01-05", "2027-01-07")])

    def test_overspend(self):
        daily = [{"date": f"2027-01-{d:02d}", "campaign": "S", "channel": "SEARCH", "cost": 10000, "impressions": 1}
                 for d in range(1, 11)]
        summary, _ = analyze.pacing(daily, 100000, dt.date(2027, 1, 11))
        self.assertTrue(summary["verdict"].startswith("overspending"))


class Snapshot(unittest.TestCase):
    def test_flags(self):
        camps = [{"campaign": "S", "status": "ENABLED", "channel": "SEARCH", "bidding": "TARGET_CPA",
                  "daily_budget": 3000, "cost": 90000, "conversions": 9},
                 {"campaign": "D", "status": "ENABLED", "channel": "DISPLAY", "bidding": "MAXIMIZE_CLICKS",
                  "daily_budget": 2000, "cost": 60000, "conversions": 0},
                 {"campaign": "Old", "status": "PAUSED", "channel": "SEARCH", "bidding": "TARGET_CPA",
                  "daily_budget": 1000, "cost": 0, "conversions": 0}]
        kws = [{"campaign": "S", "match_type": "BROAD", "status": "ENABLED"},
               {"campaign": "S", "match_type": "EXACT", "status": "ENABLED"},
               {"campaign": "S", "match_type": "BROAD", "status": "PAUSED"}]
        f = analyze.snapshot(camps, kws)
        text = " | ".join(m for _, m in f)
        self.assertIn("'S' uses TARGET_CPA on 9 conversions", text)
        self.assertIn("'S' has 1 enabled broad match", text)
        self.assertIn("'D' (DISPLAY) takes 40% of spend", text)
        self.assertNotIn("Old", text)


class Helpers(unittest.TestCase):
    def test_select_fields_and_money(self):
        q = "SELECT campaign.name, metrics.cost_micros\n FROM campaign WHERE x"
        self.assertEqual(query.select_fields(q), ["campaign.name", "metrics.cost_micros"])
        self.assertEqual(query.money(1_234_560_000), 1234.56)

    def test_date_range(self):
        self.assertEqual(query.date_range(types.SimpleNamespace(days=30)), "segments.date DURING LAST_30_DAYS")
        self.assertIn("BETWEEN '2027-01-01' AND '2027-01-31'",
                      query.date_range(types.SimpleNamespace(days=30, start="2027-01-01", end="2027-01-31")))
        self.assertIn("BETWEEN", query.date_range(types.SimpleNamespace(days=90)))

    def test_env(self):
        self.assertEqual(env.digits("123-456-7890"), "1234567890")
        with tempfile.TemporaryDirectory() as d:
            p = pathlib.Path(d) / ".env"
            p.write_text('# comment\nADSKIT_TEST_A="quoted"\nADSKIT_TEST_B=plain\n')
            os.environ["ADSKIT_TEST_B"] = "from-env"
            env.load_dotenv(p)
            self.assertEqual(os.environ["ADSKIT_TEST_A"], "quoted")
            self.assertEqual(os.environ["ADSKIT_TEST_B"], "from-env")    # environment wins

    def test_negatives_parse_and_read(self):
        self.assertEqual(negatives.parse("[Router Price]"), ("router price", "EXACT"))
        self.assertEqual(negatives.parse('"jobs"'), ("jobs", "PHRASE"))
        self.assertEqual(negatives.parse("free", "broad"), ("free", "BROAD"))
        with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False) as f:
            f.write('keyword,match_type\n"jobs",\njobs,PHRASE\n[x y],\n,\n')
        try:
            self.assertEqual(negatives.read(f.name, "keyword", "PHRASE"), [("jobs", "PHRASE"), ("x y", "EXACT")])
        finally:
            os.unlink(f.name)
        with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False) as f:
            f.write("keyword\nfree trial!\n")
        try:
            with self.assertRaises(SystemExit):
                negatives.read(f.name, "keyword", "PHRASE")
        finally:
            os.unlink(f.name)


if __name__ == "__main__":
    unittest.main()
