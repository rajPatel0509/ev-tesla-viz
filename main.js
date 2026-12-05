// Has the EV industry caught up to Tesla?
// D3 v7 scatter of every EPA-rated EV trim, 2012–2026.

const METRICS = {
  rangeMi: { label: "EPA range (miles)", unit: "mi", max: 550 },
  mpge:    { label: "Efficiency (MPGe, combined)", unit: "MPGe", max: 160 }
};

const state = { metric: "rangeMi", cls: "All" };

const width = 960, height = 520;
const margin = { top: 24, right: 150, bottom: 44, left: 56 };
const innerW = width - margin.left - margin.right;
const innerH = height - margin.top - margin.bottom;

const svg = d3.select("#chart").append("svg")
  .attr("viewBox", `0 0 ${width} ${height}`)
  .attr("role", "img");
const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

const x = d3.scaleLinear().domain([2011.5, 2026.5]).range([0, innerW]);
const y = d3.scaleLinear().range([innerH, 0]);

const xAxisG = g.append("g").attr("class", "axis").attr("transform", `translate(0,${innerH})`);
const yAxisG = g.append("g").attr("class", "axis");
const yTitle = g.append("text").attr("class", "axis-title").attr("x", 0).attr("y", -10);

const dotsG = g.append("g").attr("class", "dots");
const linesG = g.append("g");
const labelsG = g.append("g");
const annoG = g.append("g").attr("class", "annotation");
const tooltip = d3.select("#tooltip");

// Deterministic horizontal jitter so dots in the same year don't stack,
// and so each dot keeps its position when the view changes.
function jitter(id) {
  const h = Math.sin(id * 12.9898) * 43758.5453;
  return (h - Math.floor(h) - 0.5) * 0.7; // ±0.35 of a year
}

