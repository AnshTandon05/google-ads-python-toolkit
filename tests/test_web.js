/* Tests for the browser code. Run: node tests/test_web.js  (no packages needed)
   Reads the sample exports, checks the parser, and checks the JS checks agree
   with adskit/analyze.py on the same inputs (the Python results are fixed below). */
"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert");
const C = require("../app/js/csv.js"), A = require("../app/js/analyze.js");
const S = (f) => C.decode(fs.readFileSync(path.join(__dirname, "../app/samples", f)));
let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok  " + name); };

t("decode UTF-16 and UTF-8 with BOM", () => {
  assert.ok(S("conversion-actions.csv").startsWith("Conversion actions"));
  assert.ok(S("search-terms.csv").startsWith("Search terms report"));
});

t("detect report types", () => {
  assert.strictEqual(C.detect(S("search-terms.csv")), "searchTerms");
  assert.strictEqual(C.detect(S("conversion-actions.csv")), "conversions");
  assert.strictEqual(C.detect(S("campaigns-by-day.csv")), "campaigns");
  assert.strictEqual(C.detect(S("keywords.csv")), "keywords");
});

t("search terms: header after title rows, numbers, totals skipped", () => {
  const r = C.read("searchTerms", S("search-terms.csv"));
  assert.strictEqual(r.rows.length, 16);
  assert.strictEqual(r.rows[0].cost, 7420.5);
  assert.strictEqual(r.rows[0].conversions, 3);
  assert.ok(!r.rows.some((x) => /total/i.test(x.term)));
});

t("conversions: tab separated, primary, category, count", () => {
  const r = C.read("conversions", S("conversion-actions.csv"));
  const about = r.rows.find((x) => x.name === "About us page visit");
  assert.strictEqual(about.primary_for_goal, true);
  assert.strictEqual(about.category, "PAGE_VIEW");
  assert.strictEqual(about.counting_type, "MANY_PER_CLICK");
  assert.strictEqual(about.conversions, 466);
});

t("campaigns: dates, channel, bidding", () => {
  const r = C.read("campaigns", S("campaigns-by-day.csv"));
  assert.strictEqual(r.rows.length, 90);
  assert.strictEqual(r.rows[0].date, "2026-11-01");
  assert.strictEqual(r.rows[0].channel, "SEARCH");
  assert.strictEqual(r.rows[0].bidding, "MAXIMIZE_CONVERSIONS");
});

t("parser edge cases", () => {
  assert.strictEqual(C.num("₹1,234.56"), 1234.56);
  assert.strictEqual(C.num("--"), 0);
  assert.strictEqual(C.num("12.5%"), 12.5);
  assert.strictEqual(C.date("Jan 5, 2027"), "2027-01-05");
  assert.strictEqual(C.date("5 Jan 2027"), "2027-01-05");
  assert.strictEqual(C.date("Monday, January 5, 2027"), "2027-01-05");
  assert.deepStrictEqual(C.parse('a,"b,c"\n"d ""e""",f\n', ","), [["a", "b,c"], ['d "e"', "f"]]);
  const r = C.read("searchTerms", "Some title\nCampaign,Clicks\nx,1\n");
  assert.ok(r.error);
  assert.strictEqual(C.categoryOf("", "Thank you page").value, "SUBMIT_LEAD_FORM");
  assert.strictEqual(C.categoryOf("", "About page visit").value, "PAGE_VIEW");
});

t("day-segmented export: Total rows in any column are skipped", () => {
  const text = "Campaign report\nNovember 1, 2026 - November 30, 2026\nDay,Campaign,Campaign type,Cost,Impr.,Conversions\n" +
    "2026-11-01,Search | Core,Search,1000.00,500,1\n2026-11-01,Display,Display,200.00,900,0\n" +
    "2026-11-01,Total: Account,,1200.00,1400,1\n2026-11-02,Search | Core,Search,800.00,400,0\n" +
    "2026-11-02,Total: Campaigns,,800.00,400,0\n--,Total: Search,,1800.00,900,1\nTotal: Account,,,2000.00,1800,1\n";
  const r = C.read("campaigns", text);
  assert.strictEqual(r.rows.length, 3);
  assert.strictEqual(r.rows.reduce((s, x) => s + x.cost, 0), 2000);
  const kw = C.read("searchTerms", "Search term,Cost,Conversions\ntotal network solutions,500,1\nTotal: Search terms,500,1\n");
  assert.deepStrictEqual(kw.rows.map((x) => x.term), ["total network solutions"]);
});

