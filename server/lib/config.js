import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CONFIG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../config');

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, name), 'utf8'));
}

let cached = null;

export function loadStaticConfig() {
  if (cached) return cached;
  const colors = readJson('colors.json');
  const rules = readJson('daily-rules.json');
  const categories = readJson('categories.json');
  const officialDates = readJson('element-dates.json');
  const demoWardrobe = readJson('demo-wardrobe.json');

  const paletteByName = {};
  const colorElement = {};
  for (const [element, info] of Object.entries(colors.elements)) {
    for (const name of info.colors) {
      paletteByName[name] = info.palette[name] || '#CCCCCC';
      colorElement[name] = element;
    }
  }

  cached = {
    colors,
    rules,
    categories,
    officialDates,
    demoWardrobe,
    officialDateMap: Object.fromEntries(officialDates.map((d) => [d.date, d])),
    paletteByName,
    colorElement,
  };
  return cached;
}

export const DEFAULT_USER_ID = 'user_001';
