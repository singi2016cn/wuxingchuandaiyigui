import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { formatDateTime } from './time.js';
import { analyzeImageColors } from './imageAnalysis.js';
import { recognizeWithVision, visionConfig } from './vision.js';
import { DEFAULT_USER_ID } from './config.js';

const CATEGORY_ALIASES = [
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

const MATERIAL_HINTS = [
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

const THICKNESS_HINTS = [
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

const SOURCE_LABELS = {
  vision_ai: 'AI 视觉识别',
  'image+filename': '图像分析 + 文件名线索',
  image: '图像主色分析',
  manual: '手动填写',
  'image+learned': '图像分析 + 已学习规则',
};

export function decodeFilename(name) {
  if (!name) return '';
  const raw = String(name);
  if (/[\u3400-\u9fff]/.test(raw)) return raw.normalize('NFC');
  try {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8');
    if (!decoded.includes('\uFFFD') && /[\u3400-\u9fff]/.test(decoded)) return decoded.normalize('NFC');
  } catch {
    /* ignore */
  }
  return raw.normalize('NFC');
}

function stripExt(filename) {
  return String(filename || '').replace(/\.[a-zA-Z0-9]{1,6}$/, '');
}

function clampInt(n, min, max) {
  return Math.max(min, Math.min(max, Math.round(Number(n) || 0)));
}

function uniqueStrings(arr) {
  return [...new Set(arr.filter(Boolean))];
}

export function createRecognitionService({ db, staticConfig, elementService, uploadsDir, userId = DEFAULT_USER_ID }) {
  const { categories } = staticConfig;

  function ensureUploadsDir() {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  function matchCategoryFromText(text) {
    const lower = text.toLowerCase();
    const candidates = [];
    for (const sub of categories.sub_category_order) candidates.push({ key: sub, sub, direct: true });
    for (const [alias, sub] of CATEGORY_ALIASES) candidates.push({ key: alias, sub, direct: false });
    candidates.sort((a, b) => b.key.length - a.key.length || Number(b.direct) - Number(a.direct));
    for (const c of candidates) {
      if (lower.includes(c.key.toLowerCase())) return c.sub;
    }
    return null;
  }

  function matchColorsFromText(text, lookup) {
    const matches = [];
    const names = Object.keys(lookup.byName).sort((a, b) => b.length - a.length);
    const usedRanges = [];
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

  function matchHint(text, hints) {
    for (const [keyword, value] of hints) {
      if (text.includes(keyword)) return value;
    }
    return null;
  }

  async function heuristicRecognize({ buffer, filename, lookup, imageAnalysisFailed = false }) {
    const stem = stripExt(decodeFilename(filename));
    const sub = matchCategoryFromText(stem);
    const colorNames = matchColorsFromText(stem, lookup);
    const filenameMainColor = colorNames[0] || null;
    const filenameSecondary = colorNames.slice(1, 3);
    const materialHint = matchHint(stem, MATERIAL_HINTS);
    const thicknessHint = matchHint(stem, THICKNESS_HINTS);

    let imageColors = null;
    if (!imageAnalysisFailed) {
      try {
        imageColors = await analyzeImageColors(buffer, lookup);
      } catch (err) {
        console.warn('[recognize] 图片主色分析失败：', err?.message || err);
        imageAnalysisFailed = true;
      }
    }

    const subCategory = sub || 'T恤';
    const info = categories.sub_categories[subCategory];
    const mainColor = filenameMainColor || imageColors?.main_color || '米白';
    const colorInfo = lookup.byName[mainColor] || { element: 'metal' };
    let element = colorInfo.element;
    const learned = elementService.getLearnedElementForColor(mainColor);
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

    const notes = [];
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
      _imageColors: imageColors,
    };
  }

  async function runRecognition({ buffer, filename, mode = 'auto' }) {
    if (mode === 'manual') {
      const info = categories.sub_categories['T恤'];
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

    const lookup = elementService.getColorLookup();
    const base = await heuristicRecognize({ buffer, filename, lookup });

    if (visionConfig()) {
      const ai = await recognizeWithVision({ buffer, mime: 'image/jpeg', filename, lookup, staticConfig, elementService });
      if (ai) {
        const merged = { ...base };
        let matchedFromAi = false;
        if (ai.sub_category) {
          merged.sub_category = ai.sub_category;
          merged.category = ai.group || categories.sub_categories[ai.sub_category].group;
          merged.body_part = ai.body_part || categories.sub_categories[ai.sub_category].body_part;
          merged.name = ai.name || `${ai.main_color || base.main_color}${ai.sub_category}`;
          matchedFromAi = true;
        }
        if (ai.main_color) {
          merged.main_color = ai.main_color;
          merged.name = ai.name || `${merged.main_color}${merged.sub_category}`;
          const learned = elementService.getLearnedElementForColor(merged.main_color);
          merged.element = learned || lookup.byName[merged.main_color].element;
          merged.confidence.color = 0.88;
          matchedFromAi = true;
        }
        if (ai.secondary_colors) merged.secondary_colors = uniqueStrings(ai.secondary_colors).filter((c) => c !== merged.main_color).slice(0, 2);
        if (ai.material) merged.material = ai.material;
        if (ai.thickness) merged.thickness = ai.thickness;
        if (ai.temperature_min !== undefined) merged.temperature_min = ai.temperature_min;
        if (ai.temperature_max !== undefined) merged.temperature_max = ai.temperature_max;
        if (merged.temperature_min > merged.temperature_max) [merged.temperature_min, merged.temperature_max] = [merged.temperature_max, merged.temperature_min];
        if (ai.season?.length) merged.season = ai.season;
        if (ai.tags?.length) merged.tags = ai.tags;
        if (ai.name) merged.name = ai.name;
        if (matchedFromAi) {
          merged.source = 'vision_ai';
          merged.confidence.category = ai.sub_category ? 0.9 : base.confidence.category;
          const notes = [];
          if (!ai.sub_category && !ai.main_color) notes.push('AI 未能确定品类与颜色，已沿用本地分析结果，请核对。');
          if (!ai.name && !ai.main_color && !ai.secondary_colors) notes.push('AI 结果仅作建议，请核对后保存。');
          merged.notes = notes;
        }
        return merged;
      }
    }
    return base;
  }

  function toApiResult(raw, { draftId, imageUrl, filename, createdAt }) {
    const colorInfo = elementService.getColorInfo(raw.element);
    const lookup = elementService.getColorLookup();
    const group = categories.groups[raw.category] || categories.groups.top;
    const bodyPart = categories.body_parts[raw.body_part] || categories.body_parts.top;
    return {
      draft_id: draftId,
      image_url: imageUrl,
      filename: decodeFilename(filename),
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
      created_at: createdAt || formatDateTime(),
    };
  }

  async function compressImage(buffer, prefix = 'rec') {
    const id = `${prefix}_${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`;
    let compressed;
    try {
      compressed = await sharp(buffer)
        .rotate()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#F7F4EE' })
        .jpeg({ quality: 84, mozjpeg: true })
        .toBuffer();
    } catch (err) {
      throw Object.assign(new Error('无法解析这张图片，请上传 JPG、PNG 或 WebP 格式'), { status: 400 });
    }
    ensureUploadsDir();
    const filename = `${id}.jpg`;
    fs.writeFileSync(path.join(uploadsDir, filename), compressed);
    return { id, filename, url: `/uploads/${filename}`, buffer: compressed };
  }

  async function createDraft({ buffer, filename, mode = 'auto' }) {
    const decodedName = decodeFilename(filename);
    const stored = await compressImage(buffer, 'rec');
    const draftId = `draft_${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
    const raw = await runRecognition({ buffer: stored.buffer, filename: decodedName, mode });
    const now = formatDateTime();
    const result = toApiResult(raw, { draftId, imageUrl: stored.url, filename: decodedName, createdAt: now });
    db.prepare(
      `INSERT INTO recognition_drafts (id, user_id, image_url, original_filename, result_json, source, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    ).run(draftId, userId, stored.url, decodedName, JSON.stringify(result), raw.source, now, now);
    return result;
  }

  function getDraft(draftId) {
    const row = db.prepare('SELECT * FROM recognition_drafts WHERE id = ? AND user_id = ?').get(draftId, userId);
    if (!row || row.status === 'cancelled') throw Object.assign(new Error('识别草稿不存在或已取消'), { status: 404 });
    const result = JSON.parse(row.result_json);
    return { ...result, draft_id: row.id, image_url: row.image_url, filename: row.original_filename, status: row.status, created_at: row.created_at };
  }

  async function reRecognizeDraft(draftId) {
    const row = db.prepare('SELECT * FROM recognition_drafts WHERE id = ? AND user_id = ?').get(draftId, userId);
    if (!row || row.status === 'cancelled') throw Object.assign(new Error('识别草稿不存在或已取消'), { status: 404 });
    const filePath = path.join(uploadsDir, path.basename(row.image_url));
    if (!fs.existsSync(filePath)) throw Object.assign(new Error('原始图片已失效，请返回重新上传'), { status: 404 });
    const buffer = fs.readFileSync(filePath);
    const raw = await runRecognition({ buffer, filename: row.original_filename, mode: 'auto' });
    const now = formatDateTime();
    const result = toApiResult(raw, { draftId, imageUrl: row.image_url, filename: row.original_filename, createdAt: row.created_at });
    db.prepare('UPDATE recognition_drafts SET result_json = ?, source = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(result), raw.source, now, draftId);
    return { ...result, draft_id: draftId, image_url: row.image_url, filename: row.original_filename, status: row.status, created_at: row.created_at };
  }

  function cancelDraft(draftId) {
    const row = db.prepare('SELECT * FROM recognition_drafts WHERE id = ? AND user_id = ?').get(draftId, userId);
    if (!row) return { ok: true };
    db.prepare("UPDATE recognition_drafts SET status = 'cancelled', updated_at = ? WHERE id = ?").run(formatDateTime(), draftId);
    return { ok: true };
  }

  function recordCorrections(draft, finalData) {
    if (!draft || draft.status === 'saved') return 0;
    const pairs = [
      ['category', finalData.category, draft.category_group],
      ['sub_category', finalData.sub_category, draft.sub_category],
      ['body_part', finalData.body_part, draft.body_part_code],
      ['main_color', finalData.main_color, draft.main_color],
      ['secondary_colors', finalData.secondary_colors, draft.secondary_colors || []],
      ['element', finalData.element, draft.element_code],
      ['material', finalData.material, draft.material],
      ['thickness', finalData.thickness, draft.thickness],
      ['temperature_min', finalData.temperature_min, draft.temperature_min],
      ['temperature_max', finalData.temperature_max, draft.temperature_max],
      ['season', finalData.season, draft.season || []],
    ];
    const now = formatDateTime();
    const insert = db.prepare(
      `INSERT INTO recognition_corrections (draft_id, user_id, field_name, suggested_value, corrected_value, filename, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    let changed = 0;
    const serialize = (v) => (typeof v === 'string' ? v : JSON.stringify(v));
    for (const [field, actual, suggested] of pairs) {
      const a = serialize(actual);
      const s = serialize(suggested);
      if (a !== s) {
        insert.run(draft.draft_id, userId, field, s, a, draft.filename || '', now);
        changed += 1;
      }
    }
    // 用户最终确定的五行与「主色 → 五行」默认映射不一致时，学习为个人规则
    const defaultElement = elementService.getColorLookup().byName[finalData.main_color]?.element;
    if (defaultElement && finalData.element && finalData.element !== defaultElement) {
      elementService.setLearnedColorElement(finalData.main_color, finalData.element);
    }
    db.prepare("UPDATE recognition_drafts SET status = 'saved', updated_at = ? WHERE id = ?").run(now, draft.draft_id);
    return changed;
  }

  return {
    createDraft,
    getDraft,
    reRecognizeDraft,
    cancelDraft,
    recordCorrections,
    compressImage,
    ensureUploadsDir,
  };
}
