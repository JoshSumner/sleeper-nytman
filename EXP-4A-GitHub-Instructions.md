# EXP.4A — Chart width and spacing refinement

Branch baseline: `e3e97dfe18220e389727e377a71ea7d178e9ec95`. Apply all four changes in order, using the complete search blocks (not partial matches). Scoring, legend, patterns and other player features remain unchanged.

## Change 1

Size the SVG drawing area to the available plot width, with a desktop cap and a fixed 180px height.

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
  const W = 360;
  const H = 210;
  const L = 27;
  const R = 9;
  const T = 24;
  const B = 38;
```

### Replace With

Replace the entire search block, including its first and last lines, with the following. Leave all surrounding code unchanged.

```javascript
  const W = Math.max(240, Math.min(640, host.clientWidth || 360));
  const H = 180;
  const L = 24;
  const R = 5;
  const T = 18;
  const B = 30;
```

## Change 2

Increase label readability while retaining compression and a gap between adjacent labels.

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
    const fontSize = overlap ? 6 : 8;
    const labelWidth = slot * (overlap ? 0.35 : 0.94);
```

### Replace With

Replace the entire search block, including its first and last lines, with the following. Leave all surrounding code unchanged.

```javascript
    const fontSize = overlap ? 7 : 9;
    const labelWidth = slot * (overlap ? 0.35 : 0.90);
```

## Change 3

Redraw from the existing score arrays when the rendered chart width changes. No additional data requests are made.

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```javascript
  host.appendChild(svg);

  // Legend
```

### Replace With

Replace the entire search block, including its first and last lines, with the following. Leave all surrounding code unchanged.

```javascript
  host.appendChild(svg);

  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(() => {
      if (!svg.isConnected) {
        observer.disconnect();
        return;
      }
      const nextWidth = Math.max(240, Math.min(640, host.clientWidth || 360));
      if (nextWidth !== W) {
        observer.disconnect();
        drawPprChart(host, actual, projected);
      }
    });
    observer.observe(svg);
  }

  // Legend
```

## Change 4

Remove the aspect-ratio height constraint and center the chart on wider desktop cards.

**File:** `index.html` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For

```css
.ppr-chart-svg{display:block;width:100%;max-height:180px;overflow:visible;color:var(--chart-color)}
```

### Replace With

Replace the entire search block, including its first and last lines, with the following. Leave all surrounding code unchanged.

```css
.ppr-chart-svg{display:block;width:100%;max-width:640px;height:180px;margin-inline:auto;overflow:visible;color:var(--chart-color)}
```

### Commit Message

Commit all four changes together.

```text
Improve Player Exposure PPR chart width and label spacing
```

## Acceptance testing

Check mobile and desktop, resize an expanded card, verify adjacent labels, negative and zero scores, missing weeks, multiple charts, and unchanged statistics. The chart uses a 640px desktop cap and a 240-unit minimum drawing width; very narrow layouts may still compress labels. Browser visual testing is required.