d3.csv("data/ev_clean.csv", d3.autoType).then(raw => {
  const data = raw.map(d => ({
    ...d,
    isTesla: d.isTesla === true || d.isTesla === "True",
    model: String(d.model),
    baseModel: String(d.baseModel),
    jx: d.year + jitter(d.id)
  }));

  xAxisG.call(d3.axisBottom(x).tickValues(d3.range(2012, 2027, 2)).tickFormat(d3.format("d")));

  setupButtons("#metric-buttons", "metric", v => (state.metric = v));
  setupButtons("#class-buttons", "class", v => (state.cls = v));

  function update() {
    const m = state.metric;
    const meta = METRICS[m];
    const rows = state.cls === "All" ? data : data.filter(d => d.classGroup === state.cls);
    const t = d3.transition().duration(600);

    // Zero baseline on both metrics so dot height is proportional to the value.
    y.domain([0, meta.max]).nice();
    yAxisG.transition(t).call(d3.axisLeft(y).ticks(6).tickSize(-innerW))
      .call(a => a.selectAll(".tick line").attr("stroke", "#eee"))
      .call(a => a.select(".domain").remove());
    yTitle.text(meta.label);

    // Dots: draw others first so Tesla sits on top.
    const sorted = rows.slice().sort((a, b) => a.isTesla - b.isTesla);
    dotsG.selectAll("circle")
      .data(sorted, d => d.id)
      .join(
        enter => enter.append("circle")
          .attr("class", d => "dot " + (d.isTesla ? "tesla" : "other"))
          .attr("r", 3.6)
          .attr("cx", d => x(d.jx))
          .attr("cy", d => y(d[m]))
          .attr("tabindex", 0)
          .attr("opacity", 0)
          .call(e => e.transition(t).attr("opacity", 1)),
        update => update,
        exit => exit.transition(t).attr("opacity", 0).remove()
      )
      .attr("aria-label", d => `${d.year} ${d.make} ${d.model}: ${d[m]} ${meta.unit}`)
      .on("mouseenter focus", (event, d) => showDetail(event, d))
      .on("mousemove", event => moveTip(event))
      .on("mouseleave blur", hideDetail)
      .order()
      .transition(t)
      .attr("cy", d => y(d[m]));

    // Median per year for each group.
    const med = group => {
      const subset = rows.filter(d => d.isTesla === (group === "tesla"));
      return d3.rollups(subset, v => d3.median(v, d => d[m]), d => d.year)
        .map(([year, value]) => ({ year, value }))
        .sort((a, b) => a.year - b.year);
    };
    const series = [
      { key: "other", name: "Everyone else", values: med("other") },
      { key: "tesla", name: "Tesla", values: med("tesla") }
    ].filter(s => s.values.length > 0);

    const line = d3.line().x(d => x(d.year)).y(d => y(d.value));
    linesG.selectAll("path")
      .data(series, s => s.key)
      .join("path")
      .attr("class", s => "median " + s.key)
      .transition(t)
      .attr("d", s => line(s.values));

    // Direct labels at line ends (instead of a legend).
    const ends = series.map(s => ({ ...s, last: s.values[s.values.length - 1] }));
    // Nudge apart if the two end labels would overlap.
    if (ends.length === 2) {
      const [a, b] = ends.map(e => y(e.last.value));
      if (Math.abs(a - b) < 30) {
        const mid = (a + b) / 2, up = a < b ? 0 : 1;
        ends[up].ly = mid - 15; ends[1 - up].ly = mid + 15;
      }
    }
    // Two-line label: "Tesla median:" / "114 MPGe"
    const labels = labelsG.selectAll("text")
      .data(ends, s => s.key)
      .join("text")
      .attr("class", s => "end-label " + s.key)
      .attr("x", s => x(s.last.year) + 26);
    labels.selectAll("tspan")
      .data(s => [`${s.name} median:`, `${Math.round(s.last.value)} ${meta.unit}`])
      .join("tspan")
      .attr("x", function () { return this.parentNode.getAttribute("x"); })
      .attr("dy", (d, i) => (i === 0 ? 0 : "1.1em"))
      .text(d => d);
    labels.transition(t).attr("y", s => (s.ly ?? y(s.last.value)) - 4);

    drawAnnotation(rows, m, meta, t);
    updateCounts(rows);
    updateHeadline(rows, m);
  }

  // Headline states what the current view shows (latest model year, 2026).
  function updateHeadline(rows, m) {
    const latest = rows.filter(d => d.year === 2026);
    const tesla = latest.filter(d => d.isTesla), rivals = latest.filter(d => !d.isTesla);
    const h = d3.select("#headline");
    if (!tesla.length || !rivals.length) { h.text("Has the EV industry caught up to Tesla?"); return; }

    const word = m === "rangeMi" ? "range" : "efficiency";
    const rivalTop = d3.max(rivals, d => d[m]) > d3.max(tesla, d => d[m]);
    const rivalAvg = d3.median(rivals, d => d[m]) >= d3.median(tesla, d => d[m]);

    let text;
    if (rivalTop && !rivalAvg) text = `Rivals now beat Tesla's best ${word}. They still don't beat its average.`;
    else if (rivalTop && rivalAvg) text = `Rivals have caught Tesla on ${word}, at the top and on average.`;
    else if (!rivalTop && !rivalAvg) text = `Tesla still leads on ${word}, at the top and on average.`;
    else text = `Tesla has the single best ${word}, but the typical rival beats it.`;
    h.text(text);
  }

  // The one call-out for each view, computed from the data (not hard-coded).
  function drawAnnotation(rows, m, meta, t) {
    annoG.selectAll("*").remove();
    const years = d3.range(2012, 2027);
    const best = (yr, tesla) => d3.greatest(
      rows.filter(d => d.year === yr && d.isTesla === tesla), d => d[m]);

    let note = null;
    if (m === "rangeMi") {
      // First year a rival's best trim beats Tesla's best trim.
      for (const yr of years) {
        const bt = best(yr, true), bo = best(yr, false);
        if (bt && bo && bo[m] > bt[m]) {
          note = { d: bo, text: [`${yr}: ${bo.make} ${bo.baseModel} passes Tesla's best`,
                                 `(${bo[m]} vs ${bt[m]} mi)`] };
          break;
        }
      }
    } else {
      // First year Tesla's median pulls ahead of everyone else's median for good.
      const medOf = (yr, tesla) => d3.median(rows.filter(d => d.year === yr && d.isTesla === tesla), d => d[m]);
      const both = years.filter(yr => medOf(yr, true) != null && medOf(yr, false) != null);
      const ahead = both.filter((yr, i) => both.slice(i).every(z => medOf(z, true) > medOf(z, false)));
      if (ahead.length) {
        const yr = ahead[0];
        note = { d: { jx: yr, [m]: medOf(yr, true) },
                 text: [`${yr}: typical Tesla becomes more`, `efficient than typical rival`] };
      }
    }
    if (!note) return;

    const cx = x(note.d.jx), cy = y(note.d[m]);
    annoG.append("circle").attr("cx", cx).attr("cy", cy).attr("r", 8);
    if (cy < 60) {
      // Point is near the top: put the note to its left, same height.
      annoG.append("line").attr("x1", cx - 10).attr("y1", cy).attr("x2", cx - 24).attr("y2", cy);
      annoG.selectAll("text.a").data(note.text).join("text").attr("class", "a")
        .attr("text-anchor", "end")
        .attr("x", cx - 28).attr("y", (d, i) => cy - 3 + i * 15).text(d => d);
    } else {
      // Otherwise above and to the left.
      const tx = Math.max(cx - 230, 10), ty = cy - 46;
      annoG.append("line").attr("x1", cx - 6).attr("y1", cy - 6).attr("x2", tx + 200).attr("y2", ty + 6);
      annoG.selectAll("text.a").data(note.text).join("text").attr("class", "a")
        .attr("x", tx).attr("y", (d, i) => ty - 14 + i * 15).text(d => d);
    }
    annoG.attr("opacity", 0).transition(t).attr("opacity", 1);
  }

  function updateCounts(rows) {
    const nT = rows.filter(d => d.isTesla).length;
    const warn = nT > 0 && nT < 10 ? ` Only ${nT} Tesla trims here, so compare with care.` : "";
    d3.select("#counts").text(
      `Showing ${rows.length.toLocaleString()} trims: ${nT} Tesla, ${(rows.length - nT).toLocaleString()} from other makers.${warn}`);
  }

  // Details on demand + highlight every trim of the same model across years.
  function showDetail(event, d) {
    dotsG.classed("dimmed", true);
    dotsG.selectAll("circle").classed("hl", o => o.make === d.make && o.baseModel === d.baseModel);
    tooltip.attr("hidden", null).html(`
      <div class="tt-title">${d.year} ${d.make} ${d.model}</div>
      <table>
        <tr><td>Range</td><td>${d.rangeMi} mi</td></tr>
        <tr><td>Efficiency</td><td>${d.mpge} MPGe</td></tr>
        <tr><td>Energy use</td><td>${d.kwhPer100mi} kWh/100 mi</td></tr>
        <tr><td>Est. yearly cost</td><td>$${d.annualCost.toLocaleString()}</td></tr>
        <tr><td>Class</td><td>${d.VClass}</td></tr>
      </table>`);
    moveTip(event);
  }
  function moveTip(event) {
    let px, py;
    if (event.clientX != null && event.type !== "focus") { px = event.clientX; py = event.clientY; }
    else { const r = event.target.getBoundingClientRect(); px = r.right; py = r.top; }
    const tw = tooltip.node().offsetWidth;
    tooltip.style("left", Math.min(px + 14, window.innerWidth - tw - 8) + "px")
           .style("top", (py + 14) + "px");
  }
  function hideDetail() {
    dotsG.classed("dimmed", false);
    dotsG.selectAll("circle").classed("hl", false);
    tooltip.attr("hidden", true);
  }

  function setupButtons(sel, attr, set) {
    const btns = d3.select(sel).selectAll("button");
    btns.on("click", function () {
      btns.attr("aria-pressed", "false");
      d3.select(this).attr("aria-pressed", "true");
      set(this.dataset[attr]);
      update();
    });
  }

  update();
});
