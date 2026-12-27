import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_USER_ID } from './config.js';
import { formatDateTime, weekdayOf, lunarDateOf } from './time.js';
import { buildPreviewUrl, luminance, shade } from './garmentSvg.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '桂林',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS clothing (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  sub_category TEXT NOT NULL,
  body_part TEXT NOT NULL,
  main_color TEXT NOT NULL,
  secondary_colors TEXT NOT NULL DEFAULT '[]',
  element TEXT NOT NULL,
  material TEXT NOT NULL DEFAULT '',
  thickness TEXT NOT NULL DEFAULT '中等',
  temperature_min INTEGER NOT NULL DEFAULT 10,
  temperature_max INTEGER NOT NULL DEFAULT 22,
  season TEXT NOT NULL DEFAULT '[]',
  tags TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT '可用',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_clothing_user ON clothing(user_id);

CREATE TABLE IF NOT EXISTS element_dates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL UNIQUE,
  weekday TEXT NOT NULL,
  element TEXT NOT NULL,
  lunar_date TEXT,
  source TEXT NOT NULL DEFAULT 'official',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS element_colors (
  element TEXT PRIMARY KEY,
  element_name TEXT NOT NULL,
  colors TEXT NOT NULL,
  key_colors TEXT NOT NULL,
  palette TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS element_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  element TEXT NOT NULL,
  level TEXT NOT NULL,
  related_element TEXT NOT NULL,
  colors TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  UNIQUE(element, level)
);

CREATE TABLE IF NOT EXISTS outfit_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '桂林',
  outfit_json TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  weather_json TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, date, city)
);

CREATE TABLE IF NOT EXISTS weather_manual (
  city TEXT NOT NULL,
  date TEXT NOT NULL,
  low_temp INTEGER NOT NULL,
  high_temp INTEGER NOT NULL,
  weather_text TEXT NOT NULL DEFAULT '',
  wind TEXT NOT NULL DEFAULT '',
  humidity INTEGER,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (city, date)
);

CREATE TABLE IF NOT EXISTS weather_cache (
  city TEXT NOT NULL,
  date TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY (city, date)
);

CREATE TABLE IF NOT EXISTS recognition_drafts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  image_url TEXT NOT NULL,
  original_filename TEXT NOT NULL DEFAULT '',
  result_json TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'color',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recognition_corrections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  draft_id TEXT,
  user_id TEXT NOT NULL,
  field_name TEXT NOT NULL,
  suggested_value TEXT,
  corrected_value TEXT,
  filename TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS learned_rules (
  rule_type TEXT NOT NULL,
  rule_key TEXT NOT NULL,
  rule_value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (rule_type, rule_key)
);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

function getMeta(db, key) {
  return db.prepare('SELECT value FROM app_meta WHERE key = ?').get(key)?.value ?? null;
}

function setMeta(db, key, value) {
  db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
}

function seed(db, staticConfig) {
  const now = formatDateTime();
  db.prepare(
    `INSERT OR IGNORE INTO users (id, nickname, city, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
  ).run(DEFAULT_USER_ID, '小五', '桂林', now, now);

  const colorsCount = db.prepare('SELECT COUNT(*) AS n FROM element_colors').get().n;
  if (colorsCount === 0) {
    const insertColor = db.prepare(
      `INSERT INTO element_colors (element, element_name, colors, key_colors, palette, sort, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    staticConfig.colors.order.forEach((element, index) => {
      const info = staticConfig.colors.elements[element];
      insertColor.run(element, info.element_name, JSON.stringify(info.colors), JSON.stringify(info.key_colors), JSON.stringify(info.palette), index, now);
    });
  }

  const rulesCount = db.prepare('SELECT COUNT(*) AS n FROM element_rules').get().n;
  if (rulesCount === 0) {
    const insertRule = db.prepare(
      `INSERT OR IGNORE INTO element_rules (element, level, related_element, colors, description, sort) VALUES (?, ?, ?, ?, ?, ?)`,
    );
    let sort = 0;
    for (const dayElement of staticConfig.colors.order) {
      const dayRules = staticConfig.rules.rules[dayElement];
      for (const levelInfo of staticConfig.rules.levels) {
        const related = dayRules?.[levelInfo.key]?.[0];
        if (!related) continue;
        const relatedInfo = staticConfig.colors.elements[related];
        insertRule.run(
          dayElement,
          levelInfo.key,
          related,
          JSON.stringify(relatedInfo.colors),
          `${levelInfo.name} · ${levelInfo.meaning}`,
          sort++,
        );
      }
    }
  }

  const seedDate = db.prepare(
    `INSERT OR IGNORE INTO element_dates (date, weekday, element, lunar_date, source, created_at, updated_at) VALUES (?, ?, ?, ?, 'official', ?, ?)`,
  );
  for (const entry of staticConfig.officialDates) {
    seedDate.run(entry.date, weekdayOf(entry.date), entry.element, lunarDateOf(entry.date), now, now);
  }

  if (getMeta(db, 'demo_seeded') !== '1' && db.prepare('SELECT COUNT(*) AS n FROM clothing').get().n === 0) {
    seedDemoWardrobe(db, staticConfig);
    setMeta(db, 'demo_seeded', '1');
  }
}

export function buildDemoItemRow(item, staticConfig, now) {
  const sub = staticConfig.categories.sub_categories[item.sub_category];
  const colorHex = staticConfig.paletteByName[item.main_color] || '#EFE7D7';
  let accentHex = '#C9B79A';
  if (item.secondary_colors?.length) {
    accentHex = staticConfig.paletteByName[item.secondary_colors[0]] || accentHex;
    if (accentHex === colorHex) accentHex = luminance(colorHex) > 0.6 ? shade(colorHex, -0.3) : shade(colorHex, 0.3);
  }
  return {
    id: item.id,
    user_id: DEFAULT_USER_ID,
    image_url: buildPreviewUrl({ preview: sub?.preview || 'tshirt', color: colorHex, accent: accentHex }),
    name: item.name,
    category: item.category,
    sub_category: item.sub_category,
    body_part: item.body_part,
    main_color: item.main_color,
    secondary_colors: JSON.stringify(item.secondary_colors || []),
    element: item.element,
    material: item.material || sub?.material || '',
    thickness: item.thickness || sub?.thickness || '中等',
    temperature_min: item.temperature_min,
    temperature_max: item.temperature_max,
    season: JSON.stringify(item.season || []),
    tags: JSON.stringify(item.tags || []),
    status: item.status || '可用',
    created_at: now,
    updated_at: now,
  };
}

export function seedDemoWardrobe(db, staticConfig) {
  const now = formatDateTime();
  const insert = db.prepare(`
    INSERT OR IGNORE INTO clothing
      (id, user_id, image_url, name, category, sub_category, body_part, main_color, secondary_colors, element, material, thickness, temperature_min, temperature_max, season, tags, status, created_at, updated_at)
    VALUES
      (@id, @user_id, @image_url, @name, @category, @sub_category, @body_part, @main_color, @secondary_colors, @element, @material, @thickness, @temperature_min, @temperature_max, @season, @tags, @status, @created_at, @updated_at)
  `);
  let inserted = 0;
  db.exec('BEGIN');
  try {
    for (const item of staticConfig.demoWardrobe) {
      const row = buildDemoItemRow(item, staticConfig, now);
      const result = insert.run(row);
      inserted += Number(result.changes || 0);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return inserted;
}

export function createDatabase(dataDir, staticConfig) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'app.db'));
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  seed(db, staticConfig);
  return db;
}

export { getMeta, setMeta, seedDemoWardrobe as seedDemo };
