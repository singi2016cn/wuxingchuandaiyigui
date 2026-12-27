import { formatDateTime } from '../../../server/lib/time.js';
import { getState, persist, nextSeq } from './db';
import type { DemoDraftRow } from './db';
import { demoElementService } from './element';

// 与 server/lib/recognition.js 保持一致的品类/材质/厚薄线索
const CATEGORY_ALIASES: [string, string][] = [
  ['羊羔毛外套', '毛绒外套'],
  ['羊羔绒', '毛绒外套'],
  ['摇粒绒', '毛绒外套'],
  ['针织开衫', '针织开衫'],
  ['西装外套', '西装'],
  ['高领打底', '高领打底'],
  ['羽绒服', '羽绒服'],
  ['羽绒', '羽绒服'],
  ['开衫', '针织开衫'],
  ['半身裙', '半身裙'],
  ['连衣裙', '连衣裙'],
  ['套装裙', '套装裙'],
  ['牛仔裤', '牛仔裤'],
  ['阔腿裤', '阔腿裤'],
  ['鲨鱼裤', '鲨鱼裤'],
  ['休闲裤', '休闲裤'],
  ['打底衫', '打底衫'],
  ['打底', '打底衫'],
  ['运动鞋', '运动鞋'],
  ['乐福鞋', '乐福鞋'],
  ['高跟鞋', '高跟鞋'],
  ['手提包', '手提包'],
  ['斜挎包', '斜挎包'],
  ['托特包', '托特包'],
  ['双肩包', '双肩包'],
  ['长裙', '长裙'],
  ['裙子', '半身裙'],
  ['裤子', '休闲裤'],
  ['西裤', '休闲裤'],
  ['短袖', 'T恤'],
  ['t恤', 'T恤'],
  ['tee', 'T恤'],
  ['衬衫', '衬衫'],
  ['衬衣', '衬衫'],
  ['针织衫', '针织衫'],
  ['毛衣', '毛衣'],
  ['卫衣', '卫衣'],
  ['棉服', '棉服'],
  ['大衣', '大衣'],
  ['风衣', '风衣'],
  ['西装', '西装'],
  ['吊带', '吊带'],
  ['背心', '背心'],
  ['球鞋', '运动鞋'],
  ['板鞋', '运动鞋'],
  ['短靴', '短靴'],
  ['靴子', '短靴'],
  ['包包', '手提包'],
  ['背包', '双肩包'],
  ['围巾', '围巾'],
  ['帽子', '帽子'],
  ['项链', '项链'],
  ['耳环', '耳环'],
  ['耳饰', '耳环'],
  ['腰带', '腰带'],
  ['皮带', '腰带'],
];

const MATERIAL_HINTS: [string, string][] = [
  ['羊绒', '羊绒'],
  ['羊毛', '羊毛'],
  ['针织', '针织'],
  ['牛仔', '牛仔'],
  ['羽绒', '羽绒'],
  ['毛绒', '毛绒'],
  ['真皮', '皮革'],
  ['皮革', '皮革'],
  ['雪纺', '雪纺'],
  ['真丝', '真丝'],
  ['帆布', '帆布'],
  ['涤纶', '涤纶'],
  ['尼龙', '尼龙'],
  ['呢子', '呢'],
  ['棉', '棉'],
  ['呢', '呢'],
];

const THICKNESS_HINTS: [string, string][] = [
  ['加厚', '厚'],
  ['加绒', '厚'],
  ['厚款', '厚'],
  ['厚实', '厚'],
  ['薄款', '薄'],
  ['轻薄', '薄'],
  ['超薄', '薄'],
  ['常规', '中等'],
  ['适中', '中等'],
];

const SOURCE_LABELS: Record<string, string> = {
  vision_ai: 'AI 视觉识别',
  'image+filename': '图像分析 + 文件名线索',
  image: '图像主色分析',
  manual: '手动填写',
  'image+learned': '图像分析 + 已学习规则',
};

function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { status });
}

