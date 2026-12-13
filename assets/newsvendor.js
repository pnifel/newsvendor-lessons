/* Newsvendor components for the lessons that follow the technical note.
   Each one uses an example from the note. Usage:

     <div class="sim nv-direct"></div>     Lesson 1  bottle: expected profit for each trial quantity
     <div class="sim nv-marginal"></div>   Lesson 2  bottle: marginal analysis and the critical fractile
     <div class="sim nv-normal"></div>     Lesson 3  meal kits: the critical fractile on the normal curve
     <div class="sim nv-metrics"></div>    Lesson 4  meal kits: performance metrics and mismatch cost
     <div class="sim nv-pooling"></div>    Lesson 5  rain jacket: separate and pooled stock

   The maths is exposed as window.Newsvendor. */
(function () {
  "use strict";

  /* ---------- maths ---------- */
  function pdf(z) { return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI); }
  function erf(x) { // Abramowitz and Stegun 7.1.26, absolute error below 1.5e-7
    var s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
    return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a));
  }
  function cdf(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }
  function inv(p) { // inverse of cdf by bisection
    var lo = -8, hi = 8;
    for (var i = 0; i < 60; i++) { var mid = (lo + hi) / 2; if (cdf(mid) < p) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  function fractile(m) { return (m.price - m.cost) / (m.price - m.salvage); }
  // Normal demand: every metric in Section 5 of the note.
  function normal(m, Q) {
    var cu = m.price - m.cost, co = m.cost - m.salvage, z = (Q - m.mean) / m.sd, F = cdf(z);
    var lost = m.sd * (pdf(z) - z * (1 - F)), sales = m.mean - lost, left = Q - sales;
    return { cu: cu, co: co, z: z, inStock: F, lost: lost, sales: sales, left: left, fill: sales / m.mean,
      revenue: m.price * sales + m.salvage * left, purchase: m.cost * Q,
      profit: cu * sales - co * left, max: cu * m.mean, lostCost: cu * lost, leftCost: co * left, mismatch: cu * lost + co * left };
  }
  function bestNormal(m) { return m.mean + m.sd * inv(fractile(m)); }
  // Discrete demand: m.demand and m.prob are arrays.
  function discrete(m, Q) {
    var cu = m.price - m.cost, co = m.cost - m.salvage, sales = 0, left = 0, mean = 0, F = 0;
    m.demand.forEach(function (d, i) {
      sales += m.prob[i] * Math.min(d, Q); left += m.prob[i] * Math.max(Q - d, 0); mean += m.prob[i] * d;
      if (d <= Q) F += m.prob[i];
    });
    var lost = mean - sales;
    return { cu: cu, co: co, mean: mean, inStock: F, sales: sales, lost: lost, left: left,
      profit: cu * sales - co * left, max: cu * mean, mismatch: cu * lost + co * left };
  }
  window.Newsvendor = { pdf: pdf, cdf: cdf, inv: inv, fractile: fractile, normal: normal, bestNormal: bestNormal, discrete: discrete };

  var BOTTLE = { price: 40, cost: 18, salvage: 8, demand: [400, 500, 600, 700, 800, 900, 1000], prob: [0.05, 0.10, 0.15, 0.20, 0.25, 0.15, 0.10] };
  var KITS = { price: 120, cost: 70, salvage: 40, mean: 12000, sd: 3000 };
  var JACKET = { price: 220, cost: 125, salvage: 80, mean: 500, sd: 150 };
  function copy(o) { var c = {}; for (var k in o) c[k] = o[k]; return c; }

  /* ---------- page helpers ---------- */
  var NS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs, parent, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function html(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function units(x) { return Math.round(x).toLocaleString("en-US"); }
  function units1(x) { return x.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function dollars(x) { return (x < -0.5 ? "−$" : "$") + Math.abs(Math.round(x)).toLocaleString("en-US"); }
  function cents(x) { return (x < 0 ? "−$" : "$") + Math.abs(x).toFixed(2); }
  function pct(x) { return parseFloat((x * 100).toFixed(2)) + "%"; }
  function pct1(x) { return (x * 100).toFixed(1) + "%"; }
  function head(root, title, sub) { html("p", "sim-title", root, title); return html("p", "sim-sub", root, sub); }
  function addSlider(parent, label, min, max, step, value, fmt, onChange) {
    var row = html("label", "sim-control", parent);
    html("span", "", row, label);
    var input = html("input", "", row);
    input.type = "range"; input.min = min; input.max = max; input.step = step; input.value = value;
    var out = html("output", "", row, fmt(value));
    input.addEventListener("input", function () { var v = +input.value; out.textContent = fmt(v); onChange(v); });
    return { input: input, out: out, set: function (v, text) { input.value = v; out.textContent = text || fmt(v); } };
  }
  function addTile(parent, label) {
    var t = html("div", "sim-tile", parent);
    html("div", "label", t, label);
    return { value: html("div", "value", t), foot: html("div", "foot", t) };
  }
  function tileRow(root, three) {
    var t = html("div", "sim-tiles" + (three ? " three" : ""), root);
    t.setAttribute("aria-live", "polite");
    return t;
  }
  function table(parent, headers) {
    var t = html("table", "", parent), tr = html("tr", "", html("thead", "", t));
    headers.forEach(function (h) { html("th", "", tr, h); });
    return html("tbody", "", t);
  }
  function row(body, cells, cls) {
    var tr = html("tr", cls || "", body);
    cells.forEach(function (c) { html("td", "", tr, c); });
    return tr;
  }
  function legend(root, items) {
    var l = html("div", "sim-legend", root);
    l.innerHTML = items.map(function (it) {
      return '<span><svg width="28" height="8" aria-hidden="true"><line class="key ' + it[0] + '" x1="0" x2="28" y1="4" y2="4"/></svg> ' + it[1] + "</span>";
    }).join("");
  }
  // A chart area with axes. Call draw(o) to clear it and redraw the grid for new scales.
  var clipCount = 0;
  function chartArea(root, aria, H) {
    var wrap = html("div", "sim-chart", root);
    var W = 640, mg = { l: 62, r: 30, t: 18, b: 42 };
    H = H || 280;
    var el = svg("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": aria }, wrap);
    var tip = html("div", "sim-tip", wrap); tip.hidden = true;
    var c = { el: el, tip: tip, W: W, H: H, mg: mg, pw: W - mg.l - mg.r, ph: H - mg.t - mg.b, id: "nv-clip-" + (clipCount += 1) };
    c.draw = function (o) {
      while (el.firstChild) el.removeChild(el.firstChild);
      c.x = function (v) { return mg.l + (v - o.x0) / (o.x1 - o.x0) * c.pw; };
      c.y = function (v) { return mg.t + (o.y1 - v) / (o.y1 - o.y0) * c.ph; };
      c.xInv = function (px) { return o.x0 + (px - mg.l) / c.pw * (o.x1 - o.x0); };
      svg("rect", { x: mg.l, y: mg.t - 4, width: c.pw, height: c.ph + 4 }, svg("clipPath", { id: c.id }, svg("defs", {}, el)));
      (o.yTicks || []).forEach(function (t) {
        svg("line", { class: "grid", x1: mg.l, x2: W - mg.r, y1: c.y(t[0]), y2: c.y(t[0]) }, el);
        svg("text", { class: "axis-text", x: mg.l - 8, y: c.y(t[0]) + 4, "text-anchor": "end" }, el, t[1]);
      });
      if (!o.yTicks) svg("line", { class: "grid", x1: mg.l, x2: W - mg.r, y1: c.y(o.y0), y2: c.y(o.y0) }, el);
      (o.xTicks || []).forEach(function (t) {
        svg("text", { class: "axis-text", x: c.x(t[0]), y: H - mg.b + 16, "text-anchor": "middle" }, el, t[1]);
      });
      svg("text", { class: "axis-title", x: mg.l + c.pw / 2, y: H - 6, "text-anchor": "middle" }, el, o.xTitle);
      c.plot = svg("g", { "clip-path": "url(#" + c.id + ")" }, el);
    };
    c.path = function (fn, a, b, n) {
      var d = "";
      for (var k = 0; k <= n; k++) { var v = a + (b - a) * k / n; d += (k ? " L" : "M") + c.x(v).toFixed(1) + " " + c.y(fn(v)).toFixed(1); }
      return d;
    };
    c.vline = function (v, cls, label, anchor) {
      svg("line", { class: cls, x1: c.x(v), x2: c.x(v), y1: mg.t, y2: H - mg.b }, el);
      if (label) svg("text", { class: "mark-text", x: c.x(v) + (anchor === "end" ? -6 : 6), y: mg.t + 10, "text-anchor": anchor || "start" }, el, label);
    };
    c.showTip = function (evt, text, yValue) {
      var r = el.getBoundingClientRect();
      tip.hidden = false; tip.innerHTML = text;
      var half = Math.min(170, r.width / 2 - 4);
      tip.style.left = Math.min(r.width - half, Math.max(half, evt.clientX - r.left)) + "px";
      tip.style.top = Math.max(34, c.y(yValue) / H * r.height) + "px";
    };
    c.pointerX = function (evt) { var r = el.getBoundingClientRect(); return c.xInv((evt.clientX - r.left) / r.width * W); };
    el.addEventListener("pointerleave", function () { tip.hidden = true; });
    return c;
  }
  function ticks(a, b, n, fmt) { var out = []; for (var i = 0; i <= n; i++) { var v = a + (b - a) * i / n; out.push([v, fmt(v)]); } return out; }

  /* ---------- Lesson 1: direct method, bottle ---------- */
  function buildDirect(root) {
    var m = BOTTLE, Q = 600;
    head(root, "Expected profit for each trial quantity",
      "Limited-run bottle: price $40, cost $18, salvage value $8. Click a bar or move the slider to choose a quantity.");
    var controls = html("div", "sim-controls", root);
    var qs = addSlider(controls, "Order quantity, Q", 400, 1000, 100, Q, units, function (v) { Q = v; update(); });
    var caption = html("p", "sim-sub", root);
    var body = table(root, ["Demand", "Probability", "Units sold", "Units left over", "Profit", "Probability × profit"]);
    var c = chartArea(root, "Bar chart of expected profit for each trial order quantity, with a line at the maximum profit. The values are in the tiles and the table.");
    var tiles = tileRow(root, true);
    var tSales = addTile(tiles, "Expected sales"), tLost = addTile(tiles, "Expected lost sales"), tLeft = addTile(tiles, "Expected leftover inventory");
    var tProfit = addTile(tiles, "Expected profit"), tMax = addTile(tiles, "Maximum profit"), tMis = addTile(tiles, "Mismatch cost");

    function update() {
      var e = discrete(m, Q), max = e.max;
      c.draw({ x0: 350, x1: 1050, y0: 0, y1: 18000, yTicks: ticks(0, 18000, 3, dollars),
        xTicks: m.demand.map(function (d) { return [d, units(d)]; }), xTitle: "Order quantity (units)" });
      m.demand.forEach(function (d) {
        var ed = discrete(m, d), w = 56;
        var bar = svg("rect", { class: "bar" + (d === Q ? " sel" : ""), x: c.x(d) - w / 2, y: c.y(ed.profit), width: w, height: c.y(0) - c.y(ed.profit), rx: 3 }, c.plot);
        bar.addEventListener("click", function () { Q = d; qs.set(d); update(); });
        bar.addEventListener("pointermove", function (evt) {
          c.showTip(evt, "Q = " + units(d) + " · expected profit <b>" + dollars(ed.profit) + "</b> · mismatch cost <b>" + dollars(ed.mismatch) + "</b>", ed.profit);
        });
        if (d === Q) svg("text", { class: "mark-text", x: c.x(d), y: c.y(ed.profit) - 6, "text-anchor": "middle" }, c.el, dollars(ed.profit));
      });
      svg("line", { class: "best", x1: c.mg.l, x2: c.W - c.mg.r, y1: c.y(max), y2: c.y(max) }, c.el);
      svg("text", { class: "mark-text", x: c.mg.l + 6, y: c.y(max) - 5 }, c.el, "maximum profit " + dollars(max));

      tSales.value.textContent = units(e.sales); tSales.foot.textContent = "units";
      tLost.value.textContent = units(e.lost); tLost.foot.textContent = "mean demand " + units(e.mean) + " − expected sales";
      tLeft.value.textContent = units(e.left); tLeft.foot.textContent = "units";
      tProfit.value.textContent = dollars(e.profit); tProfit.foot.textContent = "$22 × sales − $10 × leftover";
      tMax.value.textContent = dollars(max); tMax.foot.textContent = "$22 × " + units(e.mean) + "; the same for every Q";
      tMis.value.textContent = dollars(e.mismatch); tMis.foot.textContent = "$22 × lost sales + $10 × leftover";

      caption.textContent = "Every demand outcome when Q = " + units(Q) + ":";
      body.innerHTML = "";
      m.demand.forEach(function (d, i) {
        var sold = Math.min(d, Q), left = Math.max(Q - d, 0), profit = m.price * sold + m.salvage * left - m.cost * Q;
        row(body, [units(d), pct(m.prob[i]), units(sold), units(left), dollars(profit), dollars(m.prob[i] * profit)]);
      });
      var sum = row(body, ["Expected profit for Q = " + units(Q), dollars(e.profit)], "sum");
      sum.firstChild.colSpan = 5;
    }
    update();
  }

  /* ---------- Lesson 2: marginal analysis, bottle ---------- */
  function buildMarginal(root) {
    var m = copy(BOTTLE);
    head(root, "Cumulative demand probability and the critical fractile",
      "Limited-run bottle, cost $18. Change the price or the salvage value and watch the target move.");
    var controls = html("div", "sim-controls", root);
    function money(v) { return "$" + v; }
    addSlider(controls, "Price, p", 20, 60, 1, m.price, money, function (v) { m.price = v; update(); });
    addSlider(controls, "Salvage value, s", 0, 17, 1, m.salvage, money, function (v) { m.salvage = v; update(); });
    var c = chartArea(root, "Bar chart of the cumulative demand probability at each order quantity, with a line at the critical fractile. The values are in the table.");
    var tiles = tileRow(root);
    var tCu = addTile(tiles, "Underage cost, Cu"), tCo = addTile(tiles, "Overage cost, Co"), tCf = addTile(tiles, "Critical fractile"), tQ = addTile(tiles, "Optimal quantity, Q*");
    var body = table(root, ["Q", "Pr(D ≤ Q)", "Chance the next unit sells", "Expected contribution of the next unit", "Add the next unit?"]);

    function update() {
      var cu = m.price - m.cost, co = m.cost - m.salvage, cf = cu / (cu + co), best = null;
      var rows = m.demand.map(function (d) {
        var e = discrete(m, d);
        if (best === null && e.inStock >= cf - 1e-9) best = d;
        return { d: d, F: e.inStock, delta: cu * (1 - e.inStock) - co * e.inStock };
      });
      c.draw({ x0: 350, x1: 1050, y0: 0, y1: 1, yTicks: ticks(0, 1, 4, pct),
        xTicks: m.demand.map(function (d) { return [d, units(d)]; }), xTitle: "Order quantity (units)" });
      rows.forEach(function (r) {
        var w = 56;
        var bar = svg("rect", { class: "bar" + (r.d === best ? " sel" : ""), x: c.x(r.d) - w / 2, y: c.y(r.F), width: w, height: c.y(0) - c.y(r.F), rx: 3 }, c.plot);
        bar.style.cursor = "default";
        bar.addEventListener("pointermove", function (evt) {
          c.showTip(evt, "Q = " + units(r.d) + " · Pr(D ≤ Q) = <b>" + pct(r.F) + "</b>", r.F);
        });
        svg("text", { class: "mark-text", x: c.x(r.d), y: c.y(r.F) - 6, "text-anchor": "middle" }, c.el, pct(r.F));
      });
      svg("line", { class: "best", x1: c.mg.l, x2: c.W - c.mg.r, y1: c.y(cf), y2: c.y(cf) }, c.el);
      svg("text", { class: "mark-text", x: c.mg.l + 6, y: c.y(cf) - 5 }, c.el, "critical fractile " + pct(cf));

      tCu.value.textContent = "$" + cu; tCu.foot.textContent = "p − c = " + m.price + " − " + m.cost;
      tCo.value.textContent = "$" + co; tCo.foot.textContent = "c − s = " + m.cost + " − " + m.salvage;
      tCf.value.textContent = pct(cf); tCf.foot.textContent = cu + " / (" + cu + " + " + co + ")";
      tQ.value.textContent = units(best); tQ.foot.textContent = "in-stock probability " + pct(discrete(m, best).inStock);

      body.innerHTML = "";
      rows.forEach(function (r) {
        var decision = Math.abs(r.delta) < 1e-9 ? "Indifferent" : r.delta > 0 ? "Yes" : "No";
        row(body, [units(r.d), pct(r.F), pct(1 - r.F), cents(r.delta), decision], r.d === best ? "pick" : "");
      });
    }
    update();
  }

  /* ---------- Lesson 3: normal demand, meal kits ---------- */
  function buildNormal(root) {
    var m = copy(KITS), Q = m.mean, showBest = false;
    head(root, "In-stock probability on the demand curve",
      "Meal kits: cost $70. Demand is normal with mean 12,000 and standard deviation 3,000. The shaded area is Pr(D ≤ Q).");
    var controls = html("div", "sim-controls", root);
    function money(v) { return "$" + v; }
    addSlider(controls, "Order quantity, Q", 3000, 21000, 1, Q, units, function (v) { Q = v; update(); });
    addSlider(controls, "Price, p", 80, 200, 5, m.price, money, function (v) { m.price = v; update(); });
    addSlider(controls, "Salvage value, s", 0, 65, 5, m.salvage, money, function (v) { m.salvage = v; update(); });
    var checkRow = html("label", "sim-check", controls), check = html("input", "", checkRow);
    check.type = "checkbox"; html("span", "", checkRow, "Show the optimal quantity");
    check.addEventListener("change", function () { showBest = check.checked; update(); });
    var c = chartArea(root, "Normal demand curve with the area to the left of the order quantity shaded. The in-stock probability is in the tiles.", 240);
    var tiles = tileRow(root, true);
    var tCu = addTile(tiles, "Underage cost, Cu"), tCo = addTile(tiles, "Overage cost, Co"), tCf = addTile(tiles, "Critical fractile");
    var tIn = addTile(tiles, "In-stock probability at Q"), tOut = addTile(tiles, "Stockout probability at Q"), tQ = addTile(tiles, "Optimal quantity, Q*");
    var lo = m.mean - 3.5 * m.sd, hi = m.mean + 3.5 * m.sd, top = pdf(0) * 1.12;
    function dens(q) { return pdf((q - m.mean) / m.sd); }
    c.el.addEventListener("pointermove", function (evt) {
      var q = Math.min(hi, Math.max(lo, c.pointerX(evt)));
      c.showTip(evt, "Q = " + units(q) + " · Pr(D ≤ Q) = <b>" + pct1(cdf((q - m.mean) / m.sd)) + "</b>", dens(q));
    });

    function update() {
      var cu = m.price - m.cost, co = m.cost - m.salvage, cf = cu / (cu + co), best = bestNormal(m), F = cdf((Q - m.mean) / m.sd);
      c.draw({ x0: lo, x1: hi, y0: 0, y1: top, xTicks: ticks(3000, 21000, 6, units), xTitle: "Demand and order quantity (units)" });
      svg("path", { class: "area", d: c.path(dens, lo, Q, 120) + " L" + c.x(Q).toFixed(1) + " " + c.y(0) + " L" + c.x(lo) + " " + c.y(0) + " Z" }, c.plot);
      svg("path", { class: "curve", d: c.path(dens, lo, hi, 160) }, c.plot);
      c.vline(m.mean, "ref", "mean", "end");
      if (showBest) c.vline(best, "best", "Q* = " + units1(best), best > m.mean ? "start" : "end");
      svg("line", { class: "cross", x1: c.x(Q), x2: c.x(Q), y1: c.y(dens(Q)), y2: c.y(0) }, c.el);
      svg("text", { class: "mark-text", x: c.x(Q), y: c.y(0) - 6, "text-anchor": Q > m.mean ? "end" : "start", dx: Q > m.mean ? -6 : 6 }, c.el, pct1(F) + " in stock");

      tCu.value.textContent = "$" + cu; tCu.foot.textContent = "p − c";
      tCo.value.textContent = "$" + co; tCo.foot.textContent = "c − s";
      tCf.value.textContent = pct(cf); tCf.foot.textContent = cu + " / (" + cu + " + " + co + ")";
      tIn.value.textContent = pct1(F); tIn.foot.textContent = "area to the left of Q";
      tOut.value.textContent = pct1(1 - F); tOut.foot.textContent = "area to the right of Q";
      tQ.value.textContent = showBest ? units1(best) : "?"; tQ.foot.textContent = showBest ? "round up to " + units(Math.ceil(best - 1e-9)) : "tick the box to show it";
    }
    update();
  }

  /* ---------- Lesson 4: performance metrics and mismatch cost, meal kits ---------- */
  function buildMetrics(root) {
    var m = KITS, best = bestNormal(m), Q = best;
    head(root, "Mismatch cost and its two parts by order quantity",
      "Meal kits: price $120, cost $70, salvage value $40. Demand is normal with mean 12,000 and standard deviation 3,000.");
    var controls = html("div", "sim-controls", root);
    var qs = addSlider(controls, "Order quantity, Q", 6000, 18000, 1, Math.round(best), units, function (v) { Q = v; update(); });
    var rowEl = html("div", "sim-row", controls), button = html("button", "", rowEl, "Set Q to the optimal quantity");
    button.type = "button";
    button.addEventListener("click", function () { Q = best; qs.set(Math.round(best), units1(best)); update(); });
    qs.out.textContent = units1(best);
    legend(root, [["", "Cost of lost sales"], ["two", "Cost of leftover inventory"], ["total", "Mismatch cost"]]);
    var c = chartArea(root, "Line chart of the cost of lost sales, the cost of leftover inventory and their sum, the mismatch cost, against the order quantity. The values are in the table.");
    var body = table(root, ["Metric", "Value at the chosen Q"]);
    var x0 = 6000, x1 = 18000;
    function f(key) { return function (q) { return normal(m, q)[key]; }; }
    c.el.addEventListener("pointermove", function (evt) {
      var q = Math.min(x1, Math.max(x0, c.pointerX(evt))), e = normal(m, q);
      c.showTip(evt, "Q = " + units(q) + " · lost sales <b>" + dollars(e.lostCost) + "</b> · leftover <b>" + dollars(e.leftCost) + "</b> · mismatch <b>" + dollars(e.mismatch) + "</b>", e.mismatch);
    });

    function update() {
      var e = normal(m, Q);
      c.draw({ x0: x0, x1: x1, y0: 0, y1: 320000, yTicks: ticks(0, 320000, 4, dollars), xTicks: ticks(x0, x1, 6, units), xTitle: "Order quantity (units)" });
      c.vline(best, "ref", "Q* = " + units(best), "start");
      svg("path", { class: "curve", d: c.path(f("lostCost"), x0, x1, 120) }, c.plot);
      svg("path", { class: "curve two", d: c.path(f("leftCost"), x0, x1, 120) }, c.plot);
      svg("path", { class: "curve total", d: c.path(f("mismatch"), x0, x1, 120) }, c.plot);
      svg("text", { class: "mark-text", x: c.x(17800), y: c.y(normal(m, 17800).lostCost) - 8, "text-anchor": "end" }, c.el, "lost sales");
      svg("text", { class: "mark-text", x: c.x(6200), y: c.y(normal(m, 6200).leftCost) - 8 }, c.el, "leftover");
      svg("circle", { class: "dot", r: 5, cx: c.x(Q), cy: c.y(e.lostCost) }, c.plot);
      svg("circle", { class: "dot two", r: 5, cx: c.x(Q), cy: c.y(e.leftCost) }, c.plot);
      svg("circle", { class: "dot total", r: 6, cx: c.x(Q), cy: c.y(e.mismatch) }, c.plot);

      body.innerHTML = "";
      [["z-score", e.z.toFixed(3)], ["In-stock probability", pct1(e.inStock)], ["Stockout probability", pct1(1 - e.inStock)],
        ["Expected lost sales", units(e.lost)], ["Expected sales", units(e.sales)], ["Expected leftover inventory", units(e.left)],
        ["Fill rate", pct1(e.fill)], ["Expected revenue", dollars(e.revenue)], ["Purchase cost", dollars(e.purchase)],
        ["Maximum profit", dollars(e.max)],
        ["Mismatch cost", dollars(e.mismatch) + " = " + dollars(e.lostCost) + " + " + dollars(e.leftCost)],
        ["Expected profit", dollars(e.profit)],
        ["Next unit: Cu × chance it sells", cents(e.cu * (1 - e.inStock))], ["Next unit: Co × chance it does not", cents(e.co * e.inStock)]
      ].forEach(function (r, i) { row(body, r, i === 10 || i === 11 ? "pick" : ""); });
    }
    update();
  }

  /* ---------- Lesson 5: pooling, rain jacket ---------- */
  function buildPooling(root) {
    var m = JACKET, rho = 0;
    var cu = m.price - m.cost, co = m.cost - m.salvage, zStar = inv(cu / (cu + co)), perSd = (cu + co) * pdf(zStar), max = cu * 2 * m.mean;
    head(root, "Expected profit and the standard deviation the stock must cover",
      "Rain jacket: price $220, cost $125, salvage value $80. Two markets, each with mean 500 and standard deviation 150.");
    var controls = html("div", "sim-controls", root);
    addSlider(controls, "Correlation of the two markets", -1, 1, 0.1, 0, function (v) { return v.toFixed(1); }, function (v) { rho = v; update(); });
    var c = chartArea(root, "Line chart of expected profit against the standard deviation the stock must cover, with a point for separate stock and a point for pooled stock. The values are in the table.", 260);
    var tiles = tileRow(root);
    var tSd = addTile(tiles, "Pooled standard deviation"), tUnits = addTile(tiles, "Units saved by pooling"), tGain = addTile(tiles, "Gain in expected profit"), tCut = addTile(tiles, "Cut in mismatch cost");
    var body = table(root, ["Design", "Standard deviation covered", "Optimal Q", "Expected profit", "Mismatch cost"]);
    function profit(sd) { return max - perSd * sd; }
    c.el.addEventListener("pointermove", function (evt) {
      var sd = Math.min(320, Math.max(0, c.pointerX(evt)));
      c.showTip(evt, "Standard deviation " + units(sd) + " · expected profit <b>" + dollars(profit(sd)) + "</b>", profit(sd));
    });

    function update() {
      var sepSd = 2 * m.sd, poolSd = Math.sqrt(Math.max(0, 2 * m.sd * m.sd + 2 * rho * m.sd * m.sd));
      var sepQ = 2 * (m.mean + zStar * m.sd), poolQ = 2 * m.mean + zStar * poolSd;
      c.draw({ x0: 0, x1: 320, y0: 76000, y1: 96000, yTicks: ticks(76000, 96000, 4, dollars), xTicks: ticks(0, 320, 8, units), xTitle: "Standard deviation the stock must cover (units)" });
      svg("path", { class: "curve", d: c.path(profit, 0, 320, 2) }, c.plot);
      svg("circle", { class: "dot total", r: 6, cx: c.x(sepSd), cy: c.y(profit(sepSd)) }, c.el);
      svg("text", { class: "mark-text", x: c.x(sepSd) - 8, y: c.y(profit(sepSd)) + 18, "text-anchor": "end" }, c.el, "separate stock");
      svg("circle", { class: "dot", r: 6, cx: c.x(poolSd), cy: c.y(profit(poolSd)) }, c.el);
      svg("text", { class: "mark-text", x: c.x(poolSd) + 10, y: c.y(profit(poolSd)) - 8 }, c.el, "pooled stock");
      svg("text", { class: "mark-text", x: c.x(0) + 10, y: c.y(max) - 6 }, c.el, "no uncertainty: " + dollars(max));

      tSd.value.textContent = units(poolSd); tSd.foot.textContent = "against 150 + 150 = 300";
      tUnits.value.textContent = units(sepQ - poolQ); tUnits.foot.textContent = units(sepQ) + " − " + units(poolQ);
      tGain.value.textContent = dollars(Math.round(profit(poolSd)) - Math.round(profit(sepSd))); tGain.foot.textContent = "all of it is mismatch cost";
      tCut.value.textContent = Math.round((1 - poolSd / sepSd) * 100) + "%"; tCut.foot.textContent = "the same as the cut in standard deviation";

      body.innerHTML = "";
      row(body, ["Separate local stock", "150 in each market", units1(sepQ / 2) + " per market; " + units(sepQ) + " total", dollars(profit(sepSd)), dollars(perSd * sepSd)]);
      row(body, ["Pooled stock", units(poolSd), units(poolQ), dollars(profit(poolSd)), dollars(perSd * poolSd)], "pick");
    }
    update();
  }

  function init() {
    [["nv-direct", buildDirect], ["nv-marginal", buildMarginal], ["nv-normal", buildNormal], ["nv-metrics", buildMetrics], ["nv-pooling", buildPooling]]
      .forEach(function (p) { document.querySelectorAll("." + p[0]).forEach(p[1]); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
