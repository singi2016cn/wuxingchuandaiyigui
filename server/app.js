import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadStaticConfig, DEFAULT_USER_ID } from './lib/config.js';
import { createDatabase, seedDemoWardrobe, setMeta } from './lib/db.js';
import {
  createElementService,
  normalizeElementInput,
  normalizeSeasonInput,
  normalizeStatusInput,
} from './lib/elementService.js';
import { createRecognitionService } from './lib/recognition.js';
import { createWeatherService, COMMON_CITIES, normalizeCity, WEATHER_SOURCE_LABELS, } from './lib/weather.js';
import { createOutfitService } from './lib/outfit.js';
import { garmentSvg, buildPreviewUrl } from './lib/garmentSvg.js';
import { visionConfig } from './lib/vision.js';
import { formatDateTime, isValidDate, todayStr, addDays } from './lib/time.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const USER_ID = DEFAULT_USER_ID;

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function parseJsonArray(text, fallback = []) {
  if (Array.isArray(text)) return text;
  try {
    const v = JSON.parse(text);
    return Array.isArray(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

function decodeValue(v) {
  if (typeof v !== 'string') return v;
  const trimmed = v.trim();
  if ((trimmed.startsWith('[') && trimmed.endsWith(']')) || (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return v;
    }
  }
  return v;
}

export function createApp(options = {}) {
  const staticConfig = loadStaticConfig();
  const dataDir = options.dataDir || process.env.DATA_DIR || path.join(ROOT, 'data');
  const uploadsDir = options.uploadsDir || path.join(dataDir, 'uploads');
  const staticDir = options.staticDir !== undefined ? options.staticDir : path.join(ROOT, 'dist');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });

  const db = createDatabase(dataDir, staticConfig);
  const elementService = createElementService(db, staticConfig);
  const recognition = createRecognitionService({ db, staticConfig, elementService, uploadsDir });
  const weatherService = createWeatherService(db);
  const outfitService = createOutfitService({ db, elementService });

  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  });

  // ---------- 通用：衣服数据格式化 / 校验 ----------
  function formatClothing(row) {
    const lookup = elementService.getColorLookup();
    const colorInfo = elementService.getColorInfo(row.element);
    const group = staticConfig.categories.groups[row.category];
    const part = staticConfig.categories.body_parts[row.body_part];
    return {
      id: row.id,
      user_id: row.user_id,
      image_url: row.image_url,
      name: row.name,
      category: row.category,
      category_name: group?.name || row.category,
      sub_category: row.sub_category,
      body_part: row.body_part,
      body_part_name: part?.name || row.body_part,
      main_color: row.main_color,
      main_color_hex: lookup.byName[row.main_color]?.hex || '#CCCCCC',
      secondary_colors: parseJsonArray(row.secondary_colors),
      element: row.element,
      element_name: colorInfo?.element_name || row.element,
      material: row.material,
      thickness: row.thickness,
      temperature_min: row.temperature_min,
      temperature_max: row.temperature_max,
      season: parseJsonArray(row.season),
      tags: parseJsonArray(row.tags),
      status: row.status,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  function buildClothingData(body, { existing = null, draft = null } = {}) {
    const { categories } = staticConfig;
    const lookup = elementService.getColorLookup();
    const pick = (key, fallback) => (body[key] !== undefined ? body[key] : existing ? existing[key] : fallback);

    let subRaw = pick('sub_category', '');
    if (!subRaw) {
      const cat = pick('category', '');
      if (categories.sub_categories[cat]) subRaw = cat;
    }
    subRaw = String(subRaw || '').trim();
    if (!subRaw || !categories.sub_categories[subRaw]) throw httpError(400, '请选择有效的具体品类');
    const subInfo = categories.sub_categories[subRaw];
    const subChanged = Boolean(existing && existing.sub_category !== subRaw);

    let bodyPartRaw = body.body_part !== undefined ? body.body_part : existing && !subChanged ? existing.body_part : subInfo.body_part;
    const normalizedPart = elementService.normalizeBodyPart(bodyPartRaw);
    if (body.body_part !== undefined && !normalizedPart) throw httpError(400, '无效的穿搭部位');
    const bodyPart = normalizedPart || (existing && !subChanged ? existing.body_part : subInfo.body_part);

    const mainColor = String(pick('main_color', '') || '').trim();
    if (!lookup.byName[mainColor]) throw httpError(400, '请选择有效的主色');

    const secondaryRaw = body.secondary_colors !== undefined ? body.secondary_colors : existing ? parseJsonArray(existing.secondary_colors) : [];
    if (!Array.isArray(secondaryRaw)) throw httpError(400, '辅色格式应为数组');
    const secondaryColors = [...new Set(secondaryRaw.map((c) => String(c).trim()))]
      .filter((c) => lookup.byName[c] && c !== mainColor)
      .slice(0, 4);

    let element;
    const elementProvided = body.element !== undefined && body.element !== null && body.element !== '';
    const elementRaw = elementProvided ? body.element : existing && existing.main_color === mainColor ? existing.element : null;
    if (elementRaw) {
      element = normalizeElementInput(elementRaw);
      if (!element) throw httpError(400, '五行取值应为 metal、wood、water、fire、earth');
    } else {
      element = lookup.byName[mainColor].element;
    }

    const material = String(pick('material', subInfo.material) || '').trim().slice(0, 16) || subInfo.material;

    const thicknessRaw = pick('thickness', subInfo.thickness);
    const thickness = elementService.normalizeThickness(thicknessRaw);
    if (!thickness) throw httpError(400, '厚薄应为 薄、中等、厚');

    const tminRaw = body.temperature_min ?? body.suitable_temperature_min ?? (existing ? existing.temperature_min : subInfo.temp[0]);
    const tmaxRaw = body.temperature_max ?? body.suitable_temperature_max ?? (existing ? existing.temperature_max : subInfo.temp[1]);
    const tmin = Number(tminRaw);
    const tmax = Number(tmaxRaw);
    if (!Number.isFinite(tmin) || !Number.isFinite(tmax)) throw httpError(400, '请填写适合温度范围');
    if (tmin < -30 || tmin > 45 || tmax < -30 || tmax > 45) throw httpError(400, '适合温度应在 -30℃ 到 45℃ 之间');
    if (Math.round(tmin) > Math.round(tmax)) throw httpError(400, '最低适合温度不能高于最高适合温度');

    const seasonRaw = body.season !== undefined ? body.season : existing ? parseJsonArray(existing.season) : subInfo.seasons;
    if (!Array.isArray(seasonRaw)) throw httpError(400, '季节格式应为数组');
    const season = normalizeSeasonInput(seasonRaw);

    const tagsRaw = body.tags !== undefined ? body.tags : existing ? parseJsonArray(existing.tags) : [];
    if (!Array.isArray(tagsRaw)) throw httpError(400, '标签格式应为数组');
    const tags = [...new Set(tagsRaw.map((t) => String(t).trim()).filter(Boolean))].slice(0, 8);

    const statusRaw = pick('status', '可用');
    if (!['可用', '已穿', '停用'].includes(statusRaw)) throw httpError(400, '状态应为 可用、已穿 或 停用');
    const status = normalizeStatusInput(statusRaw, '可用');

    let name = String(pick('name', '') || '').trim().slice(0, 40);
    if (!name) name = `${mainColor}${subRaw}`;

    let imageUrl = body.image_url !== undefined ? body.image_url : existing ? existing.image_url : draft?.image_url || '';
    if (!imageUrl || typeof imageUrl !== 'string') {
      const hex = lookup.byName[mainColor]?.hex || '#EFE7D7';
      let accentHex = '#C9B79A';
      if (secondaryColors[0]) accentHex = lookup.byName[secondaryColors[0]]?.hex || accentHex;
      if (accentHex === hex) accentHex = '#C9B79A';
      imageUrl = buildPreviewUrl({ preview: subInfo.preview || 'tshirt', color: hex, accent: accentHex });
    }

    return {
      image_url: imageUrl,
      name,
      category: subInfo.group,
      sub_category: subRaw,
      body_part: bodyPart,
      main_color: mainColor,
      secondary_colors: secondaryColors,
      element,
      material,
      thickness,
      temperature_min: Math.round(tmin),
      temperature_max: Math.round(tmax),
      season,
      tags,
      status,
    };
  }

  function getRawClothing(id) {
    return db.prepare('SELECT * FROM clothing WHERE id = ? AND user_id = ?').get(id, USER_ID);
  }

  function nextClothingId() {
    const rows = db.prepare("SELECT id FROM clothing WHERE id LIKE 'clothing_%'").all();
    let max = 0;
    for (const row of rows) {
      const m = /^clothing_(\d+)$/.exec(row.id);
      if (m) max = Math.max(max, Number(m[1]));
    }
    let next = max + 1;
    while (db.prepare('SELECT 1 AS x FROM clothing WHERE id = ?').get(`clothing_${String(next).padStart(3, '0')}`)) next += 1;
    return `clothing_${String(next).padStart(3, '0')}`;
  }

  function getProfileStats() {
    return {
      clothing_count: db.prepare('SELECT COUNT(*) AS n FROM clothing WHERE user_id = ?').get(USER_ID).n,
      correction_count: db.prepare('SELECT COUNT(*) AS n FROM recognition_corrections WHERE user_id = ?').get(USER_ID).n,
      outfit_record_count: db.prepare('SELECT COUNT(*) AS n FROM outfit_records WHERE user_id = ?').get(USER_ID).n,
      learned_rule_count: db.prepare('SELECT COUNT(*) AS n FROM learned_rules').get().n,
    };
  }

  function getUser() {
    return db.prepare('SELECT id, nickname, city, created_at, updated_at FROM users WHERE id = ?').get(USER_ID);
  }

  // ---------- 配置 / 规则 ----------
  app.get('/api/health', (req, res) => res.json({ ok: true, time: formatDateTime() }));

  app.get('/api/config', (req, res) => {
    const cfg = elementService.getConfigResponse();
    const officialDates = staticConfig.officialDates.map((d) => d.date).sort();
    cfg.server = {
      today: todayStr(),
      vision_enabled: Boolean(visionConfig()),
      common_cities: COMMON_CITIES,
      official_range: { start: officialDates[0], end: officialDates[officialDates.length - 1] },
      weights: { color: 0.7, temperature: 0.3 },
    };
    res.json(cfg);
  });

  app.get('/api/rules', (req, res) => {
    res.json({ rules: elementService.listRules(), table: elementService.getRuleTable() });
  });

  app.put('/api/rules/:id', (req, res) => {
    const updated = elementService.updateRule(req.params.id, req.body || {});
    if (!updated) throw httpError(404, '规则不存在');
    res.json(updated);
  });

  // ---------- 个人资料 ----------
  app.get('/api/profile', (req, res) => {
    res.json({ ...getUser(), stats: getProfileStats() });
  });

  app.put('/api/profile', (req, res) => {
    const user = getUser();
    const nickname = req.body.nickname !== undefined ? String(req.body.nickname).trim().slice(0, 12) : user.nickname;
    const city = req.body.city !== undefined ? normalizeCity(req.body.city).slice(0, 20) : user.city;
    if (!nickname) throw httpError(400, '昵称不能为空');
    if (!city) throw httpError(400, '城市不能为空');
    db.prepare('UPDATE users SET nickname = ?, city = ?, updated_at = ? WHERE id = ?').run(nickname, city, formatDateTime(), USER_ID);
    res.json({ ...getUser(), stats: getProfileStats() });
  });

  app.get('/api/corrections', (req, res) => {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 6));
    const rows = db
      .prepare('SELECT id, draft_id, field_name, suggested_value, corrected_value, filename, created_at FROM recognition_corrections WHERE user_id = ? ORDER BY id DESC LIMIT ?')
      .all(USER_ID, limit);
    res.json({
      items: rows.map((r) => ({
        ...r,
        suggested_value: decodeValue(r.suggested_value),
        corrected_value: decodeValue(r.corrected_value),
      })),
    });
  });

  // ---------- 衣服 CRUD ----------
  app.get('/api/clothing/stats', (req, res) => {
    const rows = db.prepare('SELECT body_part, element, status FROM clothing WHERE user_id = ?').all(USER_ID);
    const byBodyPart = { inner: 0, top: 0, bottom: 0, outerwear: 0, dress: 0, shoes: 0, bag: 0, accessory: 0 };
    const byElement = { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 };
    const byStatus = { 可用: 0, 已穿: 0, 停用: 0 };
    for (const row of rows) {
      if (row.body_part in byBodyPart) byBodyPart[row.body_part] += 1;
      if (row.element in byElement) byElement[row.element] += 1;
      if (row.status in byStatus) byStatus[row.status] += 1;
    }
    res.json({
      total: rows.length,
      by_body_part: { ...byBodyPart, shoes_bag: byBodyPart.shoes + byBodyPart.bag },
      by_element: byElement,
      by_status: byStatus,
    });
  });

  app.get('/api/clothing', (req, res) => {
    const q = req.query;
    const where = ['user_id = ?'];
    const params = [USER_ID];
    if (q.element) {
      const list = String(q.element).split(',').map((e) => normalizeElementInput(e)).filter(Boolean);
      if (list.length) {
        where.push(`element IN (${list.map(() => '?').join(',')})`);
        params.push(...list);
      }
    }
    if (q.body_part) {
      const bp = elementService.normalizeBodyPart(String(q.body_part));
      if (bp) {
        where.push('body_part = ?');
        params.push(bp);
      }
    }
    if (q.category) {
      const group = elementService.normalizeGroup(String(q.category));
      if (group) {
        where.push('category = ?');
        params.push(group);
      }
    }
    if (q.sub_category) {
      where.push('sub_category = ?');
      params.push(String(q.sub_category));
    }
    if (q.color) {
      where.push('(main_color = ? OR secondary_colors LIKE ?)');
      params.push(String(q.color), `%"${String(q.color).replace(/"/g, '')}"%`);
    }
    if (q.season) {
      const seasons = normalizeSeasonInput(String(q.season).split(','));
      if (seasons.length) {
        where.push(`(${seasons.map(() => "season LIKE ?").join(' OR ')})`);
        params.push(...seasons.map((s) => `%"${s}"%`));
      }
    }
    if (q.temp !== undefined && q.temp !== '') {
      const t = Number(q.temp);
      if (Number.isFinite(t)) {
        where.push('temperature_min <= ? AND temperature_max >= ?');
        params.push(Math.round(t), Math.round(t));
      }
    }
    if (q.thickness) {
      const th = elementService.normalizeThickness(String(q.thickness));
      if (th) {
        where.push('thickness = ?');
        params.push(th);
      }
    }
    if (q.status) {
      where.push('status = ?');
      params.push(String(q.status));
    }
    if (q.q && String(q.q).trim()) {
      const like = `%${String(q.q).trim()}%`;
      where.push('(name LIKE ? OR sub_category LIKE ? OR main_color LIKE ? OR material LIKE ? OR tags LIKE ?)');
      params.push(like, like, like, like, like);
    }
    const sql = `SELECT * FROM clothing WHERE ${where.join(' AND ')} ORDER BY CASE status WHEN '可用' THEN 0 WHEN '已穿' THEN 1 ELSE 2 END, created_at DESC, id ASC`;
    const items = db.prepare(sql).all(...params).map(formatClothing);
    res.json({ items, total: items.length });
  });

  app.post('/api/clothing', (req, res) => {
    const body = req.body || {};
    const draftId = body.draft_id;
    let draft = null;
    if (draftId) {
      draft = recognition.getDraft(String(draftId));
      if (draft.status === 'saved') throw httpError(409, '该识别结果已保存，请勿重复提交');
    }
    const data = buildClothingData(body, { draft });
    const id = nextClothingId();
    const now = formatDateTime();
    db.prepare(
      `INSERT INTO clothing (id, user_id, image_url, name, category, sub_category, body_part, main_color, secondary_colors, element, material, thickness, temperature_min, temperature_max, season, tags, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      USER_ID,
      data.image_url,
      data.name,
      data.category,
      data.sub_category,
      data.body_part,
      data.main_color,
      JSON.stringify(data.secondary_colors),
      data.element,
      data.material,
      data.thickness,
      data.temperature_min,
      data.temperature_max,
      JSON.stringify(data.season),
      JSON.stringify(data.tags),
      data.status,
      now,
      now,
    );
    let correctionsRecorded = 0;
    if (draft) {
      try {
        correctionsRecorded = recognition.recordCorrections(draft, data);
      } catch (err) {
        console.warn('[corrections] 记录识别修正失败：', err?.message || err);
      }
    }
    res.status(201).json({ ...formatClothing(getRawClothing(id)), corrections_recorded: correctionsRecorded });
  });

  app.delete('/api/clothing', (req, res) => {
    const rows = db.prepare('SELECT id, image_url FROM clothing WHERE user_id = ?').all(USER_ID);
    db.prepare('DELETE FROM clothing WHERE user_id = ?').run(USER_ID);
    for (const row of rows) {
      if (row.image_url?.startsWith('/uploads/')) {
        try {
          fs.unlinkSync(path.join(uploadsDir, path.basename(row.image_url)));
        } catch {
          /* ignore */
        }
      }
    }
    res.json({ ok: true, deleted: rows.length });
  });

  // ---------- 图片识别 / 草稿 ----------
  app.post('/api/clothing/recognize', upload.single('image'), async (req, res) => {
    if (!req.file) throw httpError(400, '请上传衣服图片（表单字段名 image）');
    const mode = req.query.mode === 'manual' || req.body?.mode === 'manual' ? 'manual' : 'auto';
    const result = await recognition.createDraft({ buffer: req.file.buffer, filename: req.file.originalname, mode });
    res.json(result);
  });

  app.get('/api/clothing/drafts/:id', (req, res) => {
    res.json(recognition.getDraft(req.params.id));
  });

  app.post('/api/clothing/drafts/:id/re-recognize', async (req, res) => {
    res.json(await recognition.reRecognizeDraft(req.params.id));
  });

  app.delete('/api/clothing/drafts/:id', (req, res) => {
    res.json(recognition.cancelDraft(req.params.id));
  });

  // ---------- 单件衣服（必须在 /stats、/drafts 等具体路径之后） ----------
  app.get('/api/clothing/:id', (req, res) => {
    const row = getRawClothing(req.params.id);
    if (!row) throw httpError(404, '衣服不存在');
    res.json(formatClothing(row));
  });

  app.put('/api/clothing/:id', (req, res) => {
    const existing = getRawClothing(req.params.id);
    if (!existing) throw httpError(404, '衣服不存在');
    const data = buildClothingData(req.body || {}, { existing });
    db.prepare(
      `UPDATE clothing SET image_url = ?, name = ?, category = ?, sub_category = ?, body_part = ?, main_color = ?, secondary_colors = ?, element = ?, material = ?, thickness = ?, temperature_min = ?, temperature_max = ?, season = ?, tags = ?, status = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    ).run(
      data.image_url,
      data.name,
      data.category,
      data.sub_category,
      data.body_part,
      data.main_color,
      JSON.stringify(data.secondary_colors),
      data.element,
      data.material,
      data.thickness,
      data.temperature_min,
      data.temperature_max,
      JSON.stringify(data.season),
      JSON.stringify(data.tags),
      data.status,
      formatDateTime(),
      existing.id,
      USER_ID,
    );
    res.json(formatClothing(getRawClothing(existing.id)));
  });

  app.delete('/api/clothing/:id', (req, res) => {
    const existing = getRawClothing(req.params.id);
    if (!existing) throw httpError(404, '衣服不存在');
    db.prepare('DELETE FROM clothing WHERE id = ? AND user_id = ?').run(existing.id, USER_ID);
    if (existing.image_url?.startsWith('/uploads/')) {
      try {
        fs.unlinkSync(path.join(uploadsDir, path.basename(existing.image_url)));
      } catch {
        /* ignore */
      }
    }
    res.json({ ok: true, id: existing.id });
  });

  // ---------- 示例衣柜 ----------
  app.post('/api/demo/load', (req, res) => {
    const inserted = seedDemoWardrobe(db, staticConfig);
    setMeta(db, 'demo_seeded', '1');
    res.json({ inserted, ...{ total: db.prepare('SELECT COUNT(*) AS n FROM clothing WHERE user_id = ?').get(USER_ID).n } });
  });

  // ---------- 衣服插画占位图 ----------
  app.get('/api/garment-preview', (req, res) => {
    const svg = garmentSvg({
      type: String(req.query.type || 'tshirt'),
      color: String(req.query.color || 'EFE7D7'),
      accent: String(req.query.accent || 'C9B79A'),
    });
    res.set('Content-Type', 'image/svg+xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(svg);
  });

  // ---------- 日期五行 ----------
  app.get('/api/element-date', (req, res) => {
    const officialDates = staticConfig.officialDates.map((d) => d.date).sort();
    const officialStart = officialDates[0];
    const officialEnd = officialDates[officialDates.length - 1];
    const start = req.query.start_date ? String(req.query.start_date) : addDays(officialStart, -3);
    const end = req.query.end_date ? String(req.query.end_date) : addDays(officialEnd, 7);
    if (!isValidDate(start) || !isValidDate(end)) throw httpError(400, '日期格式应为 YYYY-MM-DD');
    if (start > end) throw httpError(400, '开始日期不能晚于结束日期');
    const items = elementService.listDateRange(start, end);
    if (items.length > 190) throw httpError(400, '日期范围过大，请控制在 190 天以内');
    res.json({
      start_date: start,
      end_date: end,
      official_range: { start: officialStart, end: officialEnd },
      today: todayStr(),
      items,
    });
  });

  app.post('/api/element-date', (req, res) => {
    const result = elementService.upsertDate(req.body || {});
    res.status(result.created ? 201 : 200).json(result);
  });

  app.put('/api/element-date/:id', (req, res) => {
    res.json(elementService.updateDateById(req.params.id, req.body || {}));
  });

  app.delete('/api/element-date/:id', (req, res) => {
    res.json(elementService.resetDate(req.params.id));
  });

  // ---------- 天气 ----------
  app.get('/api/weather', async (req, res) => {
    const user = getUser();
    const city = req.query.city ? String(req.query.city) : user.city;
    const date = req.query.date ? String(req.query.date) : todayStr();
    if (!isValidDate(date)) throw httpError(400, '日期格式应为 YYYY-MM-DD');
    const result = await weatherService.resolveWeather(city, date, { refresh: req.query.refresh === '1' });
    res.json({
      ...result,
      city: normalizeCity(city),
      date,
      source_label: WEATHER_SOURCE_LABELS[result.source] || result.source,
    });
  });

  app.put('/api/weather/manual', (req, res) => {
    const result = weatherService.setManual(req.body || {});
    res.json({ ...result, source_label: WEATHER_SOURCE_LABELS.manual });
  });

  app.delete('/api/weather/manual', (req, res) => {
    const user = getUser();
    const city = req.query.city ? String(req.query.city) : user.city;
    const date = req.query.date ? String(req.query.date) : todayStr();
    if (!isValidDate(date)) throw httpError(400, '日期格式应为 YYYY-MM-DD');
    res.json(weatherService.clearManual(city, date));
  });

  // ---------- 每日穿搭 ----------
  app.get('/api/outfit/daily', async (req, res) => {
    const user = getUser();
    const date = req.query.date ? String(req.query.date) : todayStr();
    if (!isValidDate(date)) throw httpError(400, '日期格式应为 YYYY-MM-DD');
    const city = normalizeCity(req.query.city ? String(req.query.city) : user.city);
    const entry = elementService.resolveDate(date);
    const dayColor = elementService.getDailyColorConfig(entry.element);
    const weatherResult = await weatherService.resolveWeather(city, date, { refresh: req.query.refresh === '1' });
    const now = formatDateTime();

    const base = {
      date,
      weekday: entry.weekday,
      city,
      element: entry.element,
      element_name: entry.element_name,
      element_source: entry.source,
      element_source_label: entry.source_label,
      element_id: entry.id,
      lunar_date: entry.lunar_date,
      color_rules: dayColor.color_rules,
      color_levels: dayColor.color_levels,
      weather: weatherResult.weather,
      weather_source: weatherResult.source,
      weather_source_label: WEATHER_SOURCE_LABELS[weatherResult.source] || weatherResult.source,
      weather_message: weatherResult.message,
      generated_at: now,
    };

    if (!weatherResult.weather) {
      res.json({
        ...base,
        needs_weather: true,
        outfits: [],
        missing_parts: [],
        missing_details: [],
        wardrobe_summary: { total_usable: 0, total_all: getProfileStats().clothing_count },
      });
      return;
    }

    const rows = db.prepare("SELECT * FROM clothing WHERE user_id = ? AND status IN ('可用', '已穿') ORDER BY id ASC").all(USER_ID);
    const wardrobe = rows.map((r) => ({
      ...r,
      image_url: r.image_url,
      secondary_colors: parseJsonArray(r.secondary_colors),
      season: parseJsonArray(r.season),
      tags: parseJsonArray(r.tags),
    }));
    const generated = outfitService.getDailyOutfit({ date, elementEntry: entry, weather: weatherResult.weather, wardrobe });
    if (generated.outfits.length > 0) {
      outfitService.saveRecord({ date, city, outfits: generated.outfits, weather: weatherResult.weather });
    }
    res.json({
      ...base,
      needs_weather: false,
      outfits: generated.outfits,
      missing_parts: generated.missing_parts,
      missing_details: generated.missing_details,
      top_score: generated.topScore,
      wardrobe_summary: {
        total_usable: wardrobe.length,
        total_all: getProfileStats().clothing_count,
      },
    });
  });

  app.get('/api/outfit/records', (req, res) => {
    const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 10));
    res.json({ items: outfitService.listRecords(USER_ID, limit) });
  });

  // ---------- 静态资源 ----------
  app.use('/uploads', express.static(uploadsDir, { fallthrough: false, maxAge: '7d' }));

  if (staticDir && fs.existsSync(path.join(staticDir, 'index.html'))) {
    app.use(express.static(staticDir));
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/uploads')) {
        res.sendFile(path.join(staticDir, 'index.html'));
        return;
      }
      next();
    });
  }

  app.use('/api', (req, res) => {
    res.status(404).json({ error: '接口不存在' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: '图片过大，请上传 15MB 以内的图片' });
      return;
    }
    if (err?.code === 'LIMIT_UNEXPECTED_FILE' || err?.code === 'LIMIT_FILE_COUNT') {
      res.status(400).json({ error: '一次只能上传一张图片，表单字段名为 image' });
      return;
    }
    const status = err?.status || 500;
    if (status >= 500) console.error('[server]', err);
    res.status(status).json({ error: err?.message || '服务器内部错误' });
  });

  return { app, db, services: { elementService, recognition, weatherService, outfitService } };
}
