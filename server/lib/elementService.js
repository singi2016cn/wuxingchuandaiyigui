import { addDays, diffDays, eachDate, isValidDate, weekdayOf, lunarDateOf, formatDateTime } from './time.js';

// 默认推算使用的 12 日循环，仅作为官方日期表缺失时的兜底值，锚点为 2026-12-21（火日）。
const FALLBACK_CYCLE = ['fire', 'fire', 'earth', 'metal', 'metal', 'earth', 'water', 'water', 'earth', 'wood', 'wood', 'earth'];
const FALLBACK_ANCHOR = '2026-12-21';

const SOURCE_LABELS = {
  official: '官方日期表',
  manual: '手动维护',
  calculated: '规则推算',
};

const ELEMENT_ALIASES = { 金: 'metal', 木: 'wood', 水: 'water', 火: 'fire', 土: 'earth' };
const SEASONS = ['春', '夏', '秋', '冬'];
const STATUSES = ['可用', '已穿', '停用'];

export function normalizeElementInput(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (['metal', 'wood', 'water', 'fire', 'earth'].includes(v)) return v;
  if (ELEMENT_ALIASES[v]) return ELEMENT_ALIASES[v];
  const lower = v.toLowerCase();
  if (['metal', 'wood', 'water', 'fire', 'earth'].includes(lower)) return lower;
  return null;
}

export function normalizeSeasonInput(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const s of value) {
    const v = String(s).trim();
    if (SEASONS.includes(v) && !out.includes(v)) out.push(v);
  }
  return SEASONS.filter((s) => out.includes(s));
}

export function normalizeStatusInput(value, fallback = '可用') {
  return STATUSES.includes(value) ? value : fallback;
}

export function calcFallbackElement(dateStr) {
  const diff = diffDays(dateStr, FALLBACK_ANCHOR);
  const idx = ((diff % FALLBACK_CYCLE.length) + FALLBACK_CYCLE.length) % FALLBACK_CYCLE.length;
  return FALLBACK_CYCLE[idx];
}

