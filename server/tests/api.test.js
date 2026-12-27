import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { createApp } from '../app.js';

// ---------- 测试辅助 ----------

async function withServer(fn) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wx-api-'));
  const { app, db } = createApp({ dataDir, staticDir: null });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    return await fn({ base, db, dataDir });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try {
      db.close();
    } catch {
      /* ignore */
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

async function api(base, method, pathname, body) {
  const res = await fetch(base + pathname, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${pathname} -> ${res.status} ${JSON.stringify(data)}`);
  return data;
}

async function makeJpeg(filename, svg) {
  const filePath = path.join(os.tmpdir(), `wx-test-${Date.now()}-${Math.random().toString(36).slice(2)}-${filename}`);
  await sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toFile(filePath);
  const buffer = fs.readFileSync(filePath);
  fs.rmSync(filePath, { force: true });
  return buffer;
}

function garmentSvg(fill) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500">
    <rect width="400" height="500" fill="#f7f5f0"/>
    <path d="M140 60 L190 50 L200 90 L210 50 L260 60 L300 140 L270 160 L260 120 L260 440 L140 440 L140 120 L130 160 L100 140 Z" fill="${fill}" stroke="#d9cfbb" stroke-width="4"/>
    <rect x="190" y="90" width="20" height="350" fill="${fill}"/>
  </svg>`;
}

async function recognize(base, filename, buffer, query = '') {
  const form = new FormData();
  form.append('image', new Blob([buffer], { type: 'image/jpeg' }), filename);
  const res = await fetch(`${base}/api/clothing/recognize${query}`, { method: 'POST', body: form });
  const data = await res.json();
  if (!res.ok) throw new Error(`recognize -> ${res.status} ${JSON.stringify(data)}`);
  return data;
}

const CITY = encodeURIComponent('桂林');

async function setManualWeather(base, date) {
  return api(base, 'PUT', '/api/weather/manual', {
    city: '桂林',
    date,
    low_temp: 3,
    high_temp: 16,
    weather_text: '多云',
    wind: '西南风2级',
    humidity: 60,
  });
}

async function getDaily(base, date) {
  return api(base, 'GET', `/api/outfit/daily?date=${date}&city=${CITY}`);
}

// ---------- 验收 1：上传米白针织开衫 ----------

test('验收1：上传米白针织开衫，识别为 针织开衫 / 上衣 / 米白 / 金', async () => {
  await withServer(async ({ base }) => {
    const buffer = await makeJpeg('米白针织开衫.jpg', garmentSvg('#F2EAD9'));
    const result = await recognize(base, '米白针织开衫.jpg', buffer);
    assert.equal(result.category, '针织开衫');
    assert.equal(result.sub_category, '针织开衫');
    assert.equal(result.category_group, 'top');
    assert.equal(result.body_part, '上衣');
    assert.equal(result.body_part_code, 'top');
    assert.equal(result.main_color, '米白');
    assert.equal(result.element, '金');
    assert.equal(result.element_code, 'metal');
    assert.equal(result.thickness, '中等');
    assert.equal(result.material, '针织');
    assert.equal(result.temperature_min, 8);
    assert.equal(result.temperature_max, 18);
    assert.ok(result.draft_id);
    assert.ok(result.image_url.startsWith('/uploads/'));
    assert.equal(result.needs_review, true);
  });
});

// ---------- 验收 2：识别错误可手动修改并保存 ----------

test('验收2：识别结果可修改后保存，保存的修正会记录并用于后续识别', async () => {
  await withServer(async ({ base }) => {
    const buffer = await makeJpeg('米白针织开衫.jpg', garmentSvg('#F2EAD9'));
    const rec = await recognize(base, '米白针织开衫.jpg', buffer);

    const saved = await api(base, 'POST', '/api/clothing', {
      draft_id: rec.draft_id,
      image_url: rec.image_url,
      name: '我的黑色开衫',
      category: 'top',
      sub_category: '针织开衫',
      body_part: 'top',
      main_color: '黑色',
      secondary_colors: ['白色'],
      element: 'metal', // 用户手动把五行改为金（与黑色默认的水不同），用于学习
      material: '针织',
      thickness: '中等',
      temperature_min: 8,
      temperature_max: 18,
      season: ['春', '秋'],
      tags: ['通勤', '自定义'],
      status: '可用',
    });
    assert.ok(saved.id);
    assert.equal(saved.name, '我的黑色开衫');
    assert.equal(saved.main_color, '黑色');
    assert.equal(saved.secondary_colors[0], '白色');
    assert.equal(saved.element, 'metal');
    assert.equal(saved.element_name, '金');
    assert.ok(saved.corrections_recorded > 0, '应记录人工修正');

    const detail = await api(base, 'GET', `/api/clothing/${saved.id}`);
    assert.equal(detail.name, '我的黑色开衫');
    assert.equal(detail.main_color, '黑色');
    assert.deepEqual(detail.tags, ['通勤', '自定义']);

    const corrections = await api(base, 'GET', '/api/corrections?limit=20');
    const colorFix = corrections.items.find((c) => c.draft_id === rec.draft_id && c.field_name === 'main_color');
    assert.ok(colorFix, '修正记录应包含本次主色修改');
    assert.equal(colorFix.suggested_value, '米白');
    assert.equal(colorFix.corrected_value, '黑色');

    // 用户把「黑色」修正为金，下次识别到黑色（文件名无线索）应沿用学习结果
    const blackBuffer = await makeJpeg('unknown-image.jpg', garmentSvg('#1B1B1F'));
    const rec2 = await recognize(base, 'unknown-image.jpg', blackBuffer);
    assert.equal(rec2.main_color, '黑色');
    assert.equal(rec2.element, '金');
  });
});

test('识别兜底：无品类线索时给默认建议；manual 模式跳过识别直接给默认草稿', async () => {
  await withServer(async ({ base }) => {
    const buffer = await makeJpeg('photo.jpg', garmentSvg('#F2EAD9'));
    const rec = await recognize(base, 'photo.jpg', buffer);
    assert.ok(rec.sub_category);
    assert.ok(rec.body_part);
    assert.ok(rec.main_color);
    assert.ok(rec.element);

    const manual = await recognize(base, 'photo.jpg', buffer, '?mode=manual');
    assert.equal(manual.source, 'manual');
    assert.ok(manual.draft_id);
    assert.ok(manual.temperature_min < manual.temperature_max);
  });
});

test('衣物增删改查：新增 / 修改 / 标记已穿 / 删除', async () => {
  await withServer(async ({ base }) => {
    const created = await api(base, 'POST', '/api/clothing', {
      name: '测试绿色卫衣',
      category: 'top',
      sub_category: '卫衣',
      body_part: 'top',
      main_color: '绿色',
      secondary_colors: [],
      element: 'wood',
      material: '棉',
      thickness: '中等',
      temperature_min: 8,
      temperature_max: 20,
      season: ['春', '秋'],
      tags: ['休闲'],
      status: '可用',
      image_url: '',
    });
    assert.ok(created.id);

    const updated = await api(base, 'PUT', `/api/clothing/${created.id}`, { name: '改名绿色卫衣', status: '已穿' });
    assert.equal(updated.name, '改名绿色卫衣');
    assert.equal(updated.status, '已穿');

    const worn = await api(base, 'GET', '/api/clothing?status=' + encodeURIComponent('已穿'));
    assert.ok(worn.items.some((i) => i.id === created.id));

    await api(base, 'DELETE', `/api/clothing/${created.id}`);
    const list = await api(base, 'GET', '/api/clothing?q=' + encodeURIComponent('改名绿色卫衣'));
    assert.equal(list.total, 0);
  });
});

// ---------- 验收 3：衣柜按五行筛选 ----------

test('验收3：衣柜可以按金、木、水、火、土筛选，也支持部位/颜色/品类/季节/温度/搜索', async () => {
  await withServer(async ({ base }) => {
    const all = await api(base, 'GET', '/api/clothing');
    assert.ok(all.total >= 14, '示例衣柜应已载入');

    for (const element of ['metal', 'wood', 'water', 'fire', 'earth']) {
      const res = await api(base, 'GET', `/api/clothing?element=${element}`);
      assert.ok(res.total > 0, `${element} 应至少有 1 件`);
      assert.ok(res.items.every((i) => i.element === element), `${element} 筛选结果应全部属于该类`);
    }
    // 中文五行参数也兼容
    const metalCn = await api(base, 'GET', '/api/clothing?element=' + encodeURIComponent('金'));
    assert.ok(metalCn.items.every((i) => i.element === 'metal'));

    const tops = await api(base, 'GET', '/api/clothing?body_part=top');
    assert.ok(tops.items.every((i) => i.body_part === 'top'));
    const woodTops = await api(base, 'GET', '/api/clothing?element=wood&body_part=top');
    assert.ok(woodTops.items.every((i) => i.element === 'wood' && i.body_part === 'top'));

    const knits = await api(base, 'GET', '/api/clothing?q=' + encodeURIComponent('针织'));
    assert.ok(knits.items.length >= 3);
    assert.ok(knits.items.some((i) => i.sub_category === '针织开衫'));

    const winter = await api(base, 'GET', '/api/clothing?season=' + encodeURIComponent('冬'));
    assert.ok(winter.items.every((i) => i.season.includes('冬')));
    const warm = await api(base, 'GET', '/api/clothing?temp=30');
    assert.ok(warm.items.every((i) => i.temperature_min <= 30 && i.temperature_max >= 30));

    const stats = await api(base, 'GET', '/api/clothing/stats');
    assert.ok(stats.by_body_part.top >= 4);
    assert.ok(stats.by_element.metal >= 2);
  });
});

// ---------- 验收 4 / 5 / 8 / 9：2026-12-28 水日、温度筛选、推荐理由、替代方案 ----------

test('验收4：2026-12-28 为水日，颜色规则为 木贵人 / 水次吉 / 土和平 / 金消耗 / 火不宜', async () => {
  await withServer(async ({ base }) => {
    const dates = await api(base, 'GET', '/api/element-date?start_date=2026-12-21&end_date=2027-01-03');
    assert.equal(dates.items.length, 14);
    const d1228 = dates.items.find((d) => d.date === '2026-12-28');
    assert.equal(d1228.element, 'water');
    assert.equal(d1228.element_name, '水');
    assert.equal(d1228.weekday, '周一');
    assert.equal(d1228.source, 'official');
    assert.equal(dates.items.find((d) => d.date === '2026-12-21').element, 'fire');
    assert.equal(dates.items.find((d) => d.date === '2027-01-03').element, 'fire');

    const config = await api(base, 'GET', '/api/config');
    const expectMap = {
      米白: 'metal',
      杏色: 'metal',
      浅蓝色: 'water',
      牛仔蓝: 'water',
      黑色: 'water',
      浅粉: 'fire',
      淡紫: 'fire',
      橙色: 'fire',
      红色: 'fire',
      咖色: 'earth',
      棕色: 'earth',
      卡其色: 'earth',
      驼色: 'earth',
      绿色: 'wood',
      青色: 'wood',
    };
    for (const [name, el] of Object.entries(expectMap)) {
      assert.equal(config.colors_by_name[name]?.element, el, `${name} 应映射到 ${el}`);
    }

    await setManualWeather(base, '2026-12-28');
    const daily = await getDaily(base, '2026-12-28');
    assert.equal(daily.element, 'water');
    assert.equal(daily.element_name, '水');
    assert.equal(daily.weekday, '周一');
    assert.equal(daily.element_source, 'official');
    assert.deepEqual(daily.color_rules, {
      best: ['wood'],
      secondary: ['water'],
      peace: ['earth'],
      consume: ['metal'],
      avoid: ['fire'],
    });
    assert.equal(daily.weather.low_temp, 3);
    assert.equal(daily.weather.high_temp, 16);
    assert.equal(daily.weather.city, '桂林');
  });
});

test('验收5+8：桂林 3—16℃ 不推荐过薄短袖作为外层，每套方案有分数与推荐理由', async () => {
  await withServer(async ({ base }) => {
    // 往衣柜里放一件夏季短袖，验证算法不会在低温天选它
    await api(base, 'POST', '/api/clothing', {
      name: '白色短袖T恤',
      category: 'top',
      sub_category: 'T恤',
      body_part: 'top',
      main_color: '白色',
      secondary_colors: [],
      element: 'metal',
      material: '棉',
      thickness: '薄',
      temperature_min: 20,
      temperature_max: 32,
      season: ['夏'],
      tags: ['休闲'],
      status: '可用',
      image_url: '',
    });
    await setManualWeather(base, '2026-12-28');
    const daily = await getDaily(base, '2026-12-28');

    assert.equal(daily.outfits.length, 3, '每天至少生成三种方案');
    for (const outfit of daily.outfits) {
      assert.ok(Number.isFinite(outfit.score));
      assert.ok(outfit.items.length >= 2, '每套方案应包含多件单品');
      assert.ok(typeof outfit.reason === 'string' && outfit.reason.length >= 20, '每套方案必须给出推荐理由');
      assert.match(outfit.reason, /水日/);
      assert.match(outfit.reason, /贵人色/);
      assert.ok(outfit.color_score > 0 && outfit.color_score <= 100);
      assert.ok(outfit.temperature_score > 0 && outfit.temperature_score <= 100);
      const expected = outfit.color_score * 0.7 + outfit.temperature_score * 0.3;
      assert.ok(Math.abs(outfit.score - expected) <= 1, `最终得分应为 颜色分×0.7 + 温度分×0.3（${outfit.score} vs ${expected.toFixed(1)}）`);

      for (const item of outfit.items) {
        assert.equal(item.clothing.sub_category === 'T恤', false, '3—16℃ 不应推荐薄短袖 T恤');
        if (item.slot === 'outerwear') {
          assert.notEqual(item.clothing.thickness, '薄', '外层不应是薄款');
          assert.ok(item.clothing.temperature_min <= 8, '外套应能应对 3℃ 低温');
        }
      }
      assert.ok(outfit.items.some((i) => ['top', 'dress'].includes(i.slot)), '每套应有上衣或连衣裙');
      assert.ok(outfit.items.some((i) => i.slot === 'outerwear'), '低温天方案应包含外套');
    }
    // 方案一应包含贵人色（木）主单品
    const first = daily.outfits[0];
    assert.ok(
      first.items.some((i) => i.clothing.element === 'wood' && ['top', 'outerwear', 'dress'].includes(i.slot)),
      '方案一应以贵人色上衣或外套为主',
    );
    assert.ok(daily.missing_parts.length === 0, '示例衣柜齐全时不应提示缺件');

    const records = await api(base, 'GET', '/api/outfit/records?limit=5');
    assert.ok(records.items.length >= 1, '生成穿搭后应写入穿搭记录');
  });
});

// ---------- 验收 6 / 9：缺少贵人色上衣时提示并给出替代方案 ----------

test('验收6+9：缺少绿色上衣时提示贵人色上衣，并用黑/蓝等现有衣物生成替代方案', async () => {
  await withServer(async ({ base }) => {
    // 停用唯一的绿色上衣（墨绿羊毛毛衣），衣柜里只剩绿色配饰与包
    await api(base, 'PUT', '/api/clothing/clothing_002', { status: '停用' });
    await setManualWeather(base, '2026-12-28');
    const daily = await getDaily(base, '2026-12-28');

    assert.equal(daily.element, 'water');
    assert.ok(
      daily.missing_parts.some((p) => p.includes('贵人色上衣') && p.includes('绿色')),
      `应提示缺少贵人色上衣（绿色），实际：${JSON.stringify(daily.missing_parts)}`,
    );
    assert.ok(daily.outfits.length >= 2, '没有理想单品时仍应生成现有衣物替代方案');
    for (const outfit of daily.outfits) {
      assert.ok(outfit.reason.length >= 20, '替代方案同样必须说明推荐理由');
      assert.ok(outfit.items.length >= 2, '替代方案应使用现有衣物');
      assert.ok(!outfit.reason.includes('必须购买'), '第一版不提示必须购买');
      const main = outfit.items.find((i) => ['top', 'dress'].includes(i.slot));
      assert.ok(main, '替代方案应有上衣或连衣裙');
      assert.notEqual(main.clothing.element, 'wood', '绿色上衣已停用，主上衣不应再出现木系上衣');
      assert.ok(['water', 'metal', 'earth', 'fire'].includes(main.clothing.element));
    }
    // 至少有一套用次吉色（水：黑/蓝）下装、鞋或内搭做替代，且方案中有说明替代逻辑
    assert.ok(
      daily.outfits.some((o) =>
        o.items.some((i) => i.clothing.element === 'water' && ['bottom', 'shoes', 'bag', 'inner'].includes(i.slot)),
      ),
      '应给出黑色/蓝色等次吉色单品替代方案',
    );
    assert.ok(
      daily.outfits.some(
        (o) => o.reason.includes('替代') || o.reason.includes('现有衣柜') || o.reason.includes('暂缺绿色'),
      ),
      '替代方案应说明替代逻辑',
    );
    assert.ok(daily.outfits.every((o) => o.reason.includes('绿色')), '推荐理由应提示贵人色为绿色系');
  });
});

// ---------- 验收 7：管理员可手动修改日期五行 ----------

test('验收7：官方五行可手动覆盖、恢复；表外日期可新增覆盖；无覆盖日期用推算兜底', async () => {
  await withServer(async ({ base }) => {
    const dates = await api(base, 'GET', '/api/element-date?start_date=2026-12-21&end_date=2027-01-03');
    const row = dates.items.find((d) => d.date === '2026-12-28');
    assert.equal(row.element, 'water');
    assert.equal(row.source, 'official');
    const rowId = row.id;

    // 1. 覆盖官方日期：水 -> 火
    const updated = await api(base, 'PUT', `/api/element-date/${rowId}`, { element: 'fire' });
    assert.equal(updated.item ? updated.item.element : updated.element, 'fire');

    await setManualWeather(base, '2026-12-28');
    const dailyFire = await getDaily(base, '2026-12-28');
    assert.equal(dailyFire.element, 'fire');
    assert.equal(dailyFire.element_source, 'manual');
    assert.deepEqual(dailyFire.color_rules.best, ['earth']);
    assert.deepEqual(dailyFire.color_rules.avoid, ['metal']);
    assert.ok(dailyFire.outfits[0].reason.includes('火日'));

    // 2. 恢复为官方数据
    await api(base, 'DELETE', `/api/element-date/${rowId}`);
    const dailyBack = await getDaily(base, '2026-12-28');
    assert.equal(dailyBack.element, 'water');
    assert.equal(dailyBack.element_source, 'official');

    // 3. 新增官方表外的日期覆盖
    const created = await api(base, 'POST', '/api/element-date', {
      date: '2027-01-10',
      element: 'metal',
      note: '管理员手动覆盖',
    });
    assert.ok(created.created, '表外日期应新增记录');
    await setManualWeather(base, '2027-01-10');
    const dailyAdded = await getDaily(base, '2027-01-10');
    assert.equal(dailyAdded.element, 'metal');
    assert.equal(dailyAdded.element_source, 'manual');

    // 4. 既不在官方表也无手动覆盖的日期：推算兜底
    await setManualWeather(base, '2027-02-01');
    const dailyCalc = await getDaily(base, '2027-02-01');
    assert.equal(dailyCalc.element_source, 'calculated');
    assert.ok(['metal', 'wood', 'water', 'fire', 'earth'].includes(dailyCalc.element));
    assert.ok(dailyCalc.outfits.length === 3);
  });
});

test('日期五行接口参数校验', async () => {
  await withServer(async ({ base }) => {
    const bad = await fetch(`${base}/api/element-date?start_date=2026-13-40&end_date=2027-01-01`);
    assert.equal(bad.status, 400);
    const badPost = await fetch(`${base}/api/element-date`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: 'not-a-date', element: 'water' }),
    });
    assert.equal(badPost.status, 400);
  });
});