t("pasted table from the browser (tab separated, no title rows)", () => {
  const pasted = "Conversion action\tAction optimization\tCount\tAll conv.\nLead form submit\tPrimary action\tOne\t12.00\nPage visit\tSecondary action\tEvery\t40.00\n";
  const r = C.read("conversions", pasted);
  assert.strictEqual(r.rows.length, 2);
  assert.strictEqual(r.rows[0].primary_for_goal, true);
  assert.strictEqual(r.rows[0].conversions, 12);
});

t("triage matches the Python version", () => {
  const data = [
    { term: "sd-wan vendors india", cost: 4200, clicks: 40, conversions: 2 },
    { term: "router jobs bangalore", cost: 300, clicks: 9, conversions: 0 },
    { term: "router price list", cost: 1650, clicks: 22, conversions: 0 },
    { term: "router price 4g", cost: 1200, clicks: 9, conversions: 0 },
    { term: "router price dealer", cost: 1100, clicks: 9, conversions: 0 },
    { term: "router price cheap", cost: 50, clicks: 1, conversions: 0 },
  ];
  const r = A.triageSearchTerms(data, 1000, null, ["sd-wan"]);
  assert.deepStrictEqual(r.flagged.map((x) => x.term), ["router price list", "router price 4g", "router price dealer", "router jobs bangalore", "router price cheap"]);
  assert.strictEqual(r.flagged.find((x) => x.term === "router jobs bangalore").kind, "intent");
  assert.deepStrictEqual(r.recurring.find((x) => x[0] === "price"), ["price", 4]);
});

t("pacing matches the Python version", () => {
  const daily = [];
  for (let d = 1; d <= 10; d++) {
    const day = "2027-01-" + String(d).padStart(2, "0"), starved = d >= 5 && d <= 7;
    daily.push({ date: day, campaign: "Search", channel: "SEARCH", cost: starved ? 0 : 3000, impressions: starved ? 0 : 500 });
    daily.push({ date: day, campaign: "Display", channel: "DISPLAY", cost: 750, impressions: 0 });
  }
  const p = A.pacing(daily, 150000, "2027-01-11", 0.18);
  assert.strictEqual(p.spent, 28500);
  assert.strictEqual(Math.round(p.mediaBudget * 100) / 100, 127118.64);
  assert.strictEqual(p.runRate, 2850);
  assert.strictEqual(p.verdict, "under");
  assert.deepStrictEqual(p.starved, [{ campaign: "Search", from: "2027-01-05", to: "2027-01-07" }]);
});

t("pacing a finished month (asOf = 1st of next month)", () => {
  const daily = [];
  for (let d = 1; d <= 30; d++) daily.push({ date: "2026-11-" + String(d).padStart(2, "0"), campaign: "S", channel: "SEARCH", cost: 1000, impressions: 10 });
  const p = A.pacing(daily, 30000, "2026-12-01", 0);
  assert.strictEqual(p.month, "2026-11");
  assert.strictEqual(p.elapsed, 30);
  assert.strictEqual(p.spent, 30000);
  assert.strictEqual(p.verdict, "on");
});

t("conversion audit on the sample finds the page-view primary and the gap", () => {
  const r = A.auditConversions(C.read("conversions", S("conversion-actions.csv")).rows, 14);
  const titles = r.findings.map((x) => x.title).join(" | ");
  assert.ok(/About us page visit.*isn't one/.test(titles), titles);
  assert.ok(/466 conversions; sales accepted 14/.test(titles), titles);
  assert.ok(/Old actions/.test(titles), titles);
  assert.strictEqual(r.findings[0].severity, "high");
});

t("missing Action optimization column asks for it", () => {
  const text = "Conversion action,Category,All conv.\nLead form,Submit lead form,5\n";
  const r = A.auditConversions(C.read("conversions", text).rows, null);
  assert.ok(/can't tell which actions are primary/.test(r.findings[0].title));
});

t("snapshot on the sample flags bidding, broad match and display", () => {
  const tot = A.campaignTotals(C.read("campaigns", S("campaigns-by-day.csv")).rows);
  const f = A.snapshot(tot.campaigns, C.read("keywords", S("keywords.csv")).rows, 30, tot.days);
  const all = f.map((x) => x.title).join(" | ");
  assert.ok(/Search \| Core.*automated bidding/.test(all), all);
  assert.ok(/2 broad match keywords live/.test(all), all);
  assert.ok(/Display \| Remarketing.*of spend/.test(all), all);
});

t("score", () => {
  assert.strictEqual(A.score([]), 100);
  assert.strictEqual(A.score([{ severity: "high" }, { severity: "medium" }, { severity: "low" }]), 77);
});

console.log(`\n${n} tests passed`);