function decodeName(name: string): string {
  return String(name || 'clothing.jpg').normalize('NFC');
}

function stripExt(filename: string): string {
  return String(filename || '').replace(/\.[a-zA-Z0-9]{1,6}$/, '');
}

function clampInt(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(Number(n) || 0)));
}

function uniqueStrings(arr: string[]): string[] {
  return [...new Set(arr.filter(Boolean))];
}

// ---------- 图片读取与压缩 ----------

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = src;
  });
}

async function loadImageFromBlob(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await loadImage(url);
  } catch {
    fail(400, '无法解析这张图片，请上传 JPG、PNG 或 WebP 格式');
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  try {
    return await loadImage(dataUrl);
  } catch {
    fail(400, '图片读取失败，请重新上传');
  }
}

function imageToDataUrl(img: HTMLImageElement, maxSide = 560, quality = 0.72): string {
  const nw = img.naturalWidth || img.width || 1;
  const nh = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxSide / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) fail(500, '当前浏览器不支持图片处理，请更换浏览器后重试');
  ctx!.fillStyle = '#F7F4EE';
  ctx!.fillRect(0, 0, w, h);
  ctx!.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

// ---------- 浏览器端主色分析（与 server/lib/imageAnalysis.js 同算法，改用 canvas 取像素） ----------

