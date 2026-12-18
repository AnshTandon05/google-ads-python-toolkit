/* analyze.js: the same checks as adskit/analyze.py, for the browser.
   Every finding says what we found, why it matters and exactly where to fix it.
   Keep the two files in step: tests/test_parity.js runs both on the same data. */
(function (root) {
  "use strict";

  var JUNK = ["free", "download", "pdf", "jobs", "job", "salary", "course", "training", "certification",
              "internship", "meaning", "what is", "wikipedia", "for home", "home wifi", "cheap", "crack",
              "login", "customer care", "tutorial", "interview questions", "syllabus", "resume"];
  var STOP = { the: 1, a: 1, an: 1, for: 1, "in": 1, of: 1, and: 1, to: 1, best: 1, india: 1, "with": 1, vs: 1, on: 1, what: 1, is: 1 };
  var LEAD = ["SUBMIT_LEAD_FORM", "IMPORTED_LEAD", "QUALIFIED_LEAD", "CONVERTED_LEAD", "CONTACT", "REQUEST_QUOTE",
              "BOOK_APPOINTMENT", "SIGNUP", "PHONE_CALL_LEAD"];
  var SOFT = ["PAGE_VIEW", "ENGAGEMENT", "DEFAULT", "UNKNOWN", "UNSPECIFIED", "OUTBOUND_CLICK"];
  var SMART = ["MAXIMIZE_CONVERSIONS", "MAXIMIZE_CONVERSION_VALUE", "TARGET_CPA", "TARGET_ROAS"];
  var ORDER = { high: 0, medium: 1, low: 2 };

  function esc(re) { return re.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function fmt(n) { return Math.round(n).toLocaleString("en-IN"); }
  function cap(s) { s = s || ""; return s.charAt(0).toUpperCase() + s.slice(1); }
  function f(sev, title, detail, fix, why) { return { severity: sev, title: title, detail: cap(detail), fix: fix || "", why: why || "" }; }
  function sort(list) { return list.sort(function (a, b) { return ORDER[a.severity] - ORDER[b.severity]; }); }

  /* --------------------------------------------------------------- search terms */
  function triageSearchTerms(records, waste, junk, protect) {
    junk = junk || JUNK; protect = (protect || []).map(function (p) { return p.toLowerCase(); }).filter(Boolean);
    var flagged = [], words = {};
    records.forEach(function (r) {
      var term = String(r.term || "").trim().toLowerCase();
      if (!term || r.excluded || protect.some(function (p) { return term.indexOf(p) > -1; })) return;
      var reason = null, kind = null;
      if (junk.some(function (j) { return new RegExp("(^|[^a-z])" + esc(j) + "([^a-z]|$)").test(term); })) { reason = "Wrong intent"; kind = "intent"; }
      else if (r.conversions === 0 && r.cost >= waste) { reason = "Spent " + fmt(r.cost) + ", no conversions"; kind = "waste"; }
      if (reason) {
        flagged.push({ term: term, cost: r.cost, clicks: r.clicks, conversions: r.conversions, campaign: r.campaign,
                       reason: reason, kind: kind, negative: "[" + term + "]" });
        if (r.conversions === 0) (term.match(/[a-z0-9\-]+/g) || []).forEach(function (w) {
          if (!STOP[w] && w.length > 2) words[w] = (words[w] || 0) + 1;
        });
      }
    });
    var recurring = Object.keys(words).map(function (w) { return [w, words[w]]; })
      .filter(function (x) { return x[1] >= 3 && !protect.some(function (p) { return x[0].indexOf(p) > -1; }); })
      .sort(function (a, b) { return b[1] - a[1]; }).slice(0, 15);
    flagged.sort(function (a, b) { return b.cost - a.cost; });
    return { flagged: flagged, recurring: recurring };
  }

  /* --------------------------------------------------------- conversion actions */
  var FIX_OPT = "Goals > Conversions > Summary. Open the action, choose Edit settings, and set Action optimization to Secondary.";
  function auditConversions(actions, acceptedLeads) {
    var out = [], enabled = actions.filter(function (a) { return a.status === "ENABLED"; });
    var known = enabled.filter(function (a) { return a.primary_for_goal !== null; });
    if (enabled.length && !known.length) {
      out.push(f("medium", "We can't tell which actions are primary",
        "Your export has no Action optimization column.",
        "In Goals > Conversions > Summary, click Columns, add Action optimization, then download again.",
        "Primary actions are what Google bids for. This check matters most."));
      return { findings: out, primary: [] };
    }
    var primary = known.filter(function (a) { return a.primary_for_goal; });
    if (!primary.length) out.push(f("high", "Nothing is set as a primary conversion",
      "Bidding has nothing to aim for, and the Conversions column will stay at zero.",
      "Goals > Conversions > Summary. Open your lead form action, Edit settings, set Action optimization to Primary.",
      "Without a primary action, automated bidding is guessing."));
    if (primary.length > 1) out.push(f("medium", primary.length + " actions are primary",
      primary.map(function (a) { return a.name; }).join(", ") + ".",
      "Keep one primary action for real leads (usually the form submit). " + FIX_OPT,
      "Several primaries add up into one Conversions number, so a click on a phone number counts the same as a qualified lead."));
    primary.forEach(function (a) {
      var guessed = a.categoryGuessed ? " (we guessed this from its name)" : "";
      if (SOFT.indexOf(a.category) > -1) out.push(f("high", "\u201c" + a.name + "\u201d is counted as a lead, but it isn't one",
        "It's a primary action that looks like a " + a.category.toLowerCase().replace(/_/g, " ") + guessed + ", with " + fmt(a.conversions) + " conversions.",
        FIX_OPT + " Then make sure a submit-confirmed form action is primary instead.",
        "Google optimises for whatever is primary. Here it's chasing people who view a page, not people who become leads."));
      if (LEAD.indexOf(a.category) > -1 && a.counting_type === "MANY_PER_CLICK") out.push(f("medium",
        "\u201c" + a.name + "\u201d counts every conversion per click",
        "A double submit or a refresh of the thank-you page counts as two leads.",
        "Open the action, Edit settings, and set Count to One.",
        "For leads, one per click is the right setting. Every is for purchases."));
      if (a.conversions === 0) out.push(f("medium", "\u201c" + a.name + "\u201d recorded nothing",
        "It's primary but shows zero conversions in this period.",
        "Submit a test lead and check the tag fires, using Google Tag Assistant in Chrome with ad blockers off.",
        "Either the tag is broken or nobody converted. You need to know which."));
    });
    if (acceptedLeads !== null && acceptedLeads !== undefined && acceptedLeads !== "" && primary.length) {
      var reported = primary.reduce(function (s, a) { return s + a.conversions; }, 0), acc = +acceptedLeads;
      if ((acc === 0 && reported > 0) || (acc && reported > 2 * acc)) out.push(f("high",
        "Google reports " + fmt(reported) + " conversions; sales accepted " + fmt(acc),
        "Primary actions are counting something that isn't a lead.",
        "Fix the findings above, then write down today's date as \u201cconversion data reliable from\u201d. Don't compare periods across it.",
        "Every bid, budget and keyword decision is made on this number."));
    }
    var stale = enabled.filter(function (a) { return a.primary_for_goal === false && a.origin === "WEBSITE" && a.conversions === 0; })
      .map(function (a) { return a.name; });
    if (stale.length) out.push(f("low", "Old actions recording nothing", stale.join(", ") + ".",
      "If they're from an old site or agency, remove them in Goals > Conversions > Summary, and delete their tags in Tag Manager.",
      "Dead actions make the setup harder to read and hide the ones that matter."));
    return { findings: sort(out), primary: primary };
  }

  /* -------------------------------------------------------------- budget pacing */
  function daysIn(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function iso(d) { return d.toISOString().slice(0, 10); }

  /* daily: rows with date, campaign, channel, cost, impressions.
     asOf: the date to pace against (today, or the day after the data if it's a past month). */
  function pacing(daily, ceiling, asOf, taxRate, searchChannels) {
    taxRate = taxRate || 0; searchChannels = searchChannels || ["SEARCH"];
    /* asOf is the first day NOT counted. On the 1st of a month it means "the whole previous month". */
    var t = new Date(asOf + "T00:00:00Z"), ref = t.getUTCDate() === 1 ? new Date(t.getTime() - 864e5) : t;
    var y = ref.getUTCFullYear(), m = ref.getUTCMonth() + 1;
    var first = new Date(Date.UTC(y, m - 1, 1)), dim = daysIn(y, m);
    var elapsed = Math.round((t - first) / 864e5);
    var media = ceiling / (1 + taxRate);
    var spent = 0;
    daily.forEach(function (r) { var d = new Date(r.date + "T00:00:00Z"); if (d >= first && d < t) spent += r.cost; });
    var rate = elapsed ? spent / elapsed : 0, projected = spent + rate * (dim - elapsed), remaining = dim - elapsed;
    var verdict = projected > media * 1.05 ? "over" : projected < media * 0.85 ? "under" : "on";
    var byCamp = {}, typesKnown = daily.some(function (r) { return r.channel && r.channel !== "UNKNOWN"; });
    daily.forEach(function (r) {
      if (typesKnown && searchChannels.indexOf(r.channel) < 0) return;
      (byCamp[r.campaign] = byCamp[r.campaign] || {})[r.date] = (byCamp[r.campaign][r.date] || 0) + r.impressions;
    });
    var starved = [];
    Object.keys(byCamp).forEach(function (c) {
      var days = byCamp[c], any = Object.keys(days).some(function (k) { return days[k] > 0; });
      if (!any) return;
      for (var d = new Date(first); d < t; d = new Date(d.getTime() + 864e5)) if (!days[iso(d)]) starved.push([c, iso(d)]);
    });
    var daily_by_date = {};
    daily.forEach(function (r) { daily_by_date[r.date] = (daily_by_date[r.date] || 0) + r.cost; });
    return {
      month: iso(first).slice(0, 7), mediaBudget: media, spent: spent, spentPct: media ? 100 * spent / media : 0,
      elapsedPct: 100 * elapsed / dim, runRate: rate, projected: projected, daysInMonth: dim, elapsed: elapsed,
      dailyToLand: remaining ? Math.max(media - spent, 0) / remaining : 0, verdict: verdict,
      starved: ranges(starved), byDate: daily_by_date, typesKnown: typesKnown
    };
  }

  function ranges(starved) {
    var out = [];
    starved.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1; }).forEach(function (s) {
      var last = out[out.length - 1];
      if (last && last.campaign === s[0] && iso(new Date(new Date(last.to + "T00:00:00Z").getTime() + 864e5)) === s[1]) last.to = s[1];
      else out.push({ campaign: s[0], from: s[1], to: s[1] });
    });
    return out;
  }

  /* ------------------------------------------------------------ account snapshot */
  function campaignTotals(daily) {
    var by = {}, dates = {};
    daily.forEach(function (r) {
      var c = by[r.campaign] = by[r.campaign] || { campaign: r.campaign, status: r.status, channel: r.channel, bidding: r.bidding, cost: 0, conversions: 0, clicks: 0 };
      c.cost += r.cost; c.conversions += r.conversions; c.clicks += r.clicks;
      if (r.bidding) c.bidding = r.bidding;
      if (r.date) dates[r.date] = 1;
    });
    return { campaigns: Object.keys(by).map(function (k) { return by[k]; }), days: Object.keys(dates).length || 30 };
  }

  function snapshot(campaigns, keywords, minConversions, periodDays) {
    minConversions = minConversions || 30; periodDays = periodDays || 30;
    var out = [], live = campaigns.filter(function (c) { return c.status === "ENABLED"; });
    var scale = 30 / periodDays, total = live.reduce(function (s, c) { return s + c.cost; }, 0);
    live.forEach(function (c) {
      var per30 = c.conversions * scale;
      if (SMART.indexOf(c.bidding) > -1 && per30 < minConversions) out.push(f("high",
        "\u201c" + c.campaign + "\u201d uses automated bidding on too little data",
        c.bidding.toLowerCase().replace(/_/g, " ") + " with about " + fmt(per30) + " conversions a month.",
        "Campaigns > Settings > Bidding > Change bid strategy. Try Maximize clicks with a max CPC limit, or Manual CPC, and tight exact and phrase keywords.",
        "Automated bidding learns from conversions. Below about " + minConversions + " a month it mostly guesses, and costs swing."));
      var displayHeavy = (c.channel === "DISPLAY" || c.channel === "DEMAND_GEN") && total && c.cost / total > 0.25;
      if (c.cost > 0 && c.conversions === 0 && !displayHeavy) out.push(f("medium",
        "\u201c" + c.campaign + "\u201d spent " + fmt(c.cost) + " with no conversions", "",
        "Check its search terms (step 3) and whether it should keep running.", ""));
    });
    var broad = {};
    (keywords || []).forEach(function (k) { if (k.status === "ENABLED" && k.match_type === "BROAD") broad[k.campaign || "(all)"] = (broad[k.campaign || "(all)"] || 0) + 1; });
    Object.keys(broad).forEach(function (c) {
      out.push(f("medium", broad[c] + " broad match keyword" + (broad[c] > 1 ? "s" : "") + " live" + (c !== "(all)" ? " in \u201c" + c + "\u201d" : ""),
        "Broad match on small B2B budgets usually pulls in consumer, student and job searches.",
        "Campaigns > Audiences, keywords and content > Search keywords. Filter Match type: Broad, then pause them or switch to phrase.",
        "Unless broad match is proven to convert for you, it's the fastest way to spend money on the wrong people."));
    });
    live.forEach(function (c) {
      var share = total ? c.cost / total : 0;
      if ((c.channel === "DISPLAY" || c.channel === "DEMAND_GEN") && share > 0.25 && c.conversions < 1) out.push(f("medium",
        "\u201c" + c.campaign + "\u201d takes " + Math.round(share * 100) + "% of spend with no conversions",
        "Display traffic at small B2B scale is often low-quality mobile clicks.",
        "Watch a few sessions in a recording tool such as Microsoft Clarity. If visitors bounce without scrolling, cut the budget.",
        ""));
    });
    return sort(out);
  }

  /* --------------------------------------------------------------------- score */
  function score(findings) {
    var s = 100;
    findings.forEach(function (x) { s -= x.severity === "high" ? 15 : x.severity === "medium" ? 6 : 2; });
    return Math.max(0, s);
  }

  var api = { triageSearchTerms: triageSearchTerms, auditConversions: auditConversions, pacing: pacing, ranges: ranges,
              campaignTotals: campaignTotals, snapshot: snapshot, score: score, JUNK: JUNK };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.AdsAnalyze = api;
})(this);
