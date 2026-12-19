/* app.js: the guided audit. One page, five steps, routed by the URL hash.
   Everything stays in this browser: parsed reports and settings are kept in
   localStorage so a refresh doesn't lose them. "Clear my data" wipes them. */
(function () {
  "use strict";
  var C = window.AdsCSV, A = window.AdsAnalyze;
  var KEY = "ala-state-v1";
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  function esc(v) { return String(v === undefined || v === null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  /* ------------------------------------------------------------------ state */
  var blank = function () {
    return { files: {}, settings: { accepted: "", protect: "", waste: 1000, ceiling: "", taxIncluded: true, tax: 18 }, keep: [], phrase: [], done: [] };
  };
  var state = load();
  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && s.files) { s.settings = Object.assign(blank().settings, s.settings); return Object.assign(blank(), s); } } catch (e) {}
    return blank();
  }
  var saveWarned = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { if (!saveWarned) { saveWarned = true; console.warn("Couldn't save in this browser; your data lasts until you close the tab."); } }
  }
  function markDone(id) { if (state.done.indexOf(id) < 0) { state.done.push(id); save(); } }

  /* --------------------------------------------------------------- money */
  var SYMBOL = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AUD: "A$", CAD: "C$", SGD: "S$", AED: "AED ", JPY: "¥" };
  function currency() {
    var f = state.files, rows = (f.searchTerms && f.searchTerms.rows) || (f.campaigns && f.campaigns.rows) || [];
    for (var i = 0; i < rows.length; i++) if (rows[i].currency) return rows[i].currency.toUpperCase();
    return "";
  }
  function money(n) {
    var code = currency(), sym = SYMBOL[code] !== undefined ? SYMBOL[code] : code ? code + " " : "";
    return sym + Math.round(n || 0).toLocaleString(code === "INR" || !code ? "en-IN" : "en-US");
  }
  function monthName(ym) { var d = new Date(ym + "-01T00:00:00Z"); return d.toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }); }
  function int(n) { return Math.round(n || 0).toLocaleString("en-IN"); }

  /* ------------------------------------------------------------- the steps */
  var STEPS = [
    { id: "upload", label: "Upload", title: "Upload reports" },
    { id: "tracking", label: "Tracking", title: "Check tracking" },
    { id: "waste", label: "Waste", title: "Find waste" },
    { id: "pacing", label: "Pacing", title: "Check pacing" },
    { id: "report", label: "Report", title: "See your report" }
  ];

  function header(here) {
    var mark = '<svg class="site-mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8"/>' +
      '<rect class="bars" x="7" y="17" width="4" height="8" rx="1"/><rect class="bars" x="13" y="12" width="4" height="13" rx="1"/>' +
      '<circle class="lens" cx="21.5" cy="12.5" r="4.5"/><path class="lens" d="M24.8 15.8l3 3"/></svg>';
    $("#site-head").innerHTML = '<div class="wrap"><a class="site-brand" href="#start">' + mark + "<span>Ads lead audit</span></a>" +
      '<ol class="stepper" aria-label="Your progress">' + STEPS.map(function (s, i) {
        var done = state.done.indexOf(s.id) > -1 && s.id !== here;
        return '<li><a href="#' + s.id + '"' + (done ? ' class="is-done"' : "") + (s.id === here ? ' aria-current="step"' : "") +
          '><span class="n" aria-hidden="true">' + (done ? "✓" : i + 1) + '</span><span class="lbl">' + s.label + "</span>" +
          (done ? '<span class="ds-sr">, done</span>' : "") + "</a></li>";
      }).join("") + "</ol></div>";
  }

  function nextBar(here) {
    var bar = $("#next-bar"), i = STEPS.map(function (s) { return s.id; }).indexOf(here);
    if (i < 0) { bar.hidden = true; return; }
    bar.hidden = false;
    var prev = i > 0 ? STEPS[i - 1] : null, next = STEPS[i + 1];
    var note = "", primary;
    if (here === "upload") {
      var n = Object.keys(state.files).length;
      note = n ? "<b>" + n + " of 4</b> reports added" : "Add at least one report to continue";
      primary = n ? '<a class="ds-btn ds-btn--primary" id="next-go" href="#tracking"><span>Next<span class="nb-long">: ' + next.title + "</span> →</span></a>"
                  : '<button class="ds-btn ds-btn--primary" type="button" data-sample><span>Use sample data<span class="nb-long"> instead</span></span></button>';
    } else if (next) {
      primary = '<a class="ds-btn ds-btn--primary" id="next-go" href="#' + next.id + '"><span>Next<span class="nb-long">: ' + next.title + "</span> →</span></a>";
      note = '<span class="nb-long">Your work is saved in this browser.</span>';
    } else {
      primary = '<button class="ds-btn ds-btn--primary" type="button" id="printBtn"><span>Print<span class="nb-long"> or save as PDF</span></span></button>';
      note = '<span class="nb-long">That\'s the whole audit.</span>';
    }
    bar.innerHTML = '<a class="ds-btn ds-btn--quiet" href="#' + (prev ? prev.id : "start") + '"><span>← <span class="nb-long">' + (prev ? prev.label : "Start") +
      '</span><span class="nb-short">Back</span></span></a><p>' + note + "</p>" + primary;
    var go = $("#next-go");
    if (go) go.addEventListener("click", function () { markDone(here); });
  }

  /* ------------------------------------------------------------- uploading */
  var FILES = [
    { kind: "conversions", title: "Conversion actions", used: "Step 2 · Tracking", need: "Most important",
      how: ["In Google Ads, click <b>Goals</b>, then <b>Conversions</b>, and open the table that lists every conversion action (called <b>All conversions</b> in newer accounts).",
            "Set the date range (top right) to <b>Last 30 days</b>.",
            "Make sure the <b>Action optimization</b> and <b>Count</b> columns show. If not, add them from the <b>Columns</b> menu.",
            "This table often has <b>no download button</b>. Select it from the header row to the last row, copy (<b>Ctrl+C</b>), and paste it into the box below."] },
    { kind: "searchTerms", title: "Search terms", used: "Step 3 · Waste", need: "Important",
      how: ["Click <b>Campaigns</b>, then <b>Insights and reports</b>, then <b>Search terms</b>.",
            "Date range: <b>Last 30 days</b> (or longer if you spend little).",
            "Click the <b>download</b> icon and choose <b>.csv</b>."] },
    { kind: "campaigns", title: "Campaigns by day", used: "Steps 2-4 · Bidding and pacing", need: "Important",
      how: ["Click <b>Campaigns</b>, then <b>Campaigns</b>.",
            "Date range: <b>This month</b> (or <b>Last month</b> to review a full month).",
            "Click <b>Segment</b> → <b>Time</b> → <b>Day</b>.",
            "Add columns if missing: <b>Columns</b> → <b>Campaign type</b> and <b>Bid strategy type</b>.",
            "Click the <b>download</b> icon and choose <b>.csv</b>."] },
    { kind: "keywords", title: "Search keywords", used: "Step 3 · Waste", need: "Optional",
      how: ["Click <b>Campaigns</b>, then <b>Audiences, keywords and content</b>, then <b>Search keywords</b>.",
            "Check the <b>Match type</b> column is showing.",
            "Click the <b>download</b> icon and choose <b>.csv</b>."] }
  ];

  function renderUpload() {
    $("#files").innerHTML = FILES.map(function (f, i) {
      var got = state.files[f.kind];
      var status = got ? '<p class="status">✓ <b>' + esc(got.name) + "</b>: " + int(got.rows.length) + " rows" +
          (missingCols(got).length ? '<br><span class="muted">Columns not in this file, so a few checks are skipped: ' + esc(missingCols(got).join(", ")) + "</span>" : "") + "</p>"
        : "";
      return '<div class="file' + (got ? " is-loaded" : "") + '" data-kind="' + f.kind + '"><span class="n">' + (got ? "✓" : i + 1) + "</span><div>" +
        "<h3>" + f.title + ' <span class="ds-pill' + (f.need === "Optional" ? "" : f.need === "Most important" ? " ds-pill--accent" : "") + '">' + f.need + '</span></h3>' +
        '<p class="small muted">Used in ' + f.used + "</p>" +
        "<details" + (got ? "" : i === 0 ? " open" : "") + "><summary>How to download it</summary><ol>" + f.how.map(function (h) { return "<li>" + h + "</li>"; }).join("") + "</ol></details>" +
        status + '<p class="status bad" data-err hidden></p>' +
        '<details class="paste"' + (f.kind === "conversions" && !got ? " open" : "") + '><summary>No download button? Paste the table instead</summary>' +
        '<textarea class="ds-input" rows="4" data-paste="' + f.kind + '" aria-label="Paste the ' + f.title + ' table" placeholder="Select the whole table in Google Ads, starting from the header row, copy it and paste it here"></textarea>' +
        '<button class="ds-btn" type="button" data-usepaste="' + f.kind + '">Use this table</button></details></div>' +
        '<div class="row"><label class="ds-btn"><input type="file" accept=".csv,.tsv,.txt" data-pick="' + f.kind + '" hidden>' + (got ? "Replace" : "Choose file") + "</label>" +
        (got ? '<button class="ds-btn ds-btn--quiet" type="button" data-remove="' + f.kind + '">Remove</button>' : "") + "</div></div>";
    }).join("");
  }

  var USEFUL = { optimization: "Action optimization", count: "Count", category: "Category", day: "Day (needed for pacing)",
                 type: "Campaign type", bidding: "Bid strategy type", conversions: "Conversions", matchType: "Match type" };
  function missingCols(got) { return (got.missing || []).filter(function (k) { return USEFUL[k]; }).map(function (k) { return USEFUL[k]; }); }

  function readFile(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(C.decode(r.result)); };
      r.onerror = function () { rej(r.error); };
      r.readAsArrayBuffer(file);
    });
  }

  function ingest(name, text, kind) {
    kind = kind || C.detect(text);
    if (!kind) return { error: "We couldn't tell which report \u201c" + name + "\u201d is. Use the Choose file button on the matching card." };
    var r = C.read(kind, text);
    if (r.error) return { error: "\u201c" + name + "\u201d: " + r.error, kind: kind };
    if (!r.rows.length) return { error: "\u201c" + name + "\u201d has no rows. Check the date range had activity.", kind: kind };
    state.files[kind] = { name: name, rows: r.rows, missing: r.missing };
    if (kind === "searchTerms") state.keep = [];
    save();
    return { kind: kind };
  }

  function handleFiles(list, forced) {
    var jobs = Array.prototype.map.call(list, function (f) {
      return readFile(f).then(function (text) { return ingest(f.name, text, forced); });
    });
    Promise.all(jobs).then(function (results) {
      render("upload");
      results.forEach(function (r) {
        if (r.error) {
          var card = r.kind && $('.file[data-kind="' + r.kind + '"]');
          var el = card ? $("[data-err]", card) : null;
          if (el) { el.textContent = r.error; el.hidden = false; } else toast(r.error);
        }
      });
    });
  }

  function loadSamples() {
    var names = { conversions: "conversion-actions.csv", searchTerms: "search-terms.csv", campaigns: "campaigns-by-day.csv", keywords: "keywords.csv" };
    return Promise.all(Object.keys(names).map(function (k) {
      return fetch("app/samples/" + names[k]).then(function (r) { if (!r.ok) throw new Error(); return r.arrayBuffer(); })
        .then(function (buf) { ingest("Sample: " + names[k], C.decode(buf), k); });
    })).then(function () {
      if (!state.settings.accepted) state.settings.accepted = 14;
      if (!state.settings.ceiling) { state.settings.ceiling = 150000; state.settings.taxIncluded = true; state.settings.tax = 18; }
      if (!state.settings.protect) state.settings.protect = "sd wan, sd-wan, firewall";
      save();
      location.hash = "#upload";
      render("upload");
      toast("Sample data loaded: a B2B company's November. Press Next to see what we find.");
    }).catch(function () { toast("Couldn't load the sample files here. Open the page from a web address, not from a file on your computer."); });
  }

  function toast(msg) {
    var t = document.createElement("div");
    t.className = "hint toast"; t.setAttribute("role", "status");
    t.style.cssText = "position:fixed;left:50%;bottom:96px;translate:-50% 0;z-index:60;max-width:min(92vw,560px);box-shadow:var(--ds-shadow-lg)";
    t.innerHTML = "<b>i</b><span>" + esc(msg) + "</span>";
    document.body.append(t);
    setTimeout(function () { t.remove(); }, 5200);
  }

  /* --------------------------------------------------------- shared pieces */
  var SEV = { high: ["ds-pill--bad", "Fix first"], medium: ["ds-pill--warn", "Fix soon"], low: ["", "Tidy up"] };
  function findingsHTML(list, emptyMsg) {
    if (!list.length) return '<div class="allclear"><b>✓</b><span>' + esc(emptyMsg) + "</span></div>";
    return '<div class="findings">' + list.map(function (f) {
      return '<article class="finding ' + f.severity + '"><h3><span class="ds-pill ' + SEV[f.severity][0] + '">' + SEV[f.severity][1] + "</span>" + esc(f.title) + "</h3>" +
        (f.detail ? "<p>" + esc(f.detail) + "</p>" : "") +
        (f.fix ? '<div class="fix"><b>How to fix it</b>' + esc(f.fix) + "</div>" : "") +
        (f.why ? '<p class="why">Why it matters: ' + esc(f.why) + "</p>" : "") + "</article>";
    }).join("") + "</div>";
  }
  function missingHTML(kind, what) {
    var f = FILES.filter(function (x) { return x.kind === kind; })[0];
    return '<div class="missing"><b>Add the \u201c' + f.title + '\u201d report to ' + what + ".</b>" +
      '<span class="small muted">It takes about a minute. Or skip this part: the Next button still works.</span>' +
      '<a class="ds-btn" href="#upload">Go to upload</a></div>';
  }
  function stat(label, value, sub) { return '<div class="stat"><span>' + label + "</span><b>" + value + "</b>" + (sub ? "<small>" + sub + "</small>" : "") + "</div>"; }

  function snapshotFindings() {
    var c = state.files.campaigns;
    if (!c) return [];
    var tot = A.campaignTotals(c.rows), kw = state.files.keywords ? state.files.keywords.rows : [];
    return A.snapshot(tot.campaigns, kw, 30, tot.days);
  }
  var isBidding = function (f) { return /automated bidding/.test(f.title); };

  /* --------------------------------------------------------------- tracking */
  function trackingData() {
    var conv = state.files.conversions;
    var acc = state.settings.accepted === "" ? null : +state.settings.accepted;
    var audit = conv ? A.auditConversions(conv.rows, acc) : { findings: [], primary: [] };
    var bidding = snapshotFindings().filter(isBidding);
    return { audit: audit, bidding: bidding, acc: acc };
  }

  function renderTracking() {
    var conv = state.files.conversions, el = $("#tracking"), d = trackingData();
    if (!conv) { el.innerHTML = missingHTML("conversions", "check your tracking") + (d.bidding.length ? '<h2 style="font-size:var(--ds-text-xl)">Can bidding learn?</h2>' + findingsHTML(d.bidding, "") : ""); return; }
    var reported = d.audit.primary.reduce(function (s, a) { return s + a.conversions; }, 0);
    var spend = state.files.campaigns ? state.files.campaigns.rows.reduce(function (s, r) { return s + r.cost; }, 0) : null;
    var rows = conv.rows.filter(function (a) { return a.status === "ENABLED"; }).sort(function (a, b) { return (b.primary_for_goal ? 1 : 0) - (a.primary_for_goal ? 1 : 0) || b.conversions - a.conversions; });
    el.innerHTML =
      '<div class="panel"><div class="fields" style="align-items:start">' +
        '<div class="field"><label for="accepted">How many leads did sales accept in the same period?</label>' +
        '<input class="ds-input" id="accepted" type="number" min="0" inputmode="numeric" placeholder="e.g. 14" value="' + esc(state.settings.accepted) + '">' +
        "<small>Real leads, not form fills. Leave it blank if you don't know.</small></div>" +
        '<div class="stats" style="grid-column:span 1">' +
          stat("Google counts", int(reported), "primary conversions") +
          (d.acc !== null ? stat("Sales accepted", int(d.acc), reported > 2 * d.acc ? "a big gap" : "close enough") : "") +
          (d.acc && spend ? stat("Cost per accepted lead", money(spend / d.acc), "spend in your campaigns file ÷ accepted leads") : "") +
        "</div></div></div>" +
      "<h2 style=\"font-size:var(--ds-text-xl)\">What we found</h2>" +
      findingsHTML(d.audit.findings.concat(d.bidding), "Your conversion setup looks right: one primary lead action, counted once per click.") +
      '<details class="panel"><summary style="cursor:pointer;font-weight:600">Your conversion actions (' + rows.length + ")</summary>" +
      '<div class="tablewrap"><table><thead><tr><th>Action</th><th>Used for bidding</th><th>Looks like</th><th>Count</th><th class="num">Conversions</th></tr></thead><tbody>' +
      rows.map(function (a) {
        return "<tr><td>" + esc(a.name) + "</td><td>" + (a.primary_for_goal === null ? "?" : a.primary_for_goal ? "<b>Primary</b>" : "Secondary") + "</td><td>" +
          esc(a.category.toLowerCase().replace(/_/g, " ")) + (a.categoryGuessed ? ' <span class="muted">(guessed)</span>' : "") + "</td><td>" +
          (a.counting_type === "MANY_PER_CLICK" ? "Every" : a.counting_type === "ONE_PER_CLICK" ? "One" : "?") + '</td><td class="num">' + int(a.conversions) + "</td></tr>";
      }).join("") + "</tbody></table></div></details>";
    $("#accepted").addEventListener("change", function (e) { state.settings.accepted = e.target.value; save(); renderTracking(); $("#accepted").focus(); });
  }

  /* ------------------------------------------------------------------ waste */
  function protectList() { return String(state.settings.protect || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean); }
  function wasteData() {
    var st = state.files.searchTerms;
    if (!st) return null;
    var r = A.triageSearchTerms(st.rows, +state.settings.waste || 0, null, protectList());
    var picked = r.flagged.filter(function (x) { return state.keep.indexOf(x.term) < 0; });
    var total = st.rows.reduce(function (s, x) { return s + x.cost; }, 0);
    return { r: r, picked: picked, total: total, flaggedCost: r.flagged.reduce(function (s, x) { return s + x.cost; }, 0) };
  }

  function negativesText() {
    var d = wasteData(); if (!d) return "";
    return d.picked.map(function (x) { return "[" + x.term + "]"; }).concat(state.phrase.map(function (w) { return '"' + w + '"'; })).join("\n");
  }

  function renderWaste() {
    var el = $("#waste"), d = wasteData(), other = snapshotFindings().filter(function (f) { return !isBidding(f); });
    if (!d) { el.innerHTML = missingHTML("searchTerms", "find wasted searches") + (other.length ? "<h2 style=\"font-size:var(--ds-text-xl)\">Other things we noticed</h2>" + findingsHTML(other, "") : ""); return; }
    var pct = d.total ? Math.round(100 * d.flaggedCost / d.total) : 0;
    el.innerHTML =
      '<div class="panel"><div class="fields">' +
        '<div class="field"><label for="protect">Your product words: we never suggest blocking these</label>' +
        '<input class="ds-input" id="protect" placeholder="e.g. sd-wan, firewall, crm" value="' + esc(state.settings.protect) + '"><small>Separate with commas.</small></div>' +
        '<div class="field"><label for="wasteAt">Flag a search when it spends more than</label>' +
        '<input class="ds-input" id="wasteAt" type="number" min="0" step="100" value="' + esc(state.settings.waste) + '"><small>…with no conversions. About the cost of a few clicks.</small></div>' +
      '</div><div class="stats">' +
        stat("Spent on searches", money(d.total), int(state.files.searchTerms.rows.length) + " searches") +
        stat("Worth blocking", money(d.flaggedCost), pct + "% of search spend") +
        stat("Searches flagged", int(d.r.flagged.length), int(d.picked.length) + " ticked to block") +
      "</div></div>" +
      (d.r.flagged.length ?
        '<div class="panel"><div class="row" style="justify-content:space-between"><h2>Searches to block</h2>' +
        '<div class="row"><button class="ds-btn" type="button" id="selAll">Tick all</button><button class="ds-btn ds-btn--quiet" type="button" id="selNone">Untick all</button></div></div>' +
        '<div class="tablewrap scroll"><table><thead><tr><th><span class="ds-sr">Block</span></th><th>Search</th><th>Why</th><th class="num">Cost</th><th class="num">Clicks</th><th class="num">Conv.</th></tr></thead><tbody>' +
        d.r.flagged.map(function (x, i) {
          var on = state.keep.indexOf(x.term) < 0;
          return '<tr><td><input type="checkbox" data-term="' + esc(x.term) + '"' + (on ? " checked" : "") + ' aria-label="Block ' + esc(x.term) + '"></td><td class="term">' + esc(x.term) +
            "</td><td>" + esc(x.reason) + '</td><td class="num">' + money(x.cost) + '</td><td class="num">' + int(x.clicks) + '</td><td class="num">' + int(x.conversions) + "</td></tr>";
        }).join("") + "</tbody></table></div>" +
        (d.r.recurring.length ? '<div class="field"><label>Words that keep coming up in wasted searches</label><div class="chips">' +
          d.r.recurring.map(function (w) {
            var on = state.phrase.indexOf(w[0]) > -1;
            return '<label class="chip"><input type="checkbox" data-phrase="' + esc(w[0]) + '"' + (on ? " checked" : "") + "> " + esc(w[0]) + " <span class=\"muted\">×" + w[1] + "</span></label>";
          }).join("") + "</div><small>Tick a word to block every search containing it (a phrase negative). Only do this if the word never means a buyer.</small></div>" : "") +
        '<div class="fix finding" style="border-left-width:1px"><b>How to add them in Google Ads</b>' +
          "<ol class=\"small\" style=\"margin:6px 0 0;padding-left:1.2em;display:grid;gap:4px\"><li>Press <b>Copy for Google Ads</b> below.</li>" +
          "<li>In Google Ads: <b>Tools</b> → <b>Shared library</b> → <b>Negative keyword lists</b> (called <b>Exclusion lists</b> in some accounts).</li>" +
          "<li>Open your list (or create one and apply it to your Search campaigns), click <b>+</b> and paste. [Brackets] block that exact search; \"quotes\" block any search containing the words.</li></ol></div>" +
        '<div class="row"><button class="ds-btn ds-btn--primary" type="button" id="copyNeg">Copy ' + (d.picked.length + state.phrase.length) + ' for Google Ads</button>' +
        '<button class="ds-btn" type="button" id="dlNeg">Download CSV</button></div></div>'
      : '<div class="allclear"><b>✓</b><span>No searches over the limit and no wrong-intent searches. Nice and tight.</span></div>') +
      (other.length ? '<h2 style="font-size:var(--ds-text-xl)">Other things we noticed</h2>' + findingsHTML(other, "") : "");

    $("#protect").addEventListener("change", function (e) { state.settings.protect = e.target.value; save(); renderWaste(); });
    $("#wasteAt").addEventListener("change", function (e) { state.settings.waste = Math.max(0, +e.target.value || 0); save(); renderWaste(); });
    $$("[data-term]").forEach(function (cb) {
      cb.addEventListener("change", function () {
        var t = cb.dataset.term; state.keep = state.keep.filter(function (k) { return k !== t; });
        if (!cb.checked) state.keep.push(t);
        save(); refreshCounts();
      });
    });
    $$("[data-phrase]").forEach(function (cb) {
      cb.addEventListener("change", function () {
        var w = cb.dataset.phrase; state.phrase = state.phrase.filter(function (k) { return k !== w; });
        if (cb.checked) state.phrase.push(w);
        save(); refreshCounts();
      });
    });
    var all = $("#selAll"), none = $("#selNone");
    if (all) all.addEventListener("click", function () { state.keep = []; save(); renderWaste(); });
    if (none) none.addEventListener("click", function () { state.keep = d.r.flagged.map(function (x) { return x.term; }); save(); renderWaste(); });
    var cp = $("#copyNeg");
    if (cp) cp.addEventListener("click", function () {
      var txt = negativesText();
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { toast("Copied. Paste it into your negative keyword list in Google Ads."); })
        .catch(function () { download("negatives.txt", txt, "text/plain"); });
    });
    var dl = $("#dlNeg");
    if (dl) dl.addEventListener("click", function () {
      var rows = ["keyword,match_type"].concat(wasteData().picked.map(function (x) { return '"' + x.term.replace(/"/g, '""') + '",EXACT'; }))
        .concat(state.phrase.map(function (w) { return '"' + w + '",PHRASE'; }));
      download("negatives.csv", rows.join("\n"), "text/csv");
    });
  }
  function refreshCounts() {
    var d = wasteData(), cp = $("#copyNeg");
    if (cp) cp.textContent = "Copy " + (d.picked.length + state.phrase.length) + " for Google Ads";
    var s = $$("#waste .stat small")[2]; if (s) s.textContent = int(d.picked.length) + " ticked to block";
  }

  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* ----------------------------------------------------------------- pacing */
  function pacingData() {
    var c = state.files.campaigns;
    if (!c) return null;
    var daily = c.rows.filter(function (r) { return r.date; });
    if (!daily.length) return { noDates: true };
    var last = daily.map(function (r) { return r.date; }).sort().pop();
    var today = new Date().toISOString().slice(0, 10);
    var lastMonth = last.slice(0, 7), thisMonth = today.slice(0, 7);
    var asOf;
    if (lastMonth === thisMonth) {
      var next = new Date(Date.parse(last + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);
      asOf = next < today ? next : today;
    } else {
      var y = +lastMonth.slice(0, 4), m = +lastMonth.slice(5, 7);
      asOf = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);   // first day of the following month: the whole month counts
    }
    var monthRows = daily.filter(function (r) { return r.date.slice(0, 7) === lastMonth; });
    var ceiling = +state.settings.ceiling || 0, tax = state.settings.taxIncluded ? (+state.settings.tax || 0) / 100 : 0;
    var p = A.pacing(monthRows, ceiling || 1, asOf, tax);
    p.hasCeiling = !!ceiling; p.complete = lastMonth !== thisMonth;
    return p;
  }

  function chart(p) {
    var W = 1000, H = 300, L = 76, R = 16, T = 16, B = 34, days = p.daysInMonth;
    var cum = [], s = 0, month = p.month;
    for (var d = 1; d <= days; d++) {
      var key = month + "-" + (d < 10 ? "0" : "") + d;
      if (d <= p.elapsed) { s += p.byDate[key] || 0; cum.push(s); }
    }
    var max = Math.max(p.hasCeiling ? p.mediaBudget : 0, p.projected, s) * 1.08 || 1;
    var x = function (d) { return L + (W - L - R) * (d / days); }, y = function (v) { return T + (H - T - B) * (1 - v / max); };
    var ticks = [0, max / 3, 2 * max / 3, max].map(function (v) { return Math.round(v / 1000) * 1000; });
    var grid = ticks.map(function (v) { return '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + esc(money(v)) + "</text>"; }).join("");
    var path = cum.map(function (v, i) { return (i ? "L" : "M") + x(i + 1).toFixed(1) + " " + y(v).toFixed(1); }).join(" ");
    var ideal = p.hasCeiling ? '<path class="ideal" d="M' + x(0) + " " + y(0) + " L" + x(days) + " " + y(p.mediaBudget) + '"/>' : "";
    var gaps = p.starved.map(function (g) {
      var a = +g.from.slice(8), b = +g.to.slice(8);
      return '<rect class="gap" x="' + x(a - 0.5) + '" y="' + T + '" width="' + (x(b + 0.5) - x(a - 0.5)) + '" height="' + (H - T - B) + '"/>';
    }).join("");
    var xt = [1, 8, 15, 22, days].map(function (d) { return '<text x="' + x(d) + '" y="' + (H - 8) + '" text-anchor="middle">' + d + "</text>"; }).join("");
    return '<div class="chart" role="img" aria-label="Spend so far this month against an even pace to budget"><svg viewBox="0 0 ' + W + " " + H + '"><g class="grid">' + grid + "</g>" +
      gaps + ideal + '<path class="actual" d="' + path + '"/>' + xt + "</svg></div>" +
      '<div class="legend"><span><i></i>Your spend so far</span>' + (p.hasCeiling ? '<span><i class="dash"></i>Even pace to budget</span>' : "") +
      (p.starved.length ? '<span><i class="gap"></i>Search not showing</span>' : "") + "</div>";
  }

  var VERDICT = { over: ["ds-pill--bad", "Overspending"], under: ["ds-pill--warn", "Underspending"], on: ["ds-pill--ok", "On pace"] };
  function pacingFindings(p) {
    var out = [];
    if (!p || p.noDates) return out;
    p.starved.forEach(function (g) {
      var n = Math.round((Date.parse(g.to) - Date.parse(g.from)) / 864e5) + 1;
      out.push({ severity: n >= 2 ? "high" : "medium", title: "\u201c" + g.campaign + "\u201d stopped showing for " + n + " day" + (n > 1 ? "s" : ""),
        detail: "Zero impressions " + (n > 1 ? "from " + g.from + " to " + g.to : "on " + g.from) + ", on days it normally runs.",
        fix: "Check Billing → Summary for a failed payment or an empty prepaid balance, and Campaigns → Settings for a lowered daily budget. Set a low-balance alert so it can't happen silently.",
        why: "Search is where the leads come from. A few dark days show up as \u201cleads dropped\u201d a week later." });
    });
    if (p.hasCeiling && p.verdict === "over") out.push({ severity: "medium", title: "On course to overspend: " + money(p.projected) + " against " + money(p.mediaBudget),
      detail: "At the current pace, the month ends about " + money(p.projected - p.mediaBudget) + " over.", fix: "Lower daily budgets so the rest of the month averages " + money(p.dailyToLand) + " a day.", why: "" });
    if (p.hasCeiling && p.verdict === "under" && !p.complete) out.push({ severity: "low", title: "On course to underspend: " + money(p.projected) + " of " + money(p.mediaBudget),
      detail: "", fix: p.starved.length ? "Fix the days Search stopped showing first. Raise budgets only on campaigns that produce leads." : "If you want the full budget spent, raise daily budgets on the campaigns that produce leads, by about " + money(p.dailyToLand) + " a day in total.", why: "" });
    return out;
  }

  function renderPacing() {
    var el = $("#pacing"), p = pacingData(), s = state.settings;
    if (!p) { el.innerHTML = missingHTML("campaigns", "check pacing"); return; }
    if (p.noDates) { el.innerHTML = '<div class="missing"><b>Your campaigns file has no Day column.</b><span class="small muted">In Google Ads, click Segment → Time → Day before downloading, then add it again.</span><a class="ds-btn" href="#upload">Go to upload</a></div>'; return; }
    var v = VERDICT[p.verdict];
    el.innerHTML =
      '<div class="panel"><div class="fields">' +
        '<div class="field"><label for="ceiling">Monthly budget</label><input class="ds-input" id="ceiling" type="number" min="0" step="1000" inputmode="numeric" placeholder="e.g. 150000" value="' + esc(s.ceiling) + '"><small>For ' + esc(monthName(p.month)) + "." + (currency() ? " In " + esc(currency()) + "." : "") + "</small></div>" +
        '<div class="field"><label><input type="checkbox" id="taxInc"' + (s.taxIncluded ? " checked" : "") + '> This budget includes tax</label>' +
        '<div class="row"><input class="ds-input" id="tax" type="number" min="0" max="50" step="1" style="max-width:100px" value="' + esc(s.tax) + '"' + (s.taxIncluded ? "" : " disabled") + '><span class="small muted">% tax (GST in India is 18%)</span></div></div>' +
      "</div></div>" +
      (p.hasCeiling ? '<div class="stats">' +
        stat(p.complete ? "Spent in " + monthName(p.month) : "Spent so far", money(p.spent), Math.round(p.spentPct) + "% of budget" + (p.complete ? "" : ", " + Math.round(p.elapsedPct) + "% of the month gone")) +
        (p.complete ? stat("Against budget", money(Math.abs(p.spent - p.mediaBudget)) + (p.spent > p.mediaBudget ? " over" : " under"), '<span class="ds-pill ' + v[0] + '">' + v[1] + "</span>")
                    : stat("Heading for", money(p.projected), '<span class="ds-pill ' + v[0] + '">' + v[1] + "</span>")) +
        stat("Ad budget", money(p.mediaBudget), s.taxIncluded && +s.tax ? "after " + s.tax + "% tax" : "no tax taken off") +
        (p.complete ? "" : stat("To land on budget", money(p.dailyToLand) + "/day", "for the rest of the month")) +
        "</div>" : '<p class="hint"><b>→</b><span>Enter your monthly budget to see whether you\'re on pace.</span></p>') +
      '<div class="panel">' + chart(p) + "</div>" +
      "<h2 style=\"font-size:var(--ds-text-xl)\">What we found</h2>" +
      findingsHTML(pacingFindings(p), p.hasCeiling ? "Spend is on pace and Search showed every day." : "Search showed every day.");
    $("#ceiling").addEventListener("change", function (e) { s.ceiling = e.target.value; save(); renderPacing(); });
    $("#taxInc").addEventListener("change", function (e) { s.taxIncluded = e.target.checked; save(); renderPacing(); });
    $("#tax").addEventListener("change", function (e) { s.tax = e.target.value; save(); renderPacing(); });
  }

  /* ----------------------------------------------------------------- report */
  function allFindings() {
    var groups = [];
    var t = state.files.conversions ? trackingData() : { audit: { findings: [] }, bidding: snapshotFindings().filter(isBidding) };
    groups.push(["Tracking", t.audit.findings.concat(t.bidding)]);
    var w = wasteData(), waste = [];
    if (w && w.r.flagged.length) waste.push({ severity: w.flaggedCost / (w.total || 1) > 0.1 ? "high" : "medium",
      title: money(w.flaggedCost) + " went to " + w.r.flagged.length + (w.r.flagged.length === 1 ? " search" : " searches") + " worth blocking",
      detail: Math.round(100 * w.flaggedCost / (w.total || 1)) + "% of search spend, on wrong-intent searches or ones that spent without converting.",
      fix: "Add the negatives from step 3 to a negative keyword list applied to your Search campaigns. Re-check search terms every two weeks.",
      why: "This is money you can move to searches that convert, from today." });
    groups.push(["Waste", waste.concat(snapshotFindings().filter(function (f) { return !isBidding(f); }))]);
    groups.push(["Pacing", pacingFindings(pacingData())]);
    return groups;
  }

  function renderReport() {
    var el = $("#report"), groups = allFindings(), flat = [];
    groups.forEach(function (g) { flat = flat.concat(g[1]); });
    var have = Object.keys(state.files).length;
    if (!have) { el.innerHTML = '<div class="missing"><b>Nothing to report yet.</b><span class="small muted">Add at least one report, or try the sample data.</span><a class="ds-btn ds-btn--primary" href="#upload">Go to upload</a></div>'; return; }
    var sc = A.score(flat), color = sc >= 80 ? "var(--ds-ok)" : sc >= 50 ? "var(--ds-warn)" : "var(--ds-bad)";
    var order = { high: 0, medium: 1, low: 2 };
    var top = flat.slice().sort(function (a, b) { return order[a.severity] - order[b.severity]; }).slice(0, 3);
    var counts = { high: 0, medium: 0, low: 0 }; flat.forEach(function (f) { counts[f.severity]++; });
    var w = wasteData(), acc = state.settings.accepted === "" ? null : +state.settings.accepted;
    var spend = state.files.campaigns ? state.files.campaigns.rows.reduce(function (s, r) { return s + r.cost; }, 0) : null;
    var skipped = FILES.filter(function (f) { return !state.files[f.kind]; }).map(function (f) { return f.title; });
    el.innerHTML =
      '<div class="panel scorecard"><div class="ring" style="--p:' + sc + ";--_c:" + color + '"><div><span><b>' + sc + "</b><br>out of 100</span></div></div>" +
      "<div class=\"stack\" style=\"gap:8px\"><h2>" + (sc >= 80 ? "In good shape." : sc >= 50 ? "Some important fixes." : "Fix tracking before anything else.") + "</h2>" +
      '<p class="muted">' + counts.high + " to fix first, " + counts.medium + " to fix soon, " + counts.low + " to tidy up." +
      (skipped.length ? " Not checked (report not added): " + esc(skipped.join(", ")) + "." : "") + "</p>" +
      '<div class="stats">' + (w ? stat("Worth blocking", money(w.flaggedCost), "in wasted searches") : "") +
        (acc && spend ? stat("Cost per accepted lead", money(spend / acc), int(acc) + " leads") : "") + "</div></div></div>" +
      (top.length ? '<div class="panel"><h2>Do these three things first</h2><ol class="todo">' + top.map(function (f) { return "<li><div><b>" + esc(f.title) + "</b><p>" + esc(f.fix) + "</p></div></li>"; }).join("") + "</ol></div>" : "") +
      groups.map(function (g) { return '<h2 style="font-size:var(--ds-text-xl);margin-top:8px">' + g[0] + "</h2>" + findingsHTML(g[1], "Nothing to fix here."); }).join("") +
      '<div class="row noprint"><button class="ds-btn" type="button" id="copySummary">Copy as text</button><a class="ds-btn ds-btn--quiet" href="#upload">Audit another account</a></div>' +
      '<p class="small muted">Made with Ads lead audit on ' + new Date().toISOString().slice(0, 10) + ". Checks are rules of thumb for lead generation accounts: use them to decide where to look, not as orders.</p>";
    $("#copySummary").addEventListener("click", function () {
      var txt = "Google Ads audit: " + sc + "/100\n\n" + groups.map(function (g) {
        return g[0].toUpperCase() + "\n" + (g[1].length ? g[1].map(function (f) { return "- [" + SEV[f.severity][1] + "] " + f.title + "\n  Fix: " + f.fix; }).join("\n") : "- Nothing to fix") ;
      }).join("\n\n");
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(function () { toast("Copied. Paste it into an email or doc."); })
        .catch(function () { download("ads-audit.txt", txt, "text/plain"); });
    });
  }

  /* ----------------------------------------------------------------- router */
  var RENDER = { upload: renderUpload, tracking: renderTracking, waste: renderWaste, pacing: renderPacing, report: renderReport };
  function render(here) {
    $$(".step").forEach(function (s) { s.hidden = s.dataset.step !== here; });
    header(here); nextBar(here);
    if (RENDER[here]) RENDER[here]();
  }
  function route() {
    var here = location.hash.slice(1) || "start";
    if (!document.getElementById("step-" + here)) here = "start";
    render(here);
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);

  /* ----------------------------------------------------------------- events */
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-sample]")) { e.preventDefault(); loadSamples(); }
    var up = e.target.closest("[data-usepaste]");
    if (up) {
      var kind = up.dataset.usepaste, box = $('[data-paste="' + kind + '"]'), text = box ? box.value : "";
      if (!text.trim()) { toast("Paste the table into the box first."); return; }
      var res = ingest("Pasted table", text, kind);
      render("upload");
      if (res.error) { var card = $('.file[data-kind="' + kind + '"]'), el = card && $("[data-err]", card); if (el) { el.textContent = res.error; el.hidden = false; } }
      else toast("Got it: " + int(state.files[kind].rows.length) + " rows.");
    }
    var rm = e.target.closest("[data-remove]");
    if (rm) { delete state.files[rm.dataset.remove]; save(); render("upload"); }
    if (e.target.closest("#printBtn")) { markDone("report"); window.print(); }
    if (e.target.closest("#clearAll")) {
      if (confirm("Remove every report and setting from this browser?")) {
        try { localStorage.removeItem(KEY); } catch (err) {}
        state = blank(); location.hash = "#start"; route();
      }
    }
  });
  document.addEventListener("change", function (e) {
    if (e.target.id === "fileInput" && e.target.files.length) { handleFiles(e.target.files); e.target.value = ""; }
    if (e.target.dataset && e.target.dataset.pick && e.target.files.length) { handleFiles(e.target.files, e.target.dataset.pick); e.target.value = ""; }
  });
  var drop = $("#drop");
  ["dragenter", "dragover"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove("is-over"); }); });
  drop.addEventListener("drop", function (e) { if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files); });
  /* A whole-page drop works too, on the upload step */
  document.addEventListener("dragover", function (e) { if (location.hash === "#upload") e.preventDefault(); });
  document.addEventListener("drop", function (e) { if (location.hash === "#upload" && !e.target.closest("#drop")) { e.preventDefault(); if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files); } });

  route();
})();