function srgbToLinear(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function rgbToLab([r, g, b]: number[]): number[] {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  let x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
  let y = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
  let z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x);
  y = f(y);
  z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function labDist(a: number[], b: number[]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function rgbDist(a: number[], b: number[]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function hexToRgbLocal(hex: string): number[] {
  const h = String(hex).replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function kmeans(pointsLab: number[][], rgbPoints: number[][], k = 5) {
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

  const centers: number[][] = [];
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

  const assignments = new Array(pointsLab.length).fill(0);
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

function analyzeImageColors(img: HTMLImageElement, lookup: any, size = 72) {
  const nw = img.naturalWidth || img.width || 1;
  const nh = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, size / Math.max(nw, nh));
  const width = Math.max(1, Math.round(nw * scale));
  const height = Math.max(1, Math.round(nh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('canvas unavailable');
  ctx.fillStyle = '#F7F4EE';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);

  const pixels: number[][] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      pixels.push([data[i], data[i + 1], data[i + 2], x, y]);
    }
  }

  const border = pixels.filter((p) => p[3] < 3 || p[4] < 3 || p[3] >= width - 3 || p[4] >= height - 3);
  const cornerRgb = [median(border.map((p) => p[0])), median(border.map((p) => p[1])), median(border.map((p) => p[2]))];
  const cornerMax = Math.max(...cornerRgb);
  const cornerMin = Math.min(...cornerRgb);
  const cornerLum = (0.299 * cornerRgb[0] + 0.587 * cornerRgb[1] + 0.114 * cornerRgb[2]) / 255;
  const cornerChroma = cornerMax - cornerMin;
  const bgIsLight = cornerLum > 0.84 && cornerChroma < 26;

  const isBackground = (p: number[]) => {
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

  const paletteEntries = Object.entries<any>(lookup.byName).filter(([name]) => name !== '花色');
  const raw = clusters
    .filter((c) => c.count / totalKept >= 0.025)
    .map((c) => {
      let best: any = null;
      let bestD = Infinity;
      for (const [name, info] of paletteEntries) {
        const d = labDist(c.lab, rgbToLab(hexToRgbLocal(info.hex)));
        if (d < bestD) {
          bestD = d;
          best = { name, hex: info.hex, element: info.element };
        }
      }
      return { ...c, share: c.count / totalKept, color: best, distance: bestD };
    });

  if (!raw.length) {
    const fallback = clusters[0] || { rgb: [239, 231, 215], count: 1 };
    raw.push({
      ...fallback,
      lab: rgbToLab(fallback.rgb || [239, 231, 215]),
      share: 1,
      color: { name: '米白', hex: '#EFE7D7', element: 'metal' },
      distance: 0,
    });
  }

  const merged = new Map<string, any>();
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

// ---------- 识别 ----------

const categories: any = demoElementService.getConfigResponse().sub_categories;

function matchCategoryFromText(text: string): string | null {
  const lower = text.toLowerCase();
  const order: string[] = demoElementService.getConfigResponse().sub_category_order;
  const candidates: { key: string; sub: string; direct: boolean }[] = [];
  for (const sub of order) candidates.push({ key: sub, sub, direct: true });
  for (const [alias, sub] of CATEGORY_ALIASES) candidates.push({ key: alias, sub, direct: false });
  candidates.sort((a, b) => b.key.length - a.key.length || Number(b.direct) - Number(a.direct));
  for (const c of candidates) {
    if (lower.includes(c.key.toLowerCase())) return c.sub;
  }
  return null;
}

function matchColorsFromText(text: string, lookup: any): string[] {
  const matches: { name: string; idx: number }[] = [];
  const names = Object.keys(lookup.byName).sort((a, b) => b.length - a.length);
  const usedRanges: [number, number][] = [];
  for (const name of names) {
    let from = 0;
    while (from <= text.length) {
      const idx = text.indexOf(name, from);
      if (idx < 0) break;
      const end = idx + name.length;
      const overlaps = usedRanges.some(([s, e]) => idx < e && end > s);
      if (!overlaps) {
        usedRanges.push([idx, end]);
        matches.push({ name, idx });
        break;
      }
      from = idx + 1;
    }
  }
  matches.sort((a, b) => a.idx - b.idx || b.name.length - a.name.length);
  return matches.map((m) => m.name);
}

function matchHint(text: string, hints: [string, string][]): string | null {
  for (const [keyword, value] of hints) {
    if (text.includes(keyword)) return value;
  }
  return null;
}

async function heuristicRecognize({ img, filename }: { img: HTMLImageElement | null; filename: string }) {
  const lookup = demoElementService.getColorLookup();
  const stem = stripExt(decodeName(filename));
  const sub = matchCategoryFromText(stem);
  const colorNames = matchColorsFromText(stem, lookup);
  const filenameMainColor = colorNames[0] || null;
  const filenameSecondary = colorNames.slice(1, 3);
  const materialHint = matchHint(stem, MATERIAL_HINTS);
  const thicknessHint = matchHint(stem, THICKNESS_HINTS);

  let imageColors: any = null;
  let imageAnalysisFailed = false;
  if (img) {
    try {
      imageColors = analyzeImageColors(img, lookup);
    } catch {
      imageAnalysisFailed = true;
    }
  } else {
    imageAnalysisFailed = true;
  }

  const subCategory = sub || 'T恤';
  const info = categories[subCategory];
  const mainColor = filenameMainColor || imageColors?.main_color || '米白';
  const colorInfo = lookup.byName[mainColor] || { element: 'metal' };
  let element = colorInfo.element;
  const learned = demoElementService.getLearnedElementForColor(mainColor);
  let usedLearned = false;
  if (learned && learned !== element) {
    element = learned;
    usedLearned = true;
  }

  const secondary = uniqueStrings([...filenameSecondary, ...(imageColors?.secondary_colors || [])])
    .filter((c) => c !== mainColor && lookup.byName[c])
    .slice(0, 2);

  let thickness = thicknessHint || info.thickness;
  let tmin = info.temp[0];
  let tmax = info.temp[1];
  if (thicknessHint && thickness === '厚' && !info.thickness.includes('厚')) {
    tmin -= 2;
  } else if (thicknessHint && thickness === '薄' && info.thickness !== '薄') {
    tmin += 2;
    tmax += 2;
  }
  if (tmin > tmax) [tmin, tmax] = [tmax, tmin];

  const notes: string[] = [];
  if (!sub) notes.push('未能从图片中确定具体品类，已先按「T恤 / 上衣」填写，请核对并修改。');
  if (imageAnalysisFailed) notes.push('图片主色分析未成功，已使用默认颜色，请手动选择主色。');
  else if (!filenameMainColor && imageColors && imageColors.main_share < 0.32) {
    notes.push('图片颜色较杂，主色判断把握一般，请核对主色与辅色。');
  }
  if (usedLearned) notes.push(`已参考你之前对「${mainColor}」的五行修正。`);

  const confidence = {
    category: sub ? 0.82 : 0.25,
    color: filenameMainColor ? 0.95 : imageColors ? Math.min(0.92, 0.5 + imageColors.main_share * 0.55) : 0.3,
  };

  return {
    name: `${mainColor}${subCategory}`,
    category: info.group,
    sub_category: subCategory,
    body_part: info.body_part,
    main_color: mainColor,
    secondary_colors: secondary,
    element,
    material: materialHint || info.material,
    thickness,
    temperature_min: clampInt(tmin, -30, 45),
    temperature_max: clampInt(tmax, -30, 45),
    season: [...info.seasons],
    tags: [...info.tags],
    source: learned && !filenameMainColor ? 'image+learned' : colorNames.length || sub ? 'image+filename' : 'image',
    confidence,
    notes,
  };
}

async function runRecognition({ img, filename, mode }: { img: HTMLImageElement | null; filename: string; mode: 'auto' | 'manual' }) {
  if (mode === 'manual') {
    const info = categories['T恤'];
    return {
      name: '白色T恤',
      category: info.group,
      sub_category: 'T恤',
      body_part: info.body_part,
      main_color: '白色',
      secondary_colors: [],
      element: 'metal',
      material: info.material,
      thickness: info.thickness,
      temperature_min: info.temp[0],
      temperature_max: info.temp[1],
      season: [...info.seasons],
      tags: [...info.tags],
      source: 'manual',
      confidence: { category: 0, color: 0 },
      notes: ['已跳过自动识别，请手动填写全部信息。'],
    };
  }
  return heuristicRecognize({ img, filename });
}

function toApiResult(raw: any, opts: { draftId: string; imageUrl: string; filename: string; createdAt: string }) {
  const lookup = demoElementService.getColorLookup();
  const colorInfo = demoElementService.getColorInfo(raw.element);
  const cfg = demoElementService.getConfigResponse();
  const group = cfg.category_groups[raw.category] || cfg.category_groups.top;
  const bodyPart = cfg.body_parts[raw.body_part] || cfg.body_parts.top;
  return {
    draft_id: opts.draftId,
    image_url: opts.imageUrl,
    filename: decodeName(opts.filename),
    name: raw.name,
    category: raw.sub_category,
    sub_category: raw.sub_category,
    category_group: raw.category,
    category_group_name: group.name,
    body_part: bodyPart.name,
    body_part_code: raw.body_part,
    main_color: raw.main_color,
    main_color_hex: lookup.byName[raw.main_color]?.hex || '#CCCCCC',
    secondary_colors: raw.secondary_colors || [],
    element: colorInfo?.element_name || raw.element,
    element_code: raw.element,
    material: raw.material,
    thickness: raw.thickness,
    temperature_min: raw.temperature_min,
    temperature_max: raw.temperature_max,
    season: raw.season || [],
    tags: raw.tags || [],
    source: raw.source,
    source_label: SOURCE_LABELS[raw.source] || raw.source,
    confidence: raw.confidence || { category: 0, color: 0 },
    needs_review: true,
    notes: raw.notes || [],
    created_at: opts.createdAt || formatDateTime(),
  };
}

function genDraftId(): string {
  return `draft_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

async function createDraft(file: File, mode: 'auto' | 'manual' = 'auto') {
  const filename = decodeName(file.name || 'clothing.jpg');
  let img: HTMLImageElement | null = null;
  let dataUrl = '';
  try {
    img = await loadImageFromBlob(file);
    dataUrl = imageToDataUrl(img, 560, 0.72);
  } catch (err) {
    if (err && typeof err === 'object' && 'status' in err) throw err;
    fail(400, '无法解析这张图片，请上传 JPG、PNG 或 WebP 格式');
  }
  const raw = await runRecognition({ img, filename, mode });
  const s = getState();
  const draftId = genDraftId();
  const now = formatDateTime();
  const result = toApiResult(raw, { draftId, imageUrl: dataUrl, filename, createdAt: now });
  s.drafts[draftId] = {
    id: draftId,
    image_url: dataUrl,
    filename,
    result,
    source: raw.source,
    status: 'pending',
    created_at: now,
    updated_at: now,
  };
  try {
    persist();
  } catch (err) {
    delete s.drafts[draftId];
    throw err;
  }
  return result;
}

function getDraft(draftId: string) {
  const row = getState().drafts[draftId];
  if (!row || row.status === 'cancelled') fail(404, '识别草稿不存在或已取消');
  return {
    ...row!.result,
    draft_id: row!.id,
    image_url: row!.image_url,
    filename: row!.filename,
    status: row!.status,
    created_at: row!.created_at,
  };
}

async function reRecognizeDraft(draftId: string) {
  const s = getState();
  const row = s.drafts[draftId];
  if (!row || row.status === 'cancelled') fail(404, '识别草稿不存在或已取消');
  const img = await loadImageFromDataUrl(row!.image_url);
  const raw = await runRecognition({ img, filename: row!.filename, mode: 'auto' });
  const now = formatDateTime();
  const result = toApiResult(raw, {
    draftId,
    imageUrl: row!.image_url,
    filename: row!.filename,
    createdAt: row!.created_at,
  });
  row!.result = result;
  row!.source = raw.source;
  row!.updated_at = now;
  persist();
  return { ...result, draft_id: draftId, image_url: row!.image_url, filename: row!.filename, status: row!.status, created_at: row!.created_at };
}

function cancelDraft(draftId: string) {
  const s = getState();
  const row = s.drafts[draftId];
  if (!row) return { ok: true };
  row.status = 'cancelled';
  row.updated_at = formatDateTime();
  persist();
  return { ok: true };
}

function recordCorrections(draft: DemoDraftRow | null, finalData: any): number {
  if (!draft || draft.status === 'saved') return 0;
  const pairs: [string, unknown, unknown][] = [
    ['category', finalData.category, draft.result.category_group],
    ['sub_category', finalData.sub_category, draft.result.sub_category],
    ['body_part', finalData.body_part, draft.result.body_part_code],
    ['main_color', finalData.main_color, draft.result.main_color],
    ['secondary_colors', finalData.secondary_colors, draft.result.secondary_colors || []],
    ['element', finalData.element, draft.result.element_code],
    ['material', finalData.material, draft.result.material],
    ['thickness', finalData.thickness, draft.result.thickness],
    ['temperature_min', finalData.temperature_min, draft.result.temperature_min],
    ['temperature_max', finalData.temperature_max, draft.result.temperature_max],
    ['season', finalData.season, draft.result.season || []],
  ];
  const s = getState();
  const now = formatDateTime();
  let changed = 0;
  const serialize = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
  for (const [field, actual, suggested] of pairs) {
    if (serialize(actual) !== serialize(suggested)) {
      s.corrections.push({
        id: nextSeq('correction'),
        draft_id: draft.id,
        field_name: field,
        suggested_value: suggested,
        corrected_value: actual,
        filename: draft.filename || '',
        created_at: now,
      });
      changed += 1;
    }
  }
  const defaultElement = demoElementService.getColorLookup().byName[finalData.main_color]?.element;
  if (defaultElement && finalData.element && finalData.element !== defaultElement) {
    demoElementService.setLearnedColorElement(finalData.main_color, finalData.element);
  }
  draft.status = 'saved';
  draft.updated_at = now;
  persist();
  return changed;
}

export const demoRecognition = {
  createDraft,
  getDraft,
  reRecognizeDraft,
  cancelDraft,
  recordCorrections,
};

export { getState, persist };
