# Conversion action audit checklist

Run `python scripts/conversion_audit.py --days 30 --accepted-leads <n>` first, then work down this list. Fix tracking before you judge keywords, bids or budgets: every one of those decisions is made on conversion data.

## 1. Is there exactly one primary lead action?

- [ ] One primary action for leads, fired only after a successful form submission (thank-you page load, or a success event pushed by the form).
- [ ] Every other action (calls, clicks, page views, scroll depth, chat opens) is **secondary**: still recorded, not used for bidding.
- [ ] If there are several genuine lead types (form, demo booking), either keep one primary or make sure each is a real, accepted-by-sales lead.

## 2. Does the primary action count something that isn't a lead?

The most common and most expensive mistake.

- [ ] Its category is a lead category (Submit lead form, Book appointment, Request quote, Contact), not Page view or Engagement.
- [ ] Its trigger can't fire on any other page. Check the tag manager trigger: a "Page view" trigger with a loose URL rule ("contains /about") is a page view, not a lead.
- [ ] Reported conversions are close to the leads sales accepted for the same period. A gap of more than about 2x means it's counting something else.

**Example (anonymised).** An inherited B2B account showed 466 conversions in a quarter while sales had accepted a few dozen leads. The primary action was a page-view conversion that fired on the About page. Smart Bidding had been optimising for people who read the About page. Fix: the action was made secondary and later removed; a thank-you-page submit action became the only primary; all data before the fix date was marked unreliable in reporting. Cost per lead dropped sharply over the next quarter once bidding and budget decisions were made on real leads.

## 3. Is it counted correctly?

- [ ] **Count: One** for leads (one per click), so a double submit or a refresh of the thank-you page isn't two leads. "Every" is for purchases.
- [ ] Click-through window fits your sales cycle (30-90 days for B2B).
- [ ] Attribution model is data-driven or last click, and you know which.
- [ ] Value: either none, or a consistent value per lead if you plan to use value-based bidding later.

## 4. Does the tag actually fire?

- [ ] Submit a test lead (use `+test` in the email so it's filtered from sales). Check Tag Assistant shows the conversion tag fired once.
- [ ] Test in **Chrome without tracker blocking**. Privacy browsers and extensions (Brave Shields, uBlock) block the tags and make a working setup look broken.
- [ ] The action shows "Recording conversions" in Google Ads within 24 hours.
- [ ] Enhanced conversions for leads is on, if your form collects email (better matching, especially with consent banners).

## 5. Old tags and accounts

- [ ] No tags in the container send to an old or unrelated Google Ads account (previous agency's, a test account).
- [ ] Removed or unused conversion actions are removed, not just paused, so reports stay clean.
- [ ] The container is published with a version note saying what changed.

## 6. Click IDs and UTMs reach the lead record

- [ ] The form stores `gclid`, `gbraid` and `wbraid` (and UTMs) with each lead. Without them you can't upload offline conversions or reconcile leads to campaigns.
- [ ] A campaign-level tracking template adds UTMs to every click.

## 7. Write down the date

- [ ] "Conversion data reliable from: YYYY-MM-DD" is written in the reporting sheet. Don't compare periods across that date.

## 8. After fixing

- [ ] If bidding is automated, expect a learning period. Don't restructure again for 2-3 weeks.
- [ ] Re-run `conversion_audit.py` after 7 days. The gap between reported conversions and accepted leads should be small.
