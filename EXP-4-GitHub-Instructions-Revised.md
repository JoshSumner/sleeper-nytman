# EXP.4 — Full-PPR bar chart with outside-end data labels

This revised guide supersedes the original EXP.4 instructions. Apply it to the pre-EXP.4 baseline only.

Baseline: `3bdfff7aa7dd31392961d27b914cdc2fe8a4ac17`. Replace complete blocks, not partial search matches.

## Change 1

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
function drawPprChart(host, actual, projected) {
  host.replaceChildren();

  const actualGames = actual
    .map((points, i) => ({
      points,
      week: i + 1
    }))
    .filter(item => item.points !== null);

  const projectedGames = projected
    .map((points, i) => ({
      points,
      week: i + 1
    }))
    .filter(item => item.points !== null);

  if (!actualGames.length &&
      !projectedGames.length) {
    host.textContent =
      "No PPR scoring data available.";
    return;
  }

  const W = 360;
  const H = 174;
  const L = 27;
  const R = 9;
  const T = 18;
  const B = 27;

  const allPoints = [
    ...actualGames,
    ...projectedGames
  ].map(item => item.points);

  const top = Math.max(
    5,
    Math.ceil(Math.max(...allPoints) / 5) * 5 + 5
  );

  const x = week =>
    L + (week - 1) * (W - L - R) / 16;

  const y = value =>
    T + (top - value) * (H - T - B) / top;

  const ns = "http://www.w3.org/2000/svg";

  const svg = document.createElementNS(
    ns, "svg"
  );

  svg.setAttribute(
    "viewBox",
    `0 0 ${W} ${H}`
  );

  svg.setAttribute("role", "img");
  svg.classList.add("ppr-chart-svg");

  const node = (tag, attrs, content) => {
    const element = document.createElementNS(
      ns, tag
    );

    for (const [key, value] of Object.entries(attrs)) {
      element.setAttribute(key, String(value));
    }

    if (content != null) {
      element.textContent = String(content);
    }

    svg.appendChild(element);
    return element;
  };

  // Horizontal gridlines
  for (const tick of [0, top / 2, top]) {
    node("line", {
      x1: L,
      x2: W - R,
      y1: y(tick),
      y2: y(tick),
      class: "ppr-grid"
    });

    node("text", {
      x: L - 5,
      y: y(tick) + 3,
      "text-anchor": "end",
      class: "ppr-axis"
    }, Math.round(tick));
  }

  // Average based only on actual games
  let average = null;
  let low = null;
  let high = null;

  if (actualGames.length) {
    average = actualGames.reduce(
      (sum, item) => sum + item.points,
      0
    ) / actualGames.length;

    low = actualGames.reduce(
      (a, b) => b.points < a.points ? b : a
    );

    high = actualGames.reduce(
      (a, b) => b.points > a.points ? b : a
    );

    node("line", {
      x1: L,
      x2: W - R,
      y1: y(average),
      y2: y(average),
      class: "ppr-average"
    });
  }

  // Draw solid actual segments.
  // Missing scores create gaps.
  let run = [];

  function drawActualRun() {
    if (!run.length) return;

    const coords = run.map(item =>
      `${x(item.week)},${y(item.points)}`
    );

    if (run.length > 1) {
      node("polygon", {
        points:
          `${x(run[0].week)},${y(0)} ` +
          coords.join(" ") + " " +
          `${x(run[run.length - 1].week)},${y(0)}`,
        class: "ppr-fill"
      });

      node("polyline", {
        points: coords.join(" "),
        class: "ppr-line"
      });
    }

    run = [];
  }

  actual.forEach((points, index) => {
    if (points === null) {
      drawActualRun();
    } else {
      run.push({
        week: index + 1,
        points
      });
    }
  });

  drawActualRun();

  // Actual dots
  for (const item of actualGames) {
    node("circle", {
      cx: x(item.week),
      cy: y(item.points),
      r: 2.6,
      class: "ppr-dot"
    });
  }

  // Dashed transition and projected segments.
  // Only connect consecutive available weeks.
  const lastActual = actualGames.length
    ? actualGames[actualGames.length - 1]
    : null;

  const projectedByWeek = new Map(
    projectedGames.map(item => [
      item.week, item
    ])
  );

  if (lastActual) {
    const next = projectedByWeek.get(
      lastActual.week + 1
    );

    if (next) {
      node("line", {
        x1: x(lastActual.week),
        y1: y(lastActual.points),
        x2: x(next.week),
        y2: y(next.points),
        class: "ppr-projection-line"
      });
    }
  }

  for (let week = 1; week < 17; week++) {
    const first = projectedByWeek.get(week);
    const second = projectedByWeek.get(week + 1);

    if (!first || !second) continue;

    node("line", {
      x1: x(first.week),
      y1: y(first.points),
      x2: x(second.week),
      y2: y(second.points),
      class: "ppr-projection-line"
    });
  }

  for (const item of projectedGames) {
    node("circle", {
      cx: x(item.week),
      cy: y(item.points),
      r: 2.5,
      class: "ppr-projection-dot"
    });
  }

  // Highlight actual high and low
  if (low) {
    node("circle", {
      cx: x(low.week),
      cy: y(low.points),
      r: 5,
      class: "ppr-low-dot"
    });
  }

  if (high && high.week !== low.week) {
    node("circle", {
      cx: x(high.week),
      cy: y(high.points),
      r: 5,
      class: "ppr-high-dot"
    });
  }

  // Week labels
  for (let week = 1; week <= 17; week++) {
    if (
      week !== 1 &&
      week !== 17 &&
      week % 2 === 0
    ) {
      continue;
    }

    node("text", {
      x: x(week),
      y: H - 7,
      "text-anchor": "middle",
      class: "ppr-axis"
    }, `W${week}`);
  }

  host.appendChild(svg);

  // Legend
  const legend = append(
    host, "div", "", "ppr-chart-legend"
  );

  for (const [label, className] of [
    ["Actual", "actual"],
    ["Projected", "projected"]
  ]) {
    const item = append(
      legend, "span", "", className
    );

    append(item, "i");
    append(item, "span", label);
  }

  // Actual-only statistics
  if (actualGames.length) {
    const footer = append(
      host, "div", "", "ppr-chart-footer"
    );

    append(
      footer,
      "span",
      `Low ${low.points.toFixed(1)} · W${low.week}`,
      "ppr-low"
    );

    append(
      footer,
      "span",
      `Avg ${average.toFixed(1)}`,
      "ppr-avg"
    );

    append(
      footer,
      "span",
      `High ${high.points.toFixed(1)} · W${high.week}`,
      "ppr-high"
    );
  }

  append(
    host,
    "div",
    "Dashed = projections · Statistics use actual games only",
    "ppr-chart-subtitle"
  );
}
```

### Replace With

Replace the entire search block, including its first and last lines. Leave all surrounding code unchanged.

```javascript
let pprChartPatternSequence = 0;

