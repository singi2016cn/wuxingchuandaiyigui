import colorsConfig from '../../../server/config/colors.json';
import rulesConfig from '../../../server/config/daily-rules.json';
import categoriesConfig from '../../../server/config/categories.json';
import officialDatesConfig from '../../../server/config/element-dates.json';
import { calcFallbackElement, normalizeElementInput } from '../../../server/lib/elementService.js';
import { formatDateTime, isValidDate, weekdayOf, eachDate, diffDays, lunarDateOf } from '../../../server/lib/time.js';
import { getState, nextSeq, persist, DEMO_USER_ID } from './db';
import type { DemoElementDateRow, DemoRuleRow } from './db';

const colorsCfg: any = colorsConfig;
const rulesCfg: any = rulesConfig;
const categories: any = categoriesConfig;
const officialList: any[] = officialDatesConfig as any;
const officialDateMap: Record<string, any> = Object.fromEntries(officialList.map((d) => [d.date, d]));

const levelMetas: any[] = rulesCfg.levels;
const levelMetaByKey: Record<string, any> = Object.fromEntries(levelMetas.map((l) => [l.key, l]));
const levelOrder: string[] = levelMetas.map((l) => l.key);

const SOURCE_LABELS: Record<string, string> = {
  official: '官方日期表',
  manual: '手动维护',
  calculated: '规则推算',
};

function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { status });
}

export function normalizeBodyPart(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (categories.body_parts[v]) return v;
  for (const [code, info] of Object.entries<any>(categories.body_parts)) {
    if (info.name === v) return code;
  }
  return null;
}

export function normalizeGroup(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (categories.groups[v]) return v;
  for (const [code, info] of Object.entries<any>(categories.groups)) {
    if (info.name === v) return code;
  }
  for (const [sub, info] of Object.entries<any>(categories.sub_categories)) {
    if (sub === v) return info.group;
  }
  return null;
}

export function normalizeThickness(value: unknown): string | null {
  return categories.thicknesses.includes(value) ? String(value) : null;
}

function nowStr(): string {
  return formatDateTime();
}

// ---------- 五行颜色配置 ----------

function getColorConfigs() {
  return colorsCfg.order.map((el: string, idx: number) => {
    const cfg = colorsCfg.elements[el];
    return {
      element: el,
      element_name: cfg.element_name,
      colors: [...cfg.colors],
      key_colors: [...cfg.key_colors],
      palette: { ...cfg.palette },
      color: cfg.color || '#7A756B',
      soft: cfg.soft || '#EFEAE0',
      ink: cfg.ink || '#4B463D',
      order: idx,
    };
  });
}

function getColorInfo(element: string) {
  return getColorConfigs().find((c: any) => c.element === element) || null;
}

function getColorLookup() {
  const configs = getColorConfigs();
  const byName: Record<string, { name: string; hex: string; element: string; element_name: string }> = {};
  const byElement: Record<string, any> = {};
  for (const cfg of configs) {
    byElement[cfg.element] = cfg;
    for (const name of cfg.colors) {
      byName[name] = {
        name,
        hex: cfg.palette[name] || '#CCCCCC',
        element: cfg.element,
        element_name: cfg.element_name,
      };
    }
  }
  return { byName, byElement, configs };
}

function getRuleTable() {
  const s = getState();
  const table: Record<string, Record<string, string[]>> = {};
  for (const cfg of getColorConfigs()) {
    table[cfg.element] = Object.fromEntries(levelOrder.map((level) => [level, []]));
  }
  for (const row of s.rules) {
    if (!table[row.element]) table[row.element] = Object.fromEntries(levelOrder.map((level) => [level, []]));
    if (!table[row.element][row.level]) table[row.element][row.level] = [];
    table[row.element][row.level].push(row.related_element);
  }
  return table;
}

function formatRuleRow(row: DemoRuleRow) {
  const colorInfo = getColorInfo(row.related_element);
  const meta = levelMetaByKey[row.level] || {};
  const colorNames = colorInfo?.colors || row.colors || [];
  return {
    id: row.id,
    element: row.element,
    element_name: getColorInfo(row.element)?.element_name || row.element,
    level: row.level,
    level_name: meta.name || row.level,
    meaning: meta.meaning || '',
    score: meta.score ?? 0,
    related_element: row.related_element,
    related_element_name: colorInfo?.element_name || row.related_element,
    colors: colorNames,
    color_items: colorNames.map((name: string) => ({ name, hex: colorInfo?.palette?.[name] || '#CCCCCC' })),
    description: row.description || '',
    sort: row.sort,
  };
}

