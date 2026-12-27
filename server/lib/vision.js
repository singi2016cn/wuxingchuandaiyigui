const ELEMENTS = ['metal', 'wood', 'water', 'fire', 'earth'];

export function visionConfig() {
  const base = (process.env.VISION_API_BASE || '').replace(/\/+$/, '');
  const key = process.env.VISION_API_KEY || '';
  const model = process.env.VISION_MODEL || '';
  if (!base || !key || !model) return null;
  return { base, key, model };
}

function extractJson(text) {
  if (!text) return null;
  const cleaned = String(text).replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizeVisionOutput(raw, { lookup, staticConfig, elementService }) {
  if (!raw || typeof raw !== 'object') return null;
  const { categories } = staticConfig;
  const pick = (...keys) => {
    for (const k of keys) {
      if (raw[k] !== undefined && raw[k] !== null && raw[k] !== '') return raw[k];
    }
    return undefined;
  };

  const out = {};
  const subRaw = pick('sub_category', 'subCategory', 'category');
  let sub = null;
  if (typeof subRaw === 'string') {
    const v = subRaw.trim();
    if (categories.sub_categories[v]) sub = v;
    else {
      const byName = Object.keys(categories.sub_categories).find((k) => k.toLowerCase() === v.toLowerCase());
      if (byName) sub = byName;
    }
  }
  if (sub) {
    const info = categories.sub_categories[sub];
    out.sub_category = sub;
    out.group = info.group;
    out.body_part = info.body_part;
  }
  const group = elementService.normalizeGroup(pick('category_group', 'group', 'category'));
  if (group) out.group = group;
  const bp = elementService.normalizeBodyPart(pick('body_part', 'bodyPart'));
  if (bp) out.body_part = bp;

  const mainRaw = pick('main_color', 'mainColor', 'color');
  let mainColor = null;
  if (typeof mainRaw === 'string' && lookup.byName[mainRaw.trim()]) mainColor = mainRaw.trim();
  else if (typeof mainRaw === 'string') {
    const found = Object.keys(lookup.byName).find((name) => mainRaw.includes(name) || name.includes(mainRaw.trim()));
    if (found) mainColor = found;
  }
  if (mainColor) out.main_color = mainColor;

  const secRaw = pick('secondary_colors', 'secondaryColors', 'secondary_color');
  if (Array.isArray(secRaw)) {
    out.secondary_colors = secRaw
      .map((c) => (typeof c === 'string' ? c.trim() : ''))
      .filter((c) => c && lookup.byName[c]);
  }

  const material = pick('material');
  if (typeof material === 'string' && material.trim()) out.material = material.trim().slice(0, 12);
  const thickness = pick('thickness');
  const thickNorm = elementService.normalizeThickness(thickness);
  if (thickNorm) out.thickness = thickNorm;

  const tmin = pick('temperature_min', 'temperatureMin', 'temp_min', 'temperature_min_c');
  const tmax = pick('temperature_max', 'temperatureMax', 'temp_max', 'temperature_max_c');
  const tminN = Number(tmin);
  const tmaxN = Number(tmax);
  if (tmin !== undefined && Number.isFinite(tminN)) out.temperature_min = Math.max(-30, Math.min(45, Math.round(tminN)));
  if (tmax !== undefined && Number.isFinite(tmaxN)) out.temperature_max = Math.max(-30, Math.min(45, Math.round(tmaxN)));

  const name = pick('name');
  if (typeof name === 'string' && name.trim()) out.name = name.trim().slice(0, 24);

  if (Array.isArray(raw.season)) out.season = raw.season.filter((s) => categories.seasons.includes(s));
  if (Array.isArray(raw.tags)) out.tags = raw.tags.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim()).slice(0, 6);

  // 五行永远由颜色规则表决定，不直接信任模型输出
  if (out.main_color) out.element = lookup.byName[out.main_color].element;
  else if (typeof pick('element') === 'string') {
    const el = ELEMENTS.includes(pick('element')) ? pick('element') : null;
    if (el) out.element_hint = el;
  }
  return out;
}

export async function recognizeWithVision({ buffer, mime = 'image/jpeg', filename = '', lookup, staticConfig, elementService }) {
  const cfg = visionConfig();
  if (!cfg) return null;
  const { categories } = staticConfig;
  const subs = categories.sub_category_order
    .map((sub) => {
      const info = categories.sub_categories[sub];
      return `${sub}（大类:${info.group}/${categories.groups[info.group]?.name}，部位:${info.body_part}/${categories.body_parts[info.body_part]?.name}）`;
    })
    .join('；');
  const colors = Object.entries(lookup.byElement)
    .map(([el, info]) => `${info.element_name}(${el}): ${info.colors.join('、')}`)
    .join('\n');

  const prompt = `请识别这张衣服图片，并只输出一个 JSON 对象，不要输出 Markdown 或解释。
字段要求：
- sub_category: 必须从以下品类中选择一个：${subs}
- category_group: 上述品类对应的大类代码
- body_part: 上述品类对应的部位代码
- main_color: 必须从下列颜色名称中选择一个最接近的主色
- secondary_colors: 辅色、花纹色、拼接色数组（0-2 个，必须是下列颜色名称）
- material: 材质（如 针织、牛仔、羽绒、毛绒、皮革、棉、羊毛、呢、雪纺、帆布 等）
- thickness: 薄、中等、厚 之一
- temperature_min, temperature_max: 适合穿着的摄氏温度整数范围
- name: 简短中文名称（主色+品类，如 米白针织开衫）
- season: 数组，春/夏/秋/冬
- tags: 2-4 个风格或场景标签
可选颜色（严格使用这些名称）：
${colors}
如果确实无法判断某一字段，可省略该字段。JSON 示例：{"sub_category":"针织开衫","category_group":"outerwear","body_part":"top","main_color":"米白","secondary_colors":["杏色"],"material":"针织","thickness":"中等","temperature_min":8,"temperature_max":18,"name":"米白针织开衫","season":["秋","冬"],"tags":["通勤","温柔叠穿"]}`;

  try {
    const body = {
      model: cfg.model,
      temperature: 0.1,
      max_tokens: 700,
      messages: [
        {
          role: 'system',
          content: '你是专业的服装图像识别助手，只输出合法 JSON，不编造图片中看不到的信息。',
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: `文件名（仅作参考）：${filename || '无'}\n${prompt}` },
            { type: 'image_url', image_url: { url: `data:${mime};base64,${buffer.toString('base64')}` } },
          ],
        },
      ],
    };
    const res = await fetch(`${cfg.base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(Number(process.env.VISION_TIMEOUT_MS || 25000)),
    });
    if (!res.ok) {
      console.warn(`[vision] HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return null;
    }
    const json = await res.json();
    const content = json?.choices?.[0]?.message?.content;
    const text = Array.isArray(content) ? content.map((c) => c.text || '').join('') : content;
    const parsed = extractJson(text);
    return normalizeVisionOutput(parsed, { lookup, staticConfig, elementService });
  } catch (err) {
    console.warn('[vision] 识别失败，回退到本地分析：', err?.message || err);
    return null;
  }
}
