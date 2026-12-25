/* Browser-only, single-hand silhouette tracker. Keep the hand out of frame
   during the initial background capture. All coordinates use the raw image. */
(() => {
  'use strict';
  const clamp = v => Math.min(1, Math.max(0, v));
  const warm = (r, g, b) =>
    r > 31 && r >= g - 2 && r - b > 5 && g >= b - 19 &&
    r - g < 98 && r - b < 147 && g - b < 83;

  class HandTracker {
    constructor() {
      this.canvas = document.createElement('canvas');
      this.ctx = this.canvas.getContext('2d', {willReadFrequently: true, alpha: false});
      this.reset();
    }
    reset() {
      this.start = null;
      this.last = -Infinity;
      this.hit = 0;
      this.locked = false;
      this.x = this.y = this.openness = 0.5;
      this.confidence = this.radius = 0;
      this.calibrating = true;
    }
    result() {
      const {x, y, openness, confidence, calibrating, radius} = this;
      return {detected: this.locked, x, y, openness, confidence, calibrating, radius};
    }
    resize(w, h) {
      this.canvas.width = w;
      this.canvas.height = h;
      const n = w * h;
      this.bg = new Float32Array(n * 4);
      this.raw = new Uint8Array(n);
      this.distance = new Uint16Array(n);
      this.labels = new Int32Array(n);
      this.queue = new Int32Array(n);
      this.steps = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
      this.reset();
    }
    update(source, now = performance.now()) {
      const sw = source.videoWidth ?? source.width;
      const sh = source.videoHeight ?? source.height;
      if (!sw || !sh || source.readyState < 2) return this.result();
      const scale = Math.min(152 / Math.min(sw, sh), 272 / Math.max(sw, sh));
      const w = Math.round(sw * scale), h = Math.round(sh * scale), n = w * h;
      if (!this.bg || w !== this.canvas.width || h !== this.canvas.height) this.resize(w, h);
      this.ctx.drawImage(source, 0, 0, w, h);
      const data = this.ctx.getImageData(0, 0, w, h).data;
      const {bg, raw, distance: d, labels, steps, queue} = this;
      if (this.start === null) {
        this.start = now;
        bg.set(data);
      }
      if (now - this.start < 700) {
        for (let i = 0; i < data.length; i++) bg[i] += 0.33 * (data[i] - bg[i]);
        return this.result();
      }
      this.calibrating = false;
      // Median brightness shift compensates for the camera's auto-exposure.
      const shifts = [];
      for (let i = 4; i < data.length; i += 4 * 113) shifts.push(data[i + 1] - bg[i + 1]);
      shifts.sort((a, b) => a - b);
      const exposure = shifts[shifts.length >> 1];
      for (let i = 0, j = 0; i < n; i++, j += 4) {
        const r = data[j], g = data[j + 1], b = data[j + 2];
        const dr = r - bg[j], dg = g - bg[j + 1], db = b - bg[j + 2];
        const light = Math.abs((dr + 2 * dg + db) / 4 - exposure);
        const color = Math.max(Math.abs(dr - dg), Math.abs(dr - db), Math.abs(dg - db));
        raw[i] = warm(r, g, b) && (light > 19 || color > 15 || light + color > 23) ? 1 : 0;
      }
      // Majority filter and a two-pass chamfer transform. The largest interior
      // disk estimates the palm while ignoring thin fingers and motion edges.
      labels.fill(0);
      d.fill(0);
      for (let i = w + 1; i < n - w - 1; i++) {
        if (i % w === 0 || i % w === w - 1) continue;
        const count = raw[i - w - 1] + raw[i - w] + raw[i - w + 1] +
          raw[i - 1] + raw[i] + raw[i + 1] + raw[i + w - 1] + raw[i + w] + raw[i + w + 1];
        if (count < 4) continue;
        d[i] = Math.min(d[i - w] + 3, d[i - 1] + 3, d[i - w - 1] + 4, d[i - w + 1] + 4);
      }
      for (let i = n - w - 2; i > w; i--) {
        if (d[i]) d[i] = Math.min(d[i], d[i + w] + 3, d[i + 1] + 3, d[i + w - 1] + 4, d[i + w + 1] + 4);
      }
      let best = null, id = 0;
      const unit = Math.min(w, h);
      const minRadius = 0.033 * unit;
      const recent = now - this.last < 380;
      for (let i = w; i < n - w; i++) {
        if (d[i] < 3 * minRadius || labels[i]) continue;
        let len = 1, peak = i, value = 0, bottom = 0, prevSkin = 0;
        queue[0] = i;
        labels[i] = ++id;
        for (let k = 0; k < len; k++) {
          const p = queue[k], py = (p / w) | 0, j = p * 4;
          bottom = Math.max(bottom, py);
          if (warm(bg[j], bg[j + 1], bg[j + 2])) prevSkin++;
          const v = d[p] * (1 - 0.26 * py / h);
          if (v > value) { peak = p; value = v; }
          for (const offset of steps) {
            const q = p + offset;
            if (d[q] && !labels[q]) { labels[q] = id; queue[len++] = q; }
          }
        }
        const r = d[peak] / 3 - 0.3;
        if (len < 4 * minRadius ** 2 || len > n * 0.45 || r > unit * 0.265 || r < minRadius - 0.5) continue;
        const px = peak % w, py = (peak / w) | 0;
        const x = (px + 0.5) / w, y = (py + 0.5) / h;
        const close = recent ? clamp(1 - Math.hypot(x - this.x, y - this.y) / 0.36) : 0;
        // Count angular sectors occupied by extended fingers. Ignore the
        // downward arc so a visible wrist does not count as a finger.
        const bins = new Uint8Array(48);
        let above = 0;
        for (let k = 0; k < len; k++) {
          const p = queue[k], dx = p % w - px, dy = ((p / w) | 0) - py;
          if (dy > 0.48 * Math.abs(dx)) continue;
          const dist2 = dx * dx + dy * dy;
          if (dist2 > 14.44 * r * r || dist2 < 2.72 * r * r) continue;
          const sector = Math.floor((Math.atan2(dx, -dy) + 2.04) * (48 / 4.08));
          bins[sector] |= dist2 > 4.41 * r * r ? 3 : 1;
          if (dy < -1.4 * r) above++;
        }
        let extended = 0, long = 0, lobes = 0;
        for (let k = 0; k < bins.length; k++) {
          if (bins[k] && !bins[k - 1]) lobes++;
          if (bins[k]) extended++;
          if (bins[k] === 3) long++;
        }
        const openness = 0.53 * clamp((extended - 4) / 12) +
          0.32 * clamp((long - 1) / 8) + 0.15 * clamp(above / (r * r));
        const wrist = (bottom - py) > 1.65 * r;
        const central = Math.abs(x - 0.5) < 0.275 && y < 0.66;
        // Head movement leaves a crescent or oval near the center. To start
        // tracking there, look for distinct fingertips or a fist with a wrist.
        if (!close && central && lobes < 2 && (extended > 3 || bottom - py < 2.35 * r)) continue;
        if (!close && openness < 0.36 && !wrist && prevSkin > len * 0.7) continue;
        const confidence = clamp(0.32 + 0.27 * clamp((r - minRadius) / 6) +
          0.34 * openness + 0.21 * wrist + 0.33 * close - 0.19 * prevSkin / len);
        const score = confidence + 0.6 * close + 0.15 * Math.min(r / 16, 1);
        if (confidence >= 0.36 && (!best || score > best.score))
          best = {x, y, openness, radius: r / unit, confidence, score};
      }
      if (best) {
        const dt = Math.max(8, now - this.last);
        const a = recent ? 1 - Math.exp(-dt / 68) : 1;
        const b = recent ? 1 - Math.exp(-dt / 108) : 1;
        this.x += a * (best.x - this.x);
        this.y += a * (best.y - this.y);
        this.radius += a * (best.radius - this.radius);
        this.openness += b * (best.openness - this.openness);
        this.confidence = best.confidence;
        this.last = now;
        this.hit++;
        this.locked = this.hit >= 2;
      } else if (now - this.last > 165) {
        this.locked = false;
        this.hit = this.confidence = 0;
      }
      return this.result();
    }
  }
  window.HandTracker = HandTracker;
})();