function listRules() {
  const s = getState();
  return [...s.rules].sort((a, b) => a.sort - b.sort || a.id - b.id).map(formatRuleRow);
}

function updateRule(id: number, { related_element, description }: { related_element?: string; description?: string }) {
  const s = getState();
  const row = s.rules.find((r) => r.id === Number(id));
  if (!row) return null;
  const rel = normalizeElementInput(related_element ?? row.related_element);
  if (!rel) fail(400, '未知的五行');
  const colorInfo = getColorInfo(rel);
  if (!colorInfo) fail(400, '五行颜色配置不存在');
  row.related_element = rel;
  row.colors = [...colorInfo!.colors];
  if (description !== undefined) row.description = String(description);
  persist();
  return formatRuleRow(row);
}

function getDailyColorConfig(dayElement: string) {
  const s = getState();
  const rows = s.rules.filter((r) => r.element === dayElement).sort((a, b) => a.sort - b.sort || a.id - b.id);
  const color_rules: Record<string, string[]> = Object.fromEntries(levelOrder.map((level) => [level, []]));
  const color_levels: any[] = [];
  for (const level of levelOrder) {
    const row = rows.find((r) => r.level === level);
    const meta = levelMetaByKey[level];
    if (!row) {
      color_levels.push({
        key: level,
        name: meta.name,
        alias: meta.alias || '',
        meaning: meta.meaning,
        score: meta.score,
        element: null,
        element_name: '',
        colors: [],
        key_colors: [],
        color_items: [],
      });
      continue;
    }
    color_rules[level] = [row.related_element];
    const colorInfo = getColorInfo(row.related_element);
    const colorNames = colorInfo?.colors || [];
    color_levels.push({
      key: level,
      name: meta.name,
      alias: meta.alias || '',
      meaning: meta.meaning,
      score: meta.score,
      element: row.related_element,
      element_name: colorInfo?.element_name || row.related_element,
      colors: colorNames,
      key_colors: colorInfo?.key_colors || colorNames.slice(0, 3),
      color_items: colorNames.map((name: string) => ({ name, hex: colorInfo?.palette?.[name] || '#CCCCCC' })),
    });
  }
  return { color_rules, color_levels };
}

function levelFor(dayElement: string, itemElement: string, ruleTable: any = null) {
  const table = ruleTable || getRuleTable();
  const dayRules = table[dayElement] || {};
  for (const level of levelOrder) {
    if ((dayRules[level] || []).includes(itemElement)) {
      const meta = levelMetaByKey[level];
      return { level, level_name: meta.name, meaning: meta.meaning, score: meta.score };
    }
  }
  return { level: 'avoid', level_name: levelMetaByKey.avoid.name, meaning: levelMetaByKey.avoid.meaning, score: 0 };
}

// ---------- 日期五行 ----------