export function createElementService(db, staticConfig) {
  const { categories, colors: colorsConfig, rules: rulesConfig, officialDateMap } = staticConfig;
  const levelMetas = rulesConfig.levels;
  const levelMetaByKey = Object.fromEntries(levelMetas.map((l) => [l.key, l]));
  const levelOrder = levelMetas.map((l) => l.key);

  function normalizeBodyPart(value) {
    if (typeof value !== 'string') return null;
    const v = value.trim();
    if (categories.body_parts[v]) return v;
    for (const [code, info] of Object.entries(categories.body_parts)) {
      if (info.name === v) return code;
    }
    return null;
  }

  function normalizeGroup(value) {
    if (typeof value !== 'string') return null;
    const v = value.trim();
    if (categories.groups[v]) return v;
    for (const [code, info] of Object.entries(categories.groups)) {
      if (info.name === v) return code;
    }
    for (const [sub, info] of Object.entries(categories.sub_categories)) {
      if (sub === v) return info.group;
    }
    return null;
  }

  function normalizeThickness(value) {
    return categories.thicknesses.includes(value) ? value : null;
  }

  function getColorConfigs() {
    const rows = db.prepare('SELECT * FROM element_colors ORDER BY sort ASC').all();
    return rows.map((row) => {
      const theme = colorsConfig.elements[row.element] || {};
      return {
        element: row.element,
        element_name: row.element_name,
        colors: JSON.parse(row.colors),
        key_colors: JSON.parse(row.key_colors),
        palette: JSON.parse(row.palette),
        color: theme.color || '#7A756B',
        soft: theme.soft || '#EFEAE0',
        ink: theme.ink || '#4B463D',
        order: row.sort,
      };
    });
  }

  function getColorInfo(element) {
    return getColorConfigs().find((c) => c.element === element) || null;
  }

  function getColorLookup() {
    const configs = getColorConfigs();
    const byName = {};
    const byElement = {};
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
    const rows = db.prepare('SELECT * FROM element_rules ORDER BY sort ASC').all();
    const table = {};
    for (const cfg of getColorConfigs()) {
      table[cfg.element] = Object.fromEntries(levelOrder.map((level) => [level, []]));
    }
    for (const row of rows) {
      if (!table[row.element]) table[row.element] = Object.fromEntries(levelOrder.map((level) => [level, []]));
      if (!table[row.element][row.level]) table[row.element][row.level] = [];
      table[row.element][row.level].push(row.related_element);
    }
    return table;
  }

  function formatRuleRow(row) {
    const colorInfo = getColorInfo(row.related_element);
    const meta = levelMetaByKey[row.level] || {};
    const colorNames = colorInfo?.colors || JSON.parse(row.colors || '[]');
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
      color_items: colorNames.map((name) => ({ name, hex: colorInfo?.palette?.[name] || '#CCCCCC' })),
      description: row.description || '',
      sort: row.sort,
    };
  }

  function listRules() {
    const rows = db.prepare('SELECT * FROM element_rules ORDER BY sort ASC, id ASC').all();
    return rows.map(formatRuleRow);
  }

  function updateRule(id, { related_element, description }) {
    const row = db.prepare('SELECT * FROM element_rules WHERE id = ?').get(Number(id));
    if (!row) return null;
    const rel = normalizeElementInput(related_element ?? row.related_element);
    if (!rel) throw Object.assign(new Error('未知的五行'), { status: 400 });
    const colorInfo = getColorInfo(rel);
    if (!colorInfo) throw Object.assign(new Error('五行颜色配置不存在'), { status: 400 });
    db.prepare('UPDATE element_rules SET related_element = ?, colors = ?, description = ? WHERE id = ?').run(
      rel,
      JSON.stringify(colorInfo.colors),
      description !== undefined ? String(description) : row.description,
      Number(id),
    );
    return formatRuleRow(db.prepare('SELECT * FROM element_rules WHERE id = ?').get(Number(id)));
  }

  function getDailyColorConfig(dayElement) {
    const rows = db.prepare('SELECT * FROM element_rules WHERE element = ? ORDER BY sort ASC, id ASC').all(dayElement);
    const color_rules = Object.fromEntries(levelOrder.map((level) => [level, []]));
    const color_levels = [];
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
        color_items: colorNames.map((name) => ({ name, hex: colorInfo?.palette?.[name] || '#CCCCCC' })),
      });
    }
    return { color_rules, color_levels };
  }

  function levelFor(dayElement, itemElement, ruleTable = null) {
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

  function formatDateRow(row) {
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

  function resolveDate(dateStr) {
    const row = db.prepare('SELECT * FROM element_dates WHERE date = ?').get(dateStr);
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

  function listDateRange(start, end) {
    return eachDate(start, end).map(resolveDate);
  }

  function upsertDate({ date, element, lunar_date }) {
    if (!isValidDate(date)) throw Object.assign(new Error('日期格式应为 YYYY-MM-DD'), { status: 400 });
    const el = normalizeElementInput(element);
    if (!el) throw Object.assign(new Error('五行取值应为 metal、wood、water、fire、earth'), { status: 400 });
    const now = formatDateTime();
    const existing = db.prepare('SELECT * FROM element_dates WHERE date = ?').get(date);
    const lunar = lunar_date !== undefined ? lunar_date : existing?.lunar_date || lunarDateOf(date);
    if (existing) {
      db.prepare('UPDATE element_dates SET weekday = ?, element = ?, lunar_date = ?, source = ?, updated_at = ? WHERE id = ?').run(
        weekdayOf(date),
        el,
        lunar,
        'manual',
        now,
        existing.id,
      );
      return { ...resolveDate(date), created: false };
    }
    const result = db
      .prepare('INSERT INTO element_dates (date, weekday, element, lunar_date, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(date, weekdayOf(date), el, lunar, 'manual', now, now);
    return { ...resolveDate(date), id: Number(result.lastInsertRowid), created: true };
  }

  function updateDateById(id, { element, lunar_date }) {
    const row = db.prepare('SELECT * FROM element_dates WHERE id = ?').get(Number(id));
    if (!row) throw Object.assign(new Error('日期五行记录不存在'), { status: 404 });
    const el = normalizeElementInput(element ?? row.element);
    if (!el) throw Object.assign(new Error('五行取值应为 metal、wood、water、fire、earth'), { status: 400 });
    const lunar = lunar_date !== undefined ? lunar_date : row.lunar_date;
    db.prepare('UPDATE element_dates SET weekday = ?, element = ?, lunar_date = ?, source = ?, updated_at = ? WHERE id = ?').run(
      weekdayOf(row.date),
      el,
      lunar,
      'manual',
      formatDateTime(),
      Number(id),
    );
    return formatDateRow(db.prepare('SELECT * FROM element_dates WHERE id = ?').get(Number(id)));
  }

  function resetDate(id) {
    const row = db.prepare('SELECT * FROM element_dates WHERE id = ?').get(Number(id));
    if (!row) throw Object.assign(new Error('日期五行记录不存在'), { status: 404 });
    const official = officialDateMap[row.date];
    if (official) {
      db.prepare('UPDATE element_dates SET weekday = ?, element = ?, lunar_date = ?, source = ?, updated_at = ? WHERE id = ?').run(
        weekdayOf(row.date),
        official.element,
        lunarDateOf(row.date),
        'official',
        formatDateTime(),
        Number(id),
      );
      return { action: 'restored_official', entry: resolveDate(row.date) };
    }
    db.prepare('DELETE FROM element_dates WHERE id = ?').run(Number(id));
    return { action: 'removed_override', entry: resolveDate(row.date) };
  }

  function getLearnedElementForColor(colorName) {
    const row = db.prepare("SELECT rule_value FROM learned_rules WHERE rule_type = 'color_element' AND rule_key = ?").get(colorName);
    return row ? normalizeElementInput(row.rule_value) : null;
  }

  function setLearnedColorElement(colorName, element) {
    db.prepare(
      `INSERT INTO learned_rules (rule_type, rule_key, rule_value, updated_at) VALUES ('color_element', ?, ?, ?)
       ON CONFLICT(rule_type, rule_key) DO UPDATE SET rule_value = excluded.rule_value, updated_at = excluded.updated_at`,
    ).run(colorName, element, formatDateTime());
  }

  function getConfigResponse() {
    const lookup = getColorLookup();
    const themes = {};
    for (const cfg of lookup.configs) {
      themes[cfg.element] = {
        element_name: cfg.element_name,
        color: cfg.color,
        soft: cfg.soft,
        ink: cfg.ink,
        order: cfg.order,
      };
    }
    const categoriesByGroup = Object.fromEntries(categories.group_order.map((g) => [g, []]));
    for (const sub of categories.sub_category_order) {
      const info = categories.sub_categories[sub];
      if (info && categoriesByGroup[info.group]) categoriesByGroup[info.group].push(sub);
    }
    return {
      elements: themes,
      element_order: lookup.configs.map((c) => c.element),
      element_colors: Object.fromEntries(
        lookup.configs.map((c) => [
          c.element,
          {
            element_name: c.element_name,
            colors: c.colors,
            key_colors: c.key_colors,
            color_items: c.colors.map((name) => ({ name, hex: c.palette[name] || '#CCCCCC' })),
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

  return {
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
}

export { addDays, eachDate };
