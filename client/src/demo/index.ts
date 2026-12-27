import { generateOutfits } from '../../../server/lib/outfit.js';
import { normalizeElementInput, normalizeSeasonInput, normalizeStatusInput } from '../../../server/lib/elementService.js';
import { formatDateTime, todayStr, isValidDate, addDays } from '../../../server/lib/time.js';
import demoWardrobeConfig from '../../../server/config/demo-wardrobe.json';
import {
  getState,
  persist,
  nextSeq,
  buildDemoClothingRow,
  DEMO_USER_ID,
  type DemoClothingRow,
  type DemoDraftRow,
  type DemoOutfitRecordRow,
} from './db';
import {
  demoElementService,
  normalizeBodyPart,
  normalizeGroup,
  normalizeThickness,
  officialList,
  DEMO_USER_ID as USER_ID,
} from './element';
import { demoWeatherService, WEATHER_SOURCE_LABELS, normalizeCity, COMMON_CITIES } from './weather';
import { demoRecognition } from './recognition';

const demoWardrobe: any[] = demoWardrobeConfig as any;

function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { status });
}

function parseJsonArray(v: unknown): string[] {
  return Array.isArray(v) ? (v as string[]) : [];
}

// ---------- 衣服数据格式化 ----------

function formatClothing(row: DemoClothingRow) {
  const lookup = demoElementService.getColorLookup();
  const colorInfo = demoElementService.getColorInfo(row.element);
  const cfg: any = demoElementService.getConfigResponse();
  const group = cfg.category_groups[row.category];
  const part = cfg.body_parts[row.body_part];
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
    secondary_colors: [...(row.secondary_colors || [])],
    element: row.element,
    element_name: colorInfo?.element_name || row.element,
    material: row.material,
    thickness: row.thickness,
    temperature_min: row.temperature_min,
    temperature_max: row.temperature_max,
    season: [...(row.season || [])],
    tags: [...(row.tags || [])],
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function buildClothingData(body: any, { existing = null, draft = null }: { existing?: DemoClothingRow | null; draft?: DemoDraftRow | null } = {}) {
  const cfg: any = demoElementService.getConfigResponse();
  const categories = cfg.sub_categories;
  const lookup = demoElementService.getColorLookup();
  const b = body || {};
  const pick = (key: string, fallback: any) => (b[key] !== undefined ? b[key] : existing ? (existing as any)[key] : fallback);

  let subRaw = pick('sub_category', '');
  if (!subRaw) {
    const cat = pick('category', '');
    if (categories[cat]) subRaw = cat;
  }
  subRaw = String(subRaw || '').trim();
  if (!subRaw || !categories[subRaw]) fail(400, '请选择有效的具体品类');
  const subInfo = categories[subRaw];
  const subChanged = Boolean(existing && existing.sub_category !== subRaw);

  const bodyPartRaw = b.body_part !== undefined ? b.body_part : existing && !subChanged ? existing.body_part : subInfo.body_part;
  const normalizedPart = normalizeBodyPart(bodyPartRaw);
  if (b.body_part !== undefined && !normalizedPart) fail(400, '无效的穿搭部位');
  const bodyPart = normalizedPart || (existing && !subChanged ? existing.body_part : subInfo.body_part);

  const mainColor = String(pick('main_color', '') || '').trim();
  if (!lookup.byName[mainColor]) fail(400, '请选择有效的主色');

  const secondaryRaw = b.secondary_colors !== undefined ? b.secondary_colors : existing ? existing.secondary_colors : [];
  if (!Array.isArray(secondaryRaw)) fail(400, '辅色格式应为数组');
  const secondaryColors = [...new Set(secondaryRaw.map((c: unknown) => String(c).trim()))]
    .filter((c: string) => lookup.byName[c] && c !== mainColor)
    .slice(0, 4);

  let element: string;
  const elementProvided = b.element !== undefined && b.element !== null && b.element !== '';
  const elementRaw = elementProvided ? b.element : existing && existing.main_color === mainColor ? existing.element : null;
  if (elementRaw) {
    const normalized = normalizeElementInput(elementRaw);
    if (!normalized) fail(400, '五行取值应为 metal、wood、water、fire、earth');
    element = normalized;
  } else {
    element = lookup.byName[mainColor].element;
  }

  const material = String(pick('material', subInfo.material) || '').trim().slice(0, 16) || subInfo.material;

  const thicknessRaw = pick('thickness', subInfo.thickness);
  const thickness = normalizeThickness(thicknessRaw);
  if (!thickness) fail(400, '厚薄应为 薄、中等、厚');

  const tminRaw = b.temperature_min ?? b.suitable_temperature_min ?? (existing ? existing.temperature_min : subInfo.temp[0]);
  const tmaxRaw = b.temperature_max ?? b.suitable_temperature_max ?? (existing ? existing.temperature_max : subInfo.temp[1]);
  const tmin = Number(tminRaw);
  const tmax = Number(tmaxRaw);
  if (!Number.isFinite(tmin) || !Number.isFinite(tmax)) fail(400, '请填写适合温度范围');
  if (tmin < -30 || tmin > 45 || tmax < -30 || tmax > 45) fail(400, '适合温度应在 -30℃ 到 45℃ 之间');
  if (Math.round(tmin) > Math.round(tmax)) fail(400, '最低适合温度不能高于最高适合温度');

  const seasonRaw = b.season !== undefined ? b.season : existing ? existing.season : subInfo.seasons;
  if (!Array.isArray(seasonRaw)) fail(400, '季节格式应为数组');
  const season = normalizeSeasonInput(seasonRaw);

  const tagsRaw = b.tags !== undefined ? b.tags : existing ? existing.tags : [];
  if (!Array.isArray(tagsRaw)) fail(400, '标签格式应为数组');
  const tags = [...new Set(tagsRaw.map((t: unknown) => String(t).trim()).filter(Boolean))].slice(0, 8);

  const statusRaw = pick('status', '可用');
  if (!['可用', '已穿', '停用'].includes(statusRaw)) fail(400, '状态应为 可用、已穿 或 停用');
  const status = normalizeStatusInput(statusRaw, '可用');

  let name = String(pick('name', '') || '').trim().slice(0, 40);
  if (!name) name = `${mainColor}${subRaw}`;

  const imageUrl = b.image_url !== undefined ? b.image_url : existing ? existing.image_url : draft?.image_url || '';

  return {
    image_url: String(imageUrl || ''),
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

function nextClothingId(): string {
  const s = getState();
  let max = 0;
  for (const row of s.clothing) {
    const m = /^clothing_(\d+)$/.exec(row.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  let next = max + 1;
  while (s.clothing.some((r) => r.id === `clothing_${String(next).padStart(3, '0')}`)) next += 1;
  return `clothing_${String(next).padStart(3, '0')}`;
}

function getProfileStats() {
  const s = getState();
  return {
    clothing_count: s.clothing.length,
    correction_count: s.corrections.length,
    outfit_record_count: s.records.length,
    learned_rule_count: Object.keys(s.learnedRules).length,
  };
}

function profileResponse() {
  return { ...getState().user, stats: getProfileStats() };
}

function clothingStats() {
  const s = getState();
  const byBodyPart: Record<string, number> = { inner: 0, top: 0, bottom: 0, outerwear: 0, dress: 0, shoes: 0, bag: 0, accessory: 0 };
  const byElement: Record<string, number> = { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 };
  const byStatus: Record<string, number> = { 可用: 0, 已穿: 0, 停用: 0 };
  for (const row of s.clothing) {
    if (row.body_part in byBodyPart) byBodyPart[row.body_part] += 1;
    if (row.element in byElement) byElement[row.element] += 1;
    if (row.status in byStatus) byStatus[row.status] += 1;
  }
  return {
    total: s.clothing.length,
    by_body_part: { ...byBodyPart, shoes_bag: byBodyPart.shoes + byBodyPart.bag },
    by_element: byElement,
    by_status: byStatus,
  };
}

function queryClothing(query: URLSearchParams) {
  const s = getState();
  const q = (k: string) => query.get(k) || '';
  const elementFilter = q('element')
    .split(',')
    .map((e) => normalizeElementInput(e))
    .filter(Boolean);
  const bodyPartFilter = q('body_part') ? normalizeBodyPart(q('body_part')) : null;
  const categoryFilter = q('category') ? normalizeGroup(q('category')) : null;
  const subCategoryFilter = q('sub_category');
  const colorFilter = q('color');
  const seasonsFilter = q('season') ? normalizeSeasonInput(q('season').split(',')) : [];
  const tempRaw = q('temp');
  const tempFilter = tempRaw !== '' && Number.isFinite(Number(tempRaw)) ? Number(tempRaw) : null;
  const thicknessFilter = q('thickness') ? normalizeThickness(q('thickness')) : null;
  const statusFilter = q('status');
  const textFilter = q('q').trim().toLowerCase();

  let rows = s.clothing.filter((row) => {
    if (elementFilter.length && !elementFilter.includes(row.element)) return false;
    if (bodyPartFilter && row.body_part !== bodyPartFilter) return false;
    if (categoryFilter && row.category !== categoryFilter) return false;
    if (subCategoryFilter && row.sub_category !== subCategoryFilter) return false;
    if (colorFilter && !(row.main_color === colorFilter || (row.secondary_colors || []).includes(colorFilter))) return false;
    if (seasonsFilter.length && !seasonsFilter.some((se) => (row.season || []).includes(se))) return false;
    if (tempFilter !== null && !(row.temperature_min <= Math.round(tempFilter) && row.temperature_max >= Math.round(tempFilter))) return false;
    if (thicknessFilter && row.thickness !== thicknessFilter) return false;
    if (statusFilter && row.status !== statusFilter) return false;
    if (textFilter) {
      const haystack = [row.name, row.sub_category, row.main_color, row.material, (row.tags || []).join(' ')].join(' ').toLowerCase();
      if (!haystack.includes(textFilter)) return false;
    }
    return true;
  });

  const statusOrder: Record<string, number> = { 可用: 0, 已穿: 1 };
  rows = [...rows].sort((a, b) => {
    const sa = statusOrder[a.status] ?? 2;
    const sb = statusOrder[b.status] ?? 2;
    if (sa !== sb) return sa - sb;
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
    return a.id.localeCompare(b.id);
  });

  const items = rows.map(formatClothing);
  return { items, total: items.length };
}

// ---------- 穿搭记录 ----------

function saveRecord({ date, city, outfits, weather }: { date: string; city: string; outfits: any[]; weather: any }) {
  const s = getState();
  const now = formatDateTime();
  const topScore = outfits.reduce((m, o) => Math.max(m, o.score ?? 0), 0);
  const existing = s.records.find((r) => r.date === date && r.city === city);
  if (existing) {
    existing.outfits = outfits;
    existing.score = topScore;
    existing.weather = weather;
    existing.created_at = now;
  } else {
    s.records.push({ id: nextSeq('record'), date, city, score: topScore, weather, outfits, created_at: now });
  }
  try {
    persist();
  } catch {
    /* 记录写入失败不影响当日推荐返回 */
  }
}

function listRecords(limit: number) {
  const s = getState();
  const rows = [...s.records].sort((a, b) => (a.date === b.date ? (a.created_at < b.created_at ? 1 : -1) : a.date < b.date ? 1 : -1)).slice(0, limit);
  return rows.map((r: DemoOutfitRecordRow) => {
    const top = r.outfits?.[0] || null;
    return {
      id: r.id,
      date: r.date,
      city: r.city,
      score: r.score,
      weather: r.weather,
      top_outfit: top
        ? {
            title: top.title,
            scheme_name: top.scheme_name,
            score: top.score,
            items: top.items?.map((i: any) => i.clothing?.name) || [],
          }
        : null,
      created_at: r.created_at,
    };
  });
}

// ---------- 日期五行 / 规则 / 天气 / 穿搭 ----------

function handleElementDates(method: string, pathname: string, query: URLSearchParams, body: any) {
  const sortedOfficial = [...officialList].map((d) => d.date).sort();
  const officialRange = { start: sortedOfficial[0], end: sortedOfficial[sortedOfficial.length - 1] };

  if (method === 'GET' && pathname === '/api/element-date') {
    const start = query.get('start_date') ? String(query.get('start_date')) : addDays(officialRange.start, -3);
    const end = query.get('end_date') ? String(query.get('end_date')) : addDays(officialRange.end, 7);
    if (!isValidDate(start) || !isValidDate(end)) fail(400, '日期格式应为 YYYY-MM-DD');
    if (start > end) fail(400, '开始日期不能晚于结束日期');
    const items = demoElementService.listDateRange(start, end);
    if (items.length > 190) fail(400, '日期范围过大，请控制在 190 天以内');
    return { start_date: start, end_date: end, official_range: officialRange, today: todayStr(), items };
  }
  if (method === 'POST' && pathname === '/api/element-date') {
    return demoElementService.upsertDate(body || {});
  }
  const m = /^\/api\/element-date\/(\d+)$/.exec(pathname);
  if (m && method === 'PUT') {
    return demoElementService.updateDateById(Number(m[1]), body || {});
  }
  if (m && method === 'DELETE') {
    return demoElementService.resetDate(Number(m[1]));
  }
  return undefined;
}

async function handleOutfitGet(query: URLSearchParams) {
  const s = getState();
  const user = s.user;
  const date = query.get('date') ? String(query.get('date')) : todayStr();
  if (!isValidDate(date)) fail(400, '日期格式应为 YYYY-MM-DD');
  const city = normalizeCity(query.get('city') ? String(query.get('city')) : user.city);
  const entry = demoElementService.resolveDate(date);
  const dayColor = demoElementService.getDailyColorConfig(entry.element);
  const weatherResult = await demoWeatherService.resolveWeather(city, date, { refresh: query.get('refresh') === '1' });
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
    weather_source_label: (WEATHER_SOURCE_LABELS as Record<string, string>)[weatherResult.source] || weatherResult.source,
    weather_message: weatherResult.message,
    generated_at: now,
  };

  if (!weatherResult.weather) {
    return {
      ...base,
      needs_weather: true,
      outfits: [],
      missing_parts: [],
      missing_details: [],
      wardrobe_summary: { total_usable: 0, total_all: s.clothing.length },
    };
  }

  const wardrobe = s.clothing
    .filter((r) => ['可用', '已穿'].includes(r.status))
    .map((r) => ({
      ...r,
      secondary_colors: [...(r.secondary_colors || [])],
      season: [...(r.season || [])],
      tags: [...(r.tags || [])],
    }));

  const generated: any = generateOutfits({
    wardrobe,
    dayElement: entry.element,
    weather: weatherResult.weather,
    elementService: demoElementService,
  });
  if (generated.outfits.length > 0) {
    saveRecord({ date, city, outfits: generated.outfits, weather: weatherResult.weather });
  }
  return {
    ...base,
    needs_weather: false,
    outfits: generated.outfits,
    missing_parts: generated.missing_parts,
    missing_details: generated.missing_details,
    top_score: generated.outfits.reduce((m: number, o: any) => Math.max(m, o.score), 0),
    wardrobe_summary: {
      total_usable: wardrobe.length,
      total_all: s.clothing.length,
    },
  };
}

// ---------- 主路由 ----------

export async function demoRequest<T = unknown>(method: string, rawPath: string, body?: any): Promise<T> {
  const url = new URL(rawPath, 'http://demo.local');
  const pathname = url.pathname;
  const query = url.searchParams;
  const m = method.toUpperCase();
  const payload = (body ?? {}) as any;

  if (m === 'GET' && pathname === '/api/health') {
    return { ok: true, time: formatDateTime() } as T;
  }

  if (m === 'GET' && pathname === '/api/config') {
    const cfg: any = demoElementService.getConfigResponse();
    const sorted = [...officialList].map((d) => d.date).sort();
    cfg.server = {
      today: todayStr(),
      vision_enabled: false,
      common_cities: COMMON_CITIES,
      official_range: { start: sorted[0], end: sorted[sorted.length - 1] },
      weights: { color: 0.7, temperature: 0.3 },
    };
    return cfg as T;
  }

  if (m === 'GET' && pathname === '/api/rules') {
    return { rules: demoElementService.listRules(), table: demoElementService.getRuleTable() } as T;
  }
  const ruleMatch = /^\/api\/rules\/(\d+)$/.exec(pathname);
  if (m === 'PUT' && ruleMatch) {
    const updated = demoElementService.updateRule(Number(ruleMatch[1]), payload);
    if (!updated) fail(404, '规则不存在');
    return updated as T;
  }

  if (m === 'GET' && pathname === '/api/profile') {
    return profileResponse() as T;
  }
  if (m === 'PUT' && pathname === '/api/profile') {
    const s = getState();
    const user = s.user;
    const nickname = payload.nickname !== undefined ? String(payload.nickname).trim().slice(0, 12) : user.nickname;
    const city = payload.city !== undefined ? normalizeCity(payload.city).slice(0, 20) : user.city;
    if (!nickname) fail(400, '昵称不能为空');
    if (!city) fail(400, '城市不能为空');
    user.nickname = nickname;
    user.city = city;
    user.updated_at = formatDateTime();
    persist();
    return profileResponse() as T;
  }

  if (m === 'GET' && pathname === '/api/corrections') {
    const limit = Math.min(50, Math.max(1, Number(query.get('limit')) || 6));
    const s = getState();
    const items = [...s.corrections].sort((a, b) => b.id - a.id).slice(0, limit);
    return { items } as T;
  }

  // ---------- 衣物 ----------
  if (m === 'GET' && pathname === '/api/clothing/stats') {
    return clothingStats() as T;
  }
  if (m === 'GET' && pathname === '/api/clothing') {
    return queryClothing(query) as T;
  }
  if (m === 'POST' && pathname === '/api/clothing') {
    const s = getState();
    const draftId = payload.draft_id;
    let draft: DemoDraftRow | null = null;
    if (draftId) {
      draft = s.drafts[String(draftId)] || null;
      if (draft?.status === 'saved') fail(409, '该识别结果已保存，请勿重复提交');
    }
    const data = buildClothingData(payload, { draft });
    const id = nextClothingId();
    const now = formatDateTime();
    const row: DemoClothingRow = { id, user_id: USER_ID, ...data, created_at: now, updated_at: now };
    s.clothing.push(row);
    let correctionsRecorded = 0;
    if (draft) {
      try {
        correctionsRecorded = demoRecognition.recordCorrections(draft, data);
      } catch (err) {
        console.warn('[demo] 记录识别修正失败：', err);
      }
    }
    persist();
    return { ...formatClothing(row), corrections_recorded: correctionsRecorded } as T;
  }
  if (m === 'DELETE' && pathname === '/api/clothing') {
    const s = getState();
    const deleted = s.clothing.length;
    s.clothing = [];
    persist();
    return { ok: true, deleted } as T;
  }

  // 识别草稿
  const reReconMatch = /^\/api\/clothing\/drafts\/([^/]+)\/re-recognize$/.exec(pathname);
  if (m === 'POST' && reReconMatch) {
    return (await demoRecognition.reRecognizeDraft(decodeURIComponent(reReconMatch[1]))) as T;
  }
  const draftMatch = /^\/api\/clothing\/drafts\/([^/]+)$/.exec(pathname);
  if (draftMatch) {
    const draftId = decodeURIComponent(draftMatch[1]);
    if (m === 'GET') return demoRecognition.getDraft(draftId) as T;
    if (m === 'DELETE') return demoRecognition.cancelDraft(draftId) as T;
  }

  const clothingMatch = /^\/api\/clothing\/([^/]+)$/.exec(pathname);
  if (clothingMatch) {
    const id = decodeURIComponent(clothingMatch[1]);
    const s = getState();
    const idx = s.clothing.findIndex((r) => r.id === id);
    if (m === 'GET') {
      if (idx < 0) fail(404, '衣服不存在');
      return formatClothing(s.clothing[idx]) as T;
    }
    if (m === 'PUT') {
      if (idx < 0) fail(404, '衣服不存在');
      const existing = s.clothing[idx];
      const data = buildClothingData(payload, { existing });
      Object.assign(existing, data, { updated_at: formatDateTime() });
      persist();
      return formatClothing(existing) as T;
    }
    if (m === 'DELETE') {
      if (idx < 0) fail(404, '衣服不存在');
      s.clothing.splice(idx, 1);
      persist();
      return { ok: true, id } as T;
    }
  }

  if (m === 'POST' && pathname === '/api/demo/load') {
    const s = getState();
    const now = formatDateTime();
    let inserted = 0;
    for (const item of demoWardrobe) {
      if (s.clothing.some((r) => r.id === item.id)) continue;
      s.clothing.push(buildDemoClothingRow(item, now));
      inserted += 1;
    }
    s.demoSeeded = true;
    persist();
    return { inserted, total: s.clothing.length } as T;
  }

  // ---------- 日期五行 ----------
  const dateResult = handleElementDates(m, pathname, query, payload);
  if (dateResult !== undefined) return dateResult as T;

  // ---------- 天气 ----------
  if (m === 'GET' && pathname === '/api/weather') {
    const user = getState().user;
    const city = query.get('city') ? String(query.get('city')) : user.city;
    const date = query.get('date') ? String(query.get('date')) : todayStr();
    if (!isValidDate(date)) fail(400, '日期格式应为 YYYY-MM-DD');
    const result = await demoWeatherService.resolveWeather(city, date, { refresh: query.get('refresh') === '1' });
    return {
      ...result,
      city: normalizeCity(city),
      date,
      source_label: (WEATHER_SOURCE_LABELS as Record<string, string>)[result.source] || result.source,
    } as T;
  }
  if (m === 'PUT' && pathname === '/api/weather/manual') {
    const result = demoWeatherService.setManual(payload);
    return { ...result, source_label: WEATHER_SOURCE_LABELS.manual } as T;
  }
  if (m === 'DELETE' && pathname === '/api/weather/manual') {
    const user = getState().user;
    const city = query.get('city') ? String(query.get('city')) : user.city;
    const date = query.get('date') ? String(query.get('date')) : todayStr();
    if (!isValidDate(date)) fail(400, '日期格式应为 YYYY-MM-DD');
    return demoWeatherService.clearManual(city, date) as T;
  }

  // ---------- 穿搭 ----------
  if (m === 'GET' && pathname === '/api/outfit/daily') {
    return (await handleOutfitGet(query)) as T;
  }
  if (m === 'GET' && pathname === '/api/outfit/records') {
    const limit = Math.min(30, Math.max(1, Number(query.get('limit')) || 10));
    return { items: listRecords(limit) } as T;
  }

  fail(404, `演示模式未实现的接口：${m} ${pathname}`);
}

export async function demoUpload<T = unknown>(rawPath: string, file: File): Promise<T> {
  const url = new URL(rawPath, 'http://demo.local');
  if (url.pathname === '/api/clothing/recognize') {
    const mode = url.searchParams.get('mode') === 'manual' ? 'manual' : 'auto';
    const result = await demoRecognition.createDraft(file, mode);
    return result as T;
  }
  fail(404, `演示模式未实现的接口：POST ${url.pathname}`);
}

export { parseJsonArray, USER_ID };