function drawPprChart(host, actual, projected) {
  host.replaceChildren();

  const actualGames = actual
    .map((points, i) => ({
      points,
      week: i + 1
    }))
    .filter(item => item.points !== null);

  const projectedGames = projected
    .map((points, i) => ({
      points,
      week: i + 1
    }))
    .filter(item => item.points !== null);

  if (!actualGames.length &&
      !projectedGames.length) {
    host.textContent =
      "No PPR scoring data available.";
    return;
  }

  const W = 360;
  const H = 210;
  const L = 27;
  const R = 9;
  const T = 24;
  const B = 38;

  const allPoints = [
    ...actualGames,
    ...projectedGames
  ].map(item => item.points);

  const top = Math.max(
    5,
    Math.ceil(Math.max(...allPoints) / 5) * 5 + 5
  );

  const bottom = Math.min(0, Math.floor(Math.min(...allPoints) / 5) * 5);
  const slot = (W - L - R) / 17;
  const x = week => L + (week - 0.5) * slot;
  const y = value =>
    T + (top - value) * (H - T - B) / (top - bottom);

  const ns = "http://www.w3.org/2000/svg";

  const svg = document.createElementNS(
    ns, "svg"
  );

  svg.setAttribute(
    "viewBox",
    `0 0 ${W} ${H}`
  );

  svg.setAttribute("role", "img");
  svg.classList.add("ppr-chart-svg");

  const node = (tag, attrs, content) => {
    const element = document.createElementNS(
      ns, tag
    );

    for (const [key, value] of Object.entries(attrs)) {
      element.setAttribute(key, String(value));
    }

    if (content != null) {
      element.textContent = String(content);
    }

    svg.appendChild(element);
    return element;
  };

  const patternId = `ppr-projection-${++pprChartPatternSequence}`;
  const defs = node("defs", {});
  const pattern = node("pattern", {
    id: patternId, width: 5, height: 5,
    patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)"
  });
  defs.appendChild(pattern);
  pattern.appendChild(node("rect", {
    width: 5, height: 5, fill: "currentColor", opacity: 0.12
  }));
  pattern.appendChild(node("line", {
    x1: 0, y1: 0, x2: 0, y2: 5,
    stroke: "currentColor", "stroke-width": 2
  }));
  svg.setAttribute("aria-label", "Weekly full-PPR scores and projections");

  // Horizontal gridlines, including zero for negative scores.
  for (const tick of [...new Set([bottom, 0, top / 2, top])]) {
    node("line", {
      x1: L,
      x2: W - R,
      y1: y(tick),
      y2: y(tick),
      class: "ppr-grid"
    });

    node("text", {
      x: L - 5,
      y: y(tick) + 3,
      "text-anchor": "end",
      class: "ppr-axis"
    }, Number(tick.toFixed(1)));
  }

  // Average based only on actual games
  let average = null;
  let low = null;
  let high = null;

  if (actualGames.length) {
    average = actualGames.reduce(
      (sum, item) => sum + item.points,
      0
    ) / actualGames.length;

    low = actualGames.reduce(
      (a, b) => b.points < a.points ? b : a
    );

    high = actualGames.reduce(
      (a, b) => b.points > a.points ? b : a
    );

    node("line", {
      x1: L,
      x2: W - R,
      y1: y(average),
      y2: y(average),
      class: "ppr-average"
    });
  }

  // Independent bars preserve missing weeks and distinguish zero scores.
  const actualByWeek = new Map(actualGames.map(item => [item.week, item]));
  const projectedByWeek = new Map(projectedGames.map(item => [item.week, item]));

  const scoreLabels = [];

  function drawBar(item, isProjected) {
    const overlap = actualByWeek.has(item.week) && projectedByWeek.has(item.week);
    const width = slot * (overlap ? 0.36 : 0.68);
    const center = x(item.week) + (overlap ? (isProjected ? width / 2 : -width / 2) : 0);
    const zero = y(0);
    const score = y(item.points);
    const bar = node("rect", {
      x: center - width / 2,
      y: item.points === 0 ? zero - 1 : Math.min(zero, score),
      width,
      height: Math.max(1, Math.abs(zero - score)),
      rx: 0.7,
      fill: isProjected ? `url(#${patternId})` : "currentColor",
      stroke: isProjected ? "currentColor" : "none",
      "stroke-width": 0.7
    });
    scoreLabels.push({ item, isProjected, center, score, overlap });
    bar.appendChild(node("title", {},
      `Week ${item.week}: ${item.points.toFixed(1)} PPR (${isProjected ? "projected" : "actual"})`
    ));
  }

  actualGames.forEach(item => drawBar(item, false));
  projectedGames.forEach(item => drawBar(item, true));

  // Keep the actual-only average visible above the bars.
  if (average !== null) {
    const averageLine = svg.querySelector(".ppr-average");
    if (averageLine) svg.appendChild(averageLine);
  }

  // Outside-end labels are drawn last so the average line cannot cover them.
  for (const { item, isProjected, center, score, overlap } of scoreLabels) {
    const label = item.points.toFixed(1);
    const fontSize = overlap ? 6 : 8;
    const labelWidth = slot * (overlap ? 0.35 : 0.94);
    const attrs = {
      x: center,
      y: item.points < 0 ? score + 10 : score - 4,
      "text-anchor": "middle",
      "font-size": fontSize,
      "font-weight": 600,
      fill: isProjected ? "currentColor" : "var(--muted, #aab4c2)",
      stroke: "none",
      "pointer-events": "none"
    };
    if (label.length * fontSize * 0.62 > labelWidth) {
      attrs.textLength = labelWidth;
      attrs.lengthAdjust = "spacingAndGlyphs";
    }
    node("text", attrs, label);
  }

  // Week labels
  for (let week = 1; week <= 17; week++) {
    if (
      week !== 1 &&
      week !== 17 &&
      week % 2 === 0
    ) {
      continue;
    }

    node("text", {
      x: x(week),
      y: H - 7,
      "text-anchor": "middle",
      class: "ppr-axis"
    }, `W${week}`);
  }

  host.appendChild(svg);

  // Legend
  const legend = append(
    host, "div", "", "ppr-chart-legend"
  );

  for (const [label, className] of [
    ["Actual", "actual"],
    ["Projected", "projected"],
    ["Average", "average"]
  ]) {
    const item = append(
      legend, "span", "", className
    );

    append(item, "i");
    append(item, "span", label);
  }

  // Actual-only statistics
  if (actualGames.length) {
    const footer = append(
      host, "div", "", "ppr-chart-footer"
    );

    append(
      footer,
      "span",
      `Low ${low.points.toFixed(1)} · W${low.week}`,
      "ppr-low"
    );

    append(
      footer,
      "span",
      `Avg ${average.toFixed(1)}`,
      "ppr-avg"
    );

    append(
      footer,
      "span",
      `High ${high.points.toFixed(1)} · W${high.week}`,
      "ppr-high"
    );
  }

  append(
    host,
    "div",
    "Striped = projections · Statistics use actual games only",
    "ppr-chart-subtitle"
  );
}
```

## Change 2

**File:** `index.html` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```css
.ppr-chart-legend i {
  display: inline-block;
  width: 18px;
  border-top: 2px solid var(--chart-color);
}

