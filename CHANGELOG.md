# Changelog

## 1.0.0

- Ads lead audit: a five-step guided web page (Upload, Tracking, Waste, Pacing, Report) that runs the checks on reports downloaded from Google Ads, entirely in the browser. Sample data, copy-ready negatives, a printable report.

- Six scripts: account snapshot, search terms triage, conversion action audit, monthly performance with cost per accepted lead, budget pacing with starved-campaign detection, and negative keywords (dry run, validate, apply).
- Sign-in with Application Default Credentials or a refresh token, settings in `.env`.
- Setup guide covering Python 3.12, the Ads scope, `--client-id-file` and a permanent `GOOGLE_APPLICATION_CREDENTIALS`.
- Conversion audit checklist and a GAQL cheat sheet.
- Unit tests for every analysis function, and an offline check that every GAQL field exists in the installed library.