// ---------- 空衣柜 / 停用状态 ----------

test('空衣柜：不报错，只提示缺少部位', async () => {
  await withServer(async ({ base }) => {
    await api(base, 'DELETE', '/api/clothing');
    await setManualWeather(base, '2026-12-28');
    const daily = await getDaily(base, '2026-12-28');
    assert.equal(daily.outfits.length, 0);
    assert.ok(daily.missing_parts.includes('上衣'));
    assert.ok(daily.missing_parts.includes('下装'));
    assert.ok(!daily.missing_parts.some((p) => p.includes('贵人色')), '空衣柜只提示部位，不提示颜色');
  });
});

test('天气：手动填写优先于自动获取，可清除', async () => {
  await withServer(async ({ base }) => {
    const saved = await api(base, 'PUT', '/api/weather/manual', {
      city: '桂林',
      date: '2026-12-28',
      low_temp: 3,
      high_temp: 16,
      weather_text: '多云',
      wind: '西南风2级',
      humidity: 60,
    });
    assert.equal(saved.weather.low_temp, 3);
    const got = await api(base, 'GET', `/api/weather?city=${CITY}&date=2026-12-28`);
    assert.equal(got.source, 'manual');
    assert.equal(got.weather.low_temp, 3);
    assert.equal(got.weather.high_temp, 16);
    const cleared = await api(base, 'DELETE', `/api/weather/manual?city=${CITY}&date=2026-12-28`);
    assert.equal(cleared.ok, true);
  });
});