.ppr-chart-legend .projected i {
  border-top-style: dashed;
}
```

### Replace With

Replace the entire search block, including its first and last lines. Leave all surrounding code unchanged.

```css
.ppr-chart-legend i {
  display: inline-block;
  width: 14px;
  height: 10px;
  box-sizing: border-box;
  border-radius: 1px;
  background: var(--chart-color);
}

.ppr-chart-legend .projected i {
  border: 1px solid var(--chart-color);
  background: repeating-linear-gradient(135deg, var(--chart-color) 0 1px, transparent 1px 4px);
}

.ppr-chart-legend .average i {
  height: 0;
  background: none;
  border-top: 1px dashed var(--muted);
}

.ppr-chart-legend {
  flex-wrap: wrap;
}
```

## Commit Message

```text
Convert Player Exposure PPR chart to labeled solid and striped weekly bars
```

## Acceptance testing

Check desktop and mobile, multiple open charts, missing and zero scores, negative scores, position colors, actual-only statistics and unchanged trading cards. Native SVG titles provide score hover details; mobile tap behavior is not guaranteed. Bye weeks are not separately identified by this renderer and remain gaps when scores are missing.


Verify every available score has a one-decimal label, positive and zero labels appear above the bar, negative labels below, and missing weeks have no label. Check adjacent labels, overlapping actual/projected weeks, and clipping on narrow screens. Labels compress when needed; very narrow screens may reduce readability.
