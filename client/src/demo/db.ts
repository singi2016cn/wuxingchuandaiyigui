import colorsConfig from '../../../server/config/colors.json';
import rulesConfig from '../../../server/config/daily-rules.json';
import categoriesConfig from '../../../server/config/categories.json';
import officialDatesConfig from '../../../server/config/element-dates.json';
import demoWardrobeConfig from '../../../server/config/demo-wardrobe.json';
import { formatDateTime, lunarDateOf, weekdayOf } from '../../../server/lib/time.js';

const colorsCfg: any = colorsConfig;
const rulesCfg: any = rulesConfig;
const categories: any = categoriesConfig;
const officialDates: any[] = officialDatesConfig as any;
const demoWardrobe: any[] = demoWardrobeConfig as any;

export const DEMO_STORAGE_KEY = 'wx_demo_state_v1';
export const DEMO_USER_ID = 'user_001';

export interface DemoUser {
  id: string;
  nickname: string;
  city: string;
  created_at: string;
  updated_at: string;
}

export interface DemoClothingRow {
  id: string;
  user_id: string;
  image_url: string;
  name: string;
  category: string;
  sub_category: string;
  body_part: string;
  main_color: string;
  secondary_colors: string[];
  element: string;
  material: string;
  thickness: string;
  temperature_min: number;
  temperature_max: number;
  season: string[];
  tags: string[];
  status: string;
  created_at: string;
  updated_at: string;
}

export interface DemoRuleRow {
  id: number;
  element: string;
  level: string;
  related_element: string;
  colors: string[];
  description: string;
  sort: number;
}

export interface DemoElementDateRow {
  id: number;
  date: string;
  weekday: string;
  element: string;
  lunar_date: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface DemoDraftRow {
  id: string;
  image_url: string;
  filename: string;
  result: any;
  source: string;
  status: 'pending' | 'saved' | 'cancelled';
  created_at: string;
  updated_at: string;
}

export interface DemoCorrectionRow {
  id: number;
  draft_id: string | null;
  field_name: string;
  suggested_value: unknown;
  corrected_value: unknown;
  filename: string;
  created_at: string;
}

export interface DemoManualWeatherRow {
  city: string;
  date: string;
  low_temp: number;
  high_temp: number;
  weather_text: string;
  wind: string;
  humidity: number | null;
  updated_at: string;
}

export interface DemoWeatherCacheRow {
  weather: any;
  fetchedAt: number;
}

export interface DemoOutfitRecordRow {
  id: number;
  date: string;
  city: string;
  score: number;
  weather: any;
  outfits: any[];
  created_at: string;
}

export interface DemoState {
  version: 1;
  user: DemoUser;
  clothing: DemoClothingRow[];
  elementDates: DemoElementDateRow[];
  rules: DemoRuleRow[];
  drafts: Record<string, DemoDraftRow>;
  corrections: DemoCorrectionRow[];
  learnedRules: Record<string, string>;
  weatherManual: DemoManualWeatherRow[];
  weatherCache: Record<string, DemoWeatherCacheRow>;
  records: DemoOutfitRecordRow[];
  demoSeeded: boolean;
  seq: { draft: number; correction: number; record: number; date: number };
}

function buildRuleRows(now: string): DemoRuleRow[] {
  const rows: DemoRuleRow[] = [];
  let id = 0;
  colorsCfg.order.forEach((el: string, elIdx: number) => {
    rulesCfg.levels.forEach((lv: any, lvIdx: number) => {
      const rel = rulesCfg.rules[el]?.[lv.key]?.[0];
      if (!rel) return;
      const relColors = colorsCfg.elements[rel]?.colors || [];
      rows.push({
        id: ++id,
        element: el,
        level: lv.key,
        related_element: rel,
        colors: relColors,
        description: `${lv.name}（${lv.alias}）：${lv.meaning}`,
        sort: elIdx * 10 + lvIdx,
      });
    });
  });
  void now;
  return rows;
}

export function buildDemoClothingRow(item: any, now: string): DemoClothingRow {
  const sub = categories.sub_categories[item.sub_category];
  return {
    id: item.id,
    user_id: DEMO_USER_ID,
    image_url: item.image_url || '',
    name: item.name,
    category: item.category || sub?.group || 'top',
    sub_category: item.sub_category,
    body_part: item.body_part || sub?.body_part || 'top',
    main_color: item.main_color,
    secondary_colors: [...(item.secondary_colors || [])],
    element: item.element,
    material: item.material || sub?.material || '',
    thickness: item.thickness || sub?.thickness || '中等',
    temperature_min: item.temperature_min ?? sub?.temp?.[0] ?? 10,
    temperature_max: item.temperature_max ?? sub?.temp?.[1] ?? 22,
    season: [...(item.season || sub?.seasons || [])],
    tags: [...(item.tags || [])],
    status: item.status || '可用',
    created_at: item.created_at || now,
    updated_at: item.updated_at || now,
  };
}

export function createDefaultState(): DemoState {
  const now = formatDateTime();
  const elementDates: DemoElementDateRow[] = officialDates.map((d, idx) => ({
    id: idx + 1,
    date: d.date,
    weekday: weekdayOf(d.date),
    element: d.element,
    lunar_date: lunarDateOf(d.date),
    source: 'official',
    created_at: now,
    updated_at: now,
  }));
  const rules = buildRuleRows(now);
  const clothing = demoWardrobe.map((item) => buildDemoClothingRow(item, now));
  return {
    version: 1,
    user: { id: DEMO_USER_ID, nickname: '小五', city: '桂林', created_at: now, updated_at: now },
    clothing,
    elementDates,
    rules,
    drafts: {},
    corrections: [],
    learnedRules: {},
    // 与演示场景一致：预先放一条 2026-12-28 桂林 3—16℃ 的手动天气，方便直接看到低温穿搭
    weatherManual: [
      {
        city: '桂林',
        date: '2026-12-28',
        low_temp: 3,
        high_temp: 16,
        weather_text: '多云',
        wind: '西南风2级',
        humidity: 60,
        updated_at: now,
      },
    ],
    weatherCache: {},
    records: [],
    demoSeeded: true,
    seq: { draft: 0, correction: 0, record: 0, date: elementDates.length },
  };
}

let state: DemoState | null = null;

export function getState(): DemoState {
  if (state) return state;
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.version === 1 && Array.isArray(parsed.clothing) && Array.isArray(parsed.elementDates)) {
        // 兼容旧数据缺少的字段
        parsed.rules = Array.isArray(parsed.rules) && parsed.rules.length ? parsed.rules : buildRuleRows(formatDateTime());
        parsed.drafts = parsed.drafts || {};
        parsed.corrections = parsed.corrections || [];
        parsed.learnedRules = parsed.learnedRules || {};
        parsed.weatherManual = parsed.weatherManual || [];
        parsed.weatherCache = parsed.weatherCache || {};
        parsed.records = parsed.records || [];
        parsed.seq = parsed.seq || { draft: 0, correction: 0, record: 0, date: parsed.elementDates.length };
        state = parsed as DemoState;
        return state;
      }
    }
  } catch {
    /* 读取失败时重建演示数据 */
  }
  state = createDefaultState();
  persist();
  return state;
}

export function persist(): void {
  if (!state) return;
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    throw Object.assign(
      new Error('浏览器本地存储空间不足，请在「衣柜」中删除部分带照片的衣物后再试'),
      { status: 507 },
    );
  }
}

export function nextSeq(key: keyof DemoState['seq']): number {
  const s = getState();
  s.seq[key] = (s.seq[key] || 0) + 1;
  return s.seq[key];
}