function formatDateRow(row: DemoElementDateRow) {
  return {
    id: row.id,
    date: row.date,
    weekday: row.weekday || weekdayOf(row.date),
    element: row.element,
    element_name: getColorInfo(row.element)?.element_name || row.element,
    lunar_date: row.lunar_date || null,
    source: row.source,
    source_label: SOURCE_LABELS[row.source] || row.source,
    stored: true,
    is_official: row.source === 'official',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function resolveDate(dateStr: string) {
  const s = getState();
  const row = s.elementDates.find((r) => r.date === dateStr);
  if (row) return formatDateRow(row);
  const element = calcFallbackElement(dateStr);
  return {
    id: null,
    date: dateStr,
    weekday: weekdayOf(dateStr),
    element,
    element_name: getColorInfo(element)?.element_name || element,
    lunar_date: lunarDateOf(dateStr),
    source: 'calculated',
    source_label: SOURCE_LABELS.calculated,
    stored: false,
    is_official: false,
  };
}

function listDateRange(start: string, end: string) {
  return eachDate(start, end).map((d: string) => resolveDate(d));
}

function upsertDate({ date, element, lunar_date }: { date?: string; element?: string; lunar_date?: string }) {
  if (!isValidDate(date)) fail(400, '日期格式应为 YYYY-MM-DD');
  const el = normalizeElementInput(element);
  if (!el) fail(400, '五行取值应为 metal、wood、water、fire、earth');
  const s = getState();
  const now = nowStr();
  const existing = s.elementDates.find((r) => r.date === date);
  const lunar = lunar_date !== undefined ? lunar_date : existing?.lunar_date || lunarDateOf(date!);
  if (existing) {
    existing.weekday = weekdayOf(date!);
    existing.element = el;
    existing.lunar_date = lunar;
    existing.source = 'manual';
    existing.updated_at = now;
    persist();
    return { ...resolveDate(date!), created: false };
  }
  const id = Math.max(0, ...s.elementDates.map((r) => r.id), s.seq.date) + 1;
  s.seq.date = id;
  s.elementDates.push({
    id,
    date: date!,
    weekday: weekdayOf(date!),
    element: el,
    lunar_date: lunar,
    source: 'manual',
    created_at: now,
    updated_at: now,
  });
  persist();
  return { ...resolveDate(date!), created: true };
}

function updateDateById(id: number, { element, lunar_date }: { element?: string; lunar_date?: string }) {
  const s = getState();
  const row = s.elementDates.find((r) => r.id === Number(id));
  if (!row) fail(404, '日期五行记录不存在');
  const el = normalizeElementInput(element ?? row!.element);
  if (!el) fail(400, '五行取值应为 metal、wood、water、fire、earth');
  row!.weekday = weekdayOf(row!.date);
  row!.element = el;
  if (lunar_date !== undefined) row!.lunar_date = lunar_date;
  row!.source = 'manual';
  row!.updated_at = nowStr();
  persist();
  return formatDateRow(row!);
}

function resetDate(id: number) {
  const s = getState();
  const row = s.elementDates.find((r) => r.id === Number(id));
  if (!row) fail(404, '日期五行记录不存在');
  const official = officialDateMap[row.date];
  if (official) {
    row.weekday = weekdayOf(row.date);
    row.element = official.element;
    row.lunar_date = lunarDateOf(row.date);
    row.source = 'official';
    row.updated_at = nowStr();
    persist();
    return { action: 'restored_official', entry: resolveDate(row.date) };
  }
  s.elementDates = s.elementDates.filter((r) => r.id !== row.id);
  persist();
  return { action: 'removed_override', entry: resolveDate(row.date) };
}

// ---------- 学习规则 ----------

function getLearnedElementForColor(colorName: string) {
  const v = getState().learnedRules[colorName];
  return v ? normalizeElementInput(v) : null;
}

function setLearnedColorElement(colorName: string, element: string) {
  const s = getState();
  s.learnedRules[colorName] = element;
  persist();
}

// ---------- 前端配置 ----------

function getConfigResponse() {
  const lookup = getColorLookup();
  const themes: Record<string, any> = {};
  for (const cfg of lookup.configs) {
    themes[cfg.element] = {
      element_name: cfg.element_name,
      color: cfg.color,
      soft: cfg.soft,
      ink: cfg.ink,
      order: cfg.order,
    };
  }
  const categoriesByGroup: Record<string, string[]> = Object.fromEntries(categories.group_order.map((g: string) => [g, []]));
  for (const sub of categories.sub_category_order) {
    const info = categories.sub_categories[sub];
    if (info && categoriesByGroup[info.group]) categoriesByGroup[info.group].push(sub);
  }
  return {
    elements: themes,
    element_order: lookup.configs.map((c: any) => c.element),
    element_colors: Object.fromEntries(
      lookup.configs.map((c: any) => [
        c.element,
        {
          element_name: c.element_name,
          colors: c.colors,
          key_colors: c.key_colors,
          color_items: c.colors.map((name: string) => ({ name, hex: c.palette[name] || '#CCCCCC' })),
        },
      ]),
    ),
    colors_by_name: lookup.byName,
    levels: levelMetas,
    rules: getRuleTable(),
    body_parts: categories.body_parts,
    body_part_order: categories.body_part_order,
    category_groups: categories.groups,
    category_order: categories.group_order,
    categories: categoriesByGroup,
    sub_categories: categories.sub_categories,
    sub_category_order: categories.sub_category_order,
    materials: categories.materials,
    thicknesses: categories.thicknesses,
    seasons: categories.seasons,
    default_tags: categories.default_tags,
  };
}

export const demoElementService = {
  normalizeBodyPart,
  normalizeGroup,
  normalizeThickness,
  getColorConfigs,
  getColorInfo,
  getColorLookup,
  getRuleTable,
  listRules,
  updateRule,
  getDailyColorConfig,
  levelFor,
  resolveDate,
  listDateRange,
  upsertDate,
  updateDateById,
  resetDate,
  getLearnedElementForColor,
  setLearnedColorElement,
  getConfigResponse,
};

export { categories, colorsCfg, rulesCfg, officialList, officialDateMap, SOURCE_LABELS, DEMO_USER_ID, nextSeq, diffDays, isValidDate };
