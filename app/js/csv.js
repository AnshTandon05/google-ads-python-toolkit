/* csv.js: read reports downloaded from the Google Ads web interface.
   Handles UTF-8 and UTF-16 files, comma or tab separators, the title and date
   rows Google puts above the header, total rows at the bottom, "--" for empty,
   and number formats like "₹1,234.56" or "12.5%". Column names are matched
   loosely, because Google renames them every so often. */
(function (root) {
  "use strict";

  function decode(buf) {
    var b = new Uint8Array(buf);
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b.subarray(2));
    var s = new TextDecoder("utf-8").decode(b);
    return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
  }

  /* Split text into rows of cells. Quotes may contain separators and newlines. */
  function parse(text, sep) {
    var rows = [], row = [], cell = "", q = false, i, c;
    for (i = 0; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === sep) { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return x.trim() !== ""; }); });
  }

  function guessSep(text) {
    var head = text.split(/\r?\n/).slice(0, 8).join("\n");
    var tabs = (head.match(/\t/g) || []).length, commas = (head.match(/,/g) || []).length;
    return tabs > commas / 2 ? "\t" : ",";
  }

  function norm(h) { return String(h || "").toLowerCase().replace(/[\u00a0\s]+/g, " ").replace(/[^a-z0-9%. ]/g, "").trim(); }

  function num(v) {
    if (v === undefined || v === null) return 0;
    var s = String(v).trim();
    if (!s || s === "--" || s === "-" || s === "< 10%" || s === "> 90%") return 0;
    s = s.replace(/[^0-9.\-]/g, "");
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }

  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function date(v) {
    var s = String(v || "").trim(), m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + "-" + pad(+m[2]) + "-" + pad(+m[3]);
    if ((m = s.match(/([A-Za-z]{3,})\.? (\d{1,2}),? (\d{4})/)) && MONTHS[m[1].slice(0, 3).toLowerCase()])
      return m[3] + "-" + pad(MONTHS[m[1].slice(0, 3).toLowerCase()]) + "-" + pad(+m[2]);
    if ((m = s.match(/(\d{1,2}) ([A-Za-z]{3,})\.?,? (\d{4})/)) && MONTHS[m[2].slice(0, 3).toLowerCase()])
      return m[3] + "-" + pad(MONTHS[m[2].slice(0, 3).toLowerCase()]) + "-" + pad(+m[1]);
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return m[3] + "-" + pad(+m[2]) + "-" + pad(+m[1]);  // dd/mm/yyyy
    return "";
  }

  function upper(v) { return String(v || "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, ""); }

  /* Find the header row (Google puts a title and a date range above it) and
     map each wanted field to a column, using the first alias that matches. */
  function table(text, fields, required) {
    var rows = parse(text, guessSep(text)), h = -1, best = 0, cols = {}, i, k;
    /* The header is the early row that matches the most known columns
       (a title like "Conversion actions" can look like one column name). */
    for (i = 0; i < Math.min(rows.length, 12); i++) {
      if (rows[i].length < 2) continue;
      var names = rows[i].map(norm), ok = true, hits = 0;
      for (k = 0; k < required.length; k++) {
        if (find(names, fields[required[k]]) < 0) { ok = false; break; }
      }
      if (!ok) continue;
      Object.keys(fields).forEach(function (fl) { if (find(names, fields[fl]) > -1) hits++; });
      if (hits > best) { best = hits; h = i; }
    }
    if (h < 0) return { error: "missing", rows: [], cols: {} };
    var header = rows[h].map(norm);
    Object.keys(fields).forEach(function (f) { var j = find(header, fields[f]); if (j > -1) cols[f] = j; });
    var out = [];
    for (i = h + 1; i < rows.length; i++) {
      var r = rows[i];
      /* Google adds summary rows ("Total: Account", "Total: Campaigns", "Total: Search")
         and can put the label in any column, including on day-segmented exports. */
      if (r.some(function (c) { return /^\s*total\s*(?:[:\-\u2013]|$)/i.test(String(c)); })) continue;
      var o = {};
      Object.keys(cols).forEach(function (f) { o[f] = r[cols[f]] === undefined ? "" : String(r[cols[f]]).trim(); });
      out.push(o);
    }
    return { rows: out, cols: cols, header: rows[h] };
  }

  function find(names, aliases) {
    for (var a = 0; a < aliases.length; a++) {
      var al = norm(aliases[a]);
      for (var i = 0; i < names.length; i++) if (names[i] === al) return i;
    }
    for (a = 0; a < aliases.length; a++) {
      al = norm(aliases[a]);
      if (al.length < 5) continue;
      for (i = 0; i < names.length; i++) if (names[i].indexOf(al) === 0) return i;
    }
    return -1;
  }

  /* ---------------------------------------------------------- the four reports */

  var SPECS = {
    searchTerms: {
      fields: { term: ["Search term"], campaign: ["Campaign"], adGroup: ["Ad group"], clicks: ["Clicks"],
                impressions: ["Impr.", "Impressions"], cost: ["Cost"], conversions: ["Conversions", "Conv."],
                status: ["Added/Excluded", "Added / Excluded", "Status"], currency: ["Currency code", "Currency"] },
      required: ["term", "cost"],
      map: function (r) {
        return { term: r.term, campaign: r.campaign || "", adGroup: r.adGroup || "", clicks: num(r.clicks),
                 impressions: num(r.impressions), cost: num(r.cost), conversions: num(r.conversions),
                 excluded: /excluded/i.test(r.status || ""), currency: r.currency || "" };
      }
    },
    conversions: {
      fields: { name: ["Conversion action", "Conversion action name", "Name"], optimization: ["Action optimization", "Action optimisation", "Optimization", "Primary or secondary"],
                category: ["Category", "Conversion category", "Goal", "Conversion goal"], source: ["Conversion source", "Source"],
                count: ["Count", "Counting type"], status: ["Status", "Tracking status"], conversions: ["All conv.", "All conversions", "Conversions", "Conv."] },
      required: ["name"],
      map: function (r) {
        var opt = (r.optimization || "").toLowerCase();
        var category = categoryOf(r.category, r.name);
        var count = /every|many/i.test(r.count || "") ? "MANY_PER_CLICK" : /one/i.test(r.count || "") ? "ONE_PER_CLICK" : "";
        var status = /removed|hidden|paused|inactive/i.test(r.status || "") ? "REMOVED" : "ENABLED";
        return { name: r.name, primary_for_goal: opt ? opt.indexOf("primary") > -1 : null, category: category.value,
                 categoryGuessed: category.guessed, counting_type: count, status: status,
                 origin: /website/i.test(r.source || "") || !r.source ? "WEBSITE" : upper(r.source),
                 include_in_conversions: opt ? opt.indexOf("primary") > -1 : true, conversions: num(r.conversions) };
      }
    },
    campaigns: {
      fields: { day: ["Day", "Date"], campaign: ["Campaign"], type: ["Campaign type", "Advertising channel type", "Channel"],
                bidding: ["Bid strategy type", "Bid strategy"], status: ["Campaign status", "Status"], budget: ["Budget"],
                cost: ["Cost"], impressions: ["Impr.", "Impressions"], clicks: ["Clicks"], conversions: ["Conversions", "Conv."],
                currency: ["Currency code", "Currency"] },
      required: ["campaign", "cost"],
      map: function (r) {
        return { date: date(r.day), campaign: r.campaign, channel: channelOf(r.type), bidding: biddingOf(r.bidding),
                 status: /paused/i.test(r.status || "") ? "PAUSED" : /removed/i.test(r.status || "") ? "REMOVED" : "ENABLED",
                 budget: num(r.budget), cost: num(r.cost), impressions: num(r.impressions), clicks: num(r.clicks),
                 conversions: num(r.conversions), currency: r.currency || "" };
      }
    },
    keywords: {
      fields: { keyword: ["Keyword", "Search keyword"], matchType: ["Match type", "Keyword match type", "Search keyword match type"],
                campaign: ["Campaign"], status: ["Status", "Keyword status"], cost: ["Cost"], conversions: ["Conversions", "Conv."] },
      required: ["keyword", "matchType"],
      map: function (r) {
        var k = r.keyword, mt = upper((r.matchType || "").split(" ")[0]);
        if (/^\[.*\]$/.test(k)) { mt = "EXACT"; k = k.slice(1, -1); } else if (/^".*"$/.test(k)) { mt = "PHRASE"; k = k.slice(1, -1); }
        return { keyword: k, match_type: mt || "BROAD", campaign: r.campaign || "",
                 status: /paused|removed/i.test(r.status || "") ? "PAUSED" : "ENABLED", cost: num(r.cost), conversions: num(r.conversions) };
      }
    }
  };

  function categoryOf(cat, name) {
    var c = String(cat || "").toLowerCase(), n = String(name || "").toLowerCase();
    var table = [[/page ?view|visit/, "PAGE_VIEW"], [/engage|scroll|time on/, "ENGAGEMENT"], [/lead form|submit|form/, "SUBMIT_LEAD_FORM"],
                 [/book|appointment|meeting|demo/, "BOOK_APPOINTMENT"], [/quote/, "REQUEST_QUOTE"], [/contact|call|phone|whatsapp/, "CONTACT"],
                 [/sign ?up/, "SIGNUP"], [/purchase|sale|order/, "PURCHASE"], [/outbound|click/, "OUTBOUND_CLICK"], [/download/, "DOWNLOAD"]];
    for (var i = 0; i < table.length; i++) if (c && table[i][0].test(c)) return { value: table[i][1], guessed: false };
    for (i = 0; i < table.length; i++) if (table[i][0].test(n)) return { value: table[i][1], guessed: true };
    if (/about|home|pricing|thank/.test(n) && !/submit|thank/.test(n)) return { value: "PAGE_VIEW", guessed: true };
    if (/thank/.test(n)) return { value: "SUBMIT_LEAD_FORM", guessed: true };
    return { value: c ? upper(c) : "UNKNOWN", guessed: !c };
  }

  function channelOf(t) {
    var s = String(t || "").toLowerCase();
    if (!s) return "UNKNOWN";
    if (s.indexOf("performance max") > -1) return "PERFORMANCE_MAX";
    if (s.indexOf("demand gen") > -1 || s.indexOf("discovery") > -1) return "DEMAND_GEN";
    if (s.indexOf("search") > -1) return "SEARCH";
    if (s.indexOf("display") > -1) return "DISPLAY";
    if (s.indexOf("video") > -1 || s.indexOf("youtube") > -1) return "VIDEO";
    return upper(s);
  }

  function biddingOf(b) {
    var s = String(b || "").toLowerCase();
    if (!s) return "";
    if (s.indexOf("conversion value") > -1) return "MAXIMIZE_CONVERSION_VALUE";
    if (s.indexOf("maximi") > -1 && s.indexOf("conversion") > -1) return "MAXIMIZE_CONVERSIONS";
    if (s.indexOf("target cpa") > -1 || s === "tcpa") return "TARGET_CPA";
    if (s.indexOf("target roas") > -1 || s === "troas") return "TARGET_ROAS";
    if (s.indexOf("maximi") > -1 && s.indexOf("click") > -1) return "MAXIMIZE_CLICKS";
    if (s.indexOf("manual") > -1 || s.indexOf("cpc") > -1) return "MANUAL_CPC";
    if (s.indexOf("impression share") > -1) return "TARGET_IMPRESSION_SHARE";
    return upper(s);
  }

  /* Read one export. kind: searchTerms | conversions | campaigns | keywords.
     Returns { rows, columns: [...found], missing: [...not found], error } */
  function read(kind, text) {
    var spec = SPECS[kind], t = table(text, spec.fields, spec.required);
    if (t.error) {
      return { error: "We couldn't find the columns we need (" + spec.required.map(function (f) { return spec.fields[f][0]; }).join(", ") +
                      "). Check you downloaded the right report as CSV.", rows: [] };
    }
    var rows = t.rows.map(spec.map).filter(function (r) { return kind === "campaigns" ? r.campaign : kind === "conversions" ? r.name : true; });
    return { rows: rows, columns: Object.keys(t.cols), missing: Object.keys(spec.fields).filter(function (f) { return !(f in t.cols); }) };
  }

  /* Guess which report a file is, from its header. */
  function detect(text) {
    var head = norm(text.slice(0, 4000));
    if (head.indexOf("search term") > -1) return "searchTerms";
    if (head.indexOf("conversion action") > -1 || head.indexOf("action optimization") > -1) return "conversions";
    if (head.indexOf("match type") > -1 && head.indexOf("keyword") > -1) return "keywords";
    if (head.indexOf("campaign") > -1 && head.indexOf("cost") > -1) return "campaigns";
    return null;
  }

  var api = { decode: decode, parse: parse, num: num, date: date, read: read, detect: detect, categoryOf: categoryOf, channelOf: channelOf, biddingOf: biddingOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.AdsCSV = api;
})(this);
