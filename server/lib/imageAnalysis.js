import sharp from 'sharp';

function srgbToLinear(v) {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function rgbToLab([r, g, b]) {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  let x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
  let y = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
  let z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x);
  y = f(y);
  z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function labDist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function rgbDist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function kmeans(pointsLab, rgbPoints, k = 5) {
  if (pointsLab.length <= k) {
    return pointsLab.map((lab, i) => ({ lab, rgb: rgbPoints[i], count: 1 }));
  }
  const mean = [0, 0, 0];
  for (const p of pointsLab) {
    mean[0] += p[0];
    mean[1] += p[1];
    mean[2] += p[2];
  }
  mean[0] /= pointsLab.length;
  mean[1] /= pointsLab.length;
  mean[2] /= pointsLab.length;

  // 确定性最远点初始化：从离均值最远的点开始，保证结果稳定可复现
  const centers = [];
  let firstIdx = 0;
  let firstDist = -1;
  pointsLab.forEach((p, i) => {
    const d = labDist(p, mean);
    if (d > firstDist) {
      firstDist = d;
      firstIdx = i;
    }
  });
  centers.push([...pointsLab[firstIdx]]);
  while (centers.length < k) {
    let bestIdx = -1;
    let bestDist = -1;
    for (let i = 0; i < pointsLab.length; i += 1) {
      let minD = Infinity;
      for (const c of centers) minD = Math.min(minD, labDist(pointsLab[i], c));
      if (minD > bestDist) {
        bestDist = minD;
        bestIdx = i;
      }
    }
    if (bestIdx < 0 || bestDist < 4) break;
    centers.push([...pointsLab[bestIdx]]);
  }

  let assignments = new Array(pointsLab.length).fill(0);
  for (let iter = 0; iter < 10; iter += 1) {
    const sums = centers.map(() => ({ lab: [0, 0, 0], rgb: [0, 0, 0], count: 0 }));
    for (let i = 0; i < pointsLab.length; i += 1) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < centers.length; c += 1) {
        const d = labDist(pointsLab[i], centers[c]);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      assignments[i] = best;
      const s = sums[best];
      s.count += 1;
      for (let ch = 0; ch < 3; ch += 1) {
        s.lab[ch] += pointsLab[i][ch];
        s.rgb[ch] += rgbPoints[i][ch];
      }
    }
    let changed = false;
    for (let c = 0; c < centers.length; c += 1) {
      if (sums[c].count === 0) continue;
      const next = sums[c].lab.map((v) => v / sums[c].count);
      if (labDist(next, centers[c]) > 0.25) changed = true;
      centers[c] = next;
    }
    if (!changed && iter > 0) break;
  }

  const clusters = centers.map((lab, c) => {
    let count = 0;
    const rgb = [0, 0, 0];
    for (let i = 0; i < pointsLab.length; i += 1) {
      if (assignments[i] === c) {
        count += 1;
        rgb[0] += rgbPoints[i][0];
        rgb[1] += rgbPoints[i][1];
        rgb[2] += rgbPoints[i][2];
      }
    }
    return { lab, rgb: count ? rgb.map((v) => Math.round(v / count)) : [0, 0, 0], count };
  });
  return clusters.filter((c) => c.count > 0).sort((a, b) => b.count - a.count);
}

/**
 * 分析图片主色与辅色。
 * 优先过滤白底/纯色背景与透明区域；如果过滤后像素过少，自动回退到全图重新聚类。
 */
export async function analyzeImageColors(buffer, colorLookup, { size = 72 } = {}) {
  const { data, info } = await sharp(buffer)
    .rotate()
    .resize(size, size, { fit: 'inside', withoutEnlargement: false })
    .flatten({ background: '#F7F4EE' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const pixels = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      pixels.push([data[i], data[i + 1], data[i + 2], x, y]);
    }
  }

  // 采样边框颜色，判断是否为浅色/纯色背景
  const border = pixels.filter((p) => p[3] < 3 || p[4] < 3 || p[3] >= width - 3 || p[4] >= height - 3);
  const cornerRgb = [median(border.map((p) => p[0])), median(border.map((p) => p[1])), median(border.map((p) => p[2]))];
  const cornerMax = Math.max(...cornerRgb);
  const cornerMin = Math.min(...cornerRgb);
  const cornerLum = (0.299 * cornerRgb[0] + 0.587 * cornerRgb[1] + 0.114 * cornerRgb[2]) / 255;
  const cornerChroma = cornerMax - cornerMin;
  const bgIsLight = cornerLum > 0.84 && cornerChroma < 26;

  const isBackground = (p) => {
    const mx = Math.max(p[0], p[1], p[2]);
    const mn = Math.min(p[0], p[1], p[2]);
    if (bgIsLight) return mn > 216 && mx - mn < 30;
    return rgbDist(p, cornerRgb) < 42;
  };

  let kept = pixels.filter((p) => !isBackground(p));
  if (kept.length < pixels.length * 0.2 || kept.length < 60) kept = pixels;

  const rgbPoints = kept.map((p) => [p[0], p[1], p[2]]);
  const labPoints = rgbPoints.map(rgbToLab);
  const clusters = kmeans(labPoints, rgbPoints, 5);
  const totalKept = kept.length;

  const paletteEntries = Object.entries(colorLookup.byName).filter(([name]) => name !== '花色');

  const raw = clusters
    .filter((c) => c.count / totalKept >= 0.025)
    .map((c) => {
      let best = null;
      let bestD = Infinity;
      for (const [name, info2] of paletteEntries) {
        const d = labDist(c.lab, rgbToLab(hexToRgbLocal(info2.hex)));
        if (d < bestD) {
          bestD = d;
          best = { name, hex: info2.hex, element: info2.element };
        }
      }
      return { ...c, share: c.count / totalKept, color: best, distance: bestD };
    });

  if (!raw.length) {
    const fallback = clusters[0] || { rgb: [239, 231, 215], count: 1 };
    raw.push({
      ...fallback,
      lab: rgbToLab(fallback.rgb),
      share: 1,
      color: { name: '米白', hex: '#EFE7D7', element: 'metal' },
      distance: 0,
    });
  }

  // 合并映射到同一颜色的色块
  const merged = new Map();
  for (const c of raw) {
    if (!c.color) continue;
    const prev = merged.get(c.color.name);
    if (prev) {
      prev.share += c.share;
      prev.count += c.count;
    } else {
      merged.set(c.color.name, { ...c });
    }
  }
  const ranked = [...merged.values()].sort((a, b) => b.share - a.share);
  const main = ranked[0];
  const secondary = ranked
    .slice(1)
    .filter((c) => c.share >= 0.08 && c.color.name !== main.color.name)
    .slice(0, 2);

  return {
    main_color: main.color.name,
    main_hex: main.color.hex,
    main_element: main.color.element,
    main_share: Number(main.share.toFixed(3)),
    secondary_colors: secondary.map((c) => c.color.name),
    clusters: ranked.map((c) => ({
      color: c.color.name,
      hex: c.color.hex,
      share: Number(c.share.toFixed(3)),
      rgb: c.rgb,
    })),
  };
}

function hexToRgbLocal(hex) {
  const h = String(hex).replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
