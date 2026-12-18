# Google Ads Python toolkit

Check whether your Google Ads spend is turning into real leads. Built for B2B lead generation, where conversion volume is low, every rupee of waste shows, and the question is always "how many real leads did this spend produce".

Two ways to use it:

| | **Ads lead audit** (the web page) | **The Python scripts** |
|---|---|---|
| For | Anyone running Google Ads | People comfortable with a terminal |
| Setup | None. Open the page | Developer token, Google Cloud project, sign-in (about 30 minutes, once) |
| Data | Four reports you download from Google Ads | Live, straight from the API |
| Changes the account | Never | Only `negatives.py`, after a dry run and a typed "yes" |

## Ads lead audit: the guided page

**Open it: https://anshtandon05.github.io/google-ads-python-toolkit/**

Five steps, about 15 minutes, nothing to install:

1. **Upload.** Each card says exactly where to click in Google Ads to download the report. Drop the files in; the page works out which is which. No files? Try the sample data.
2. **Tracking.** Do your primary conversions count real leads, or page views? How does Google's number compare with the leads sales accepted? Can automated bidding learn from what you have?
3. **Waste.** Which searches cost money and never convert, or were never buyers. Untick what you want to keep, then copy the rest straight into a Google Ads negative keyword list.
4. **Pacing.** Will the month land on budget (tax-inclusive budgets handled), and did any Search campaign stop showing?
5. **Report.** A score, the three things to fix first, and every finding with where to fix it. Print it or save it as a PDF.

Every finding says what we found, why it matters, and the exact menu path to fix it. Your files never leave your browser: there's no server, no sign-in and no tracking. Choices are saved in your browser so a refresh doesn't lose them; "Clear my data" removes them.

## The Python scripts

Small, read-first scripts that do the same checks through the Google Ads API, for live data, scheduled runs and bigger accounts. Every script is read-only except `negatives.py`, which defaults to a dry run.

## What's in it

| Script | What it answers |
|---|---|
| `account_snapshot.py` | Is Smart Bidding running on too few conversions? How much broad match is live? Which campaigns spend with no results? |
| `conversion_audit.py` | Which conversion actions are primary, what do they count, and do reported conversions match the leads sales accepted? |
| `search_terms.py` | Which search terms waste money? Writes a negatives-to-review file and the words that keep recurring in wasted terms. |
| `monthly_performance.py` | Spend, clicks, conversions and cost per conversion by month, plus cost per *accepted* lead if you give it your lead sheet. |
| `budget_pacing.py` | Are you on pace for the month's ceiling (tax included if you like), and did any Search campaign stop serving because the budget or balance ran out? |
| `negatives.py` | Adds negative keywords to a shared list: dry run by default, `--validate` checks with Google without changing anything, `--apply` adds them after confirmation. |

Plus [`docs/conversion-audit-checklist.md`](docs/conversion-audit-checklist.md), [`docs/gaql-cheatsheet.md`](docs/gaql-cheatsheet.md) and [`docs/setup.md`](docs/setup.md).

## Quick start

```bash
git clone https://github.com/AnshTandon05/google-ads-python-toolkit
cd google-ads-python-toolkit
python3.12 -m venv .venv && source .venv/bin/activate     # Windows: py -3.12 -m venv .venv; .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                      # then fill it in
python scripts/account_snapshot.py
```

First time? Follow [docs/setup.md](docs/setup.md): developer token, Cloud project, the Ads scope, and sign-in. It covers the errors you'll probably hit.

## An audit in the right order

```bash
python scripts/conversion_audit.py --days 30 --accepted-leads 14   # 1. is the data real?
python scripts/search_terms.py --days 30 --waste 1000 --protect "your product words"   # 2. where's the waste?
python scripts/account_snapshot.py                                  # 3. structure and bidding
python scripts/budget_pacing.py --ceiling 150000 --tax 0.18         # 4. pacing and starved days
python scripts/monthly_performance.py --months 6 --leads leads.csv --lead-date-col Created   # 5. trend in real CPL
```

Conversion tracking comes first: if the primary action counts page views, every bidding and keyword decision built on it is wrong. In one inherited account the primary "conversion" fired on About page visits, 466 times in a quarter. The checklist walks through that case.

## Repo layout

```
index.html                  The audit page (served by GitHub Pages)
app/js/csv.js               Reads Google Ads exports: UTF-8 or UTF-16, comma or tab, title rows, "₹1,234.56"
app/js/analyze.js           The checks, in the browser (same rules as adskit/analyze.py)
app/js/app.js               The five-step guide
app/samples/                Sample exports for "Try it with sample data" and the tests
adskit/                     The Python package: sign-in, GAQL to rows, analysis
scripts/                    The six command-line scripts
docs/                       Setup, conversion audit checklist, GAQL cheat sheet
tests/                      Python tests and tests/test_web.js for the page
```

## Design

- **Read-only by default.** Changes need an explicit flag and a confirmation.
- **Plain data in, plain data out.** `adskit.query.rows()` turns any GAQL query into a list of dicts; the analysis in `adskit/analyze.py` is pure Python and fully tested without an API connection.
- **No IDs in code.** Accounts, tokens and sign-in live in `.env`.
- **CSV out.** Every report also writes a CSV to open in a spreadsheet.

## Tests

```bash
python -m unittest discover tests -v     # Python
node tests/test_web.js                   # the page: parser, checks, and parity with the Python rules
```

The analysis tests need nothing installed. `test_gaql_fields.py` checks every field in every query exists in the installed `google-ads` library, so an API version change that renames a field fails the tests, not a Monday-morning report.

## Licence

MIT. Not affiliated with Google.
