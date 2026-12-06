# EXP.2B — Automatic headshot transparency

Baseline: 5635ec3bc78d425e9727c87cb06013a72af45371

## Change 1 — Add processing and session cache

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For
```javascript
function renderExposureProfile(host, player) {
```

### Replace With
Replace only the single search line with this complete block. Leave the existing function body below unchanged.
```javascript
const exposureHeadshotCache = new Map();

function removeExposureHeadshotBackground(pixels, width, height) {
  const count = width * height;
  const corners = [0, width - 1, (height - 1) * width, count - 1];
  const rgb = i => [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]];
  const distance = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  const samples = corners.map(rgb);
  const background = samples.find(a => Math.min(...a) >= 160 &&
    Math.max(...a) - Math.min(...a) <= 18 &&
    samples.filter(b => distance(a, b) <= 18).length >= 2);
  if (!background) return false;

  const visited = new Uint8Array(count);
  const queue = new Int32Array(count);
  let head = 0, tail = 0;
  function visit(i) {
    if (visited[i]) return;
    visited[i] = 1;
    if (distance(rgb(i), background) <= 28) queue[tail++] = i;
  }
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  while (head < tail) {
    const i = queue[head++];
    if (i % width > 0) visit(i - 1);
    if (i % width < width - 1) visit(i + 1);
    if (i >= width) visit(i - width);
    if (i < count - width) visit(i + width);
  }
  if (tail < count * 0.05 || tail > count * 0.85) return false;
  for (let j = 0; j < tail; j++) pixels[queue[j] * 4 + 3] = 0;
  return true;
}

function getExposureHeadshot(url) {
  if (exposureHeadshotCache.has(url)) return exposureHeadshotCache.get(url);
  const task = (async () => {
    try {
      const source = new Image();
      source.crossOrigin = "anonymous";
      source.src = url;
      await source.decode();
      const scale = Math.min(1, 350 / Math.max(source.naturalWidth, source.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      if (!removeExposureHeadshotBackground(data.data, canvas.width, canvas.height)) return url;
      ctx.putImageData(data, 0, 0);
      return canvas.toDataURL("image/png");
    } catch {
      return url;
    }
  })();
  exposureHeadshotCache.set(url, task);
  if (exposureHeadshotCache.size > 64) {
    exposureHeadshotCache.delete(exposureHeadshotCache.keys().next().value);
  }
  return task;
}

function renderExposureProfile(host, player) {
```

## Change 2 — Use processed image

**File:** `app.js` (repository root)  
**Branch:** `feature/injury-report-names`

### Search For
```javascript
    image.src = `https://sleepercdn.com/content/nfl/players/${encodeURIComponent(String(player.id))}.jpg`;
```

### Replace With
Replace only that single line. Keep the existing error handler above unchanged.
```javascript
    const url = `https://sleepercdn.com/content/nfl/players/${encodeURIComponent(String(player.id))}.jpg`;
    getExposureHeadshot(url).then(src => {
      if (image.isConnected) image.src = src;
    });
```

### Commit Message
```text
Add automatic headshot background removal and bounded session cache
```
