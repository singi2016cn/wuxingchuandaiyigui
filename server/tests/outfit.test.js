import test from 'node:test';
import assert from 'node:assert/strict';
import { gapToTempScore, itemTempScore, outfitTempScore } from '../lib/outfit.js';
import { calcFallbackElement } from '../lib/elementService.js';
import { loadStaticConfig } from '../lib/config.js';

test('温度评分档位：完全适合 100 / 接近 70 / 偏薄偏厚 40 / 明显不适合 0', () => {
  assert.equal(gapToTempScore(0), 100);
  assert.equal(gapToTempScore(-3), 100);
  assert.equal(gapToTempScore(1), 70);
  assert.equal(gapToTempScore(5), 70);
  assert.equal(gapToTempScore(6), 40);
  assert.equal(gapToTempScore(11), 40);
  assert.equal(gapToTempScore(12), 0);
  assert.equal(gapToTempScore(30), 0);
});

test('单品温度评分：3—16℃ 时，8—18℃ 针织开衫为接近适合（70），20—32℃ 短袖为 0', () => {
  const weather = { low_temp: 3, high_temp: 16 };
  assert.equal(itemTempScore({ temperature_min: 8, temperature_max: 18 }, weather), 70);
  assert.equal(itemTempScore({ temperature_min: 0, temperature_max: 20 }, weather), 100);
  assert.equal(itemTempScore({ temperature_min: 20, temperature_max: 32 }, weather), 0);
  assert.equal(itemTempScore({ temperature_min: 5, temperature_max: 16 }, weather), 70);
});

test('整套温度评分：核心单品温度区间并集计算，不因单件短板误判', () => {
  const weather = { low_temp: 3, high_temp: 16 };
  const core = [
    { temperature_min: 5, temperature_max: 16 }, // 毛衣
    { temperature_min: 5, temperature_max: 24 }, // 牛仔裤
    { temperature_min: -2, temperature_max: 12 }, // 大衣
  ];
  assert.equal(outfitTempScore(core, weather), 100);
  const summer = [{ temperature_min: 20, temperature_max: 32 }];
  assert.equal(outfitTempScore(summer, weather), 0);
});

test('日期五行兜底推算：与官方日期表（2026-12-21 ~ 2027-01-03）一致', () => {
  const official = loadStaticConfig().officialDates;
  assert.equal(official.length, 14);
  for (const row of official) {
    assert.equal(calcFallbackElement(row.date), row.element, `${row.date} 推算结果应与官方表一致`);
  }
});

test('日期五行兜底推算：以 2026-12-21 为火日锚点做 12 日循环', () => {
  const cycle = ['fire', 'fire', 'earth', 'metal', 'metal', 'earth', 'water', 'water', 'earth', 'wood', 'wood', 'earth'];
  const start = Date.UTC(2026, 11, 21);
  for (let i = 0; i < 36; i += 1) {
    const d = new Date(start + i * 86400000).toISOString().slice(0, 10);
    assert.equal(calcFallbackElement(d), cycle[i % 12], d);
  }
});

test('颜色与五行映射规则（后台配置）：关键颜色归类正确', () => {
  const { colorElement } = loadStaticConfig();
  const expectMap = {
    metal: ['白色', '纯白', '米白', '乳白', '杏色', '银色', '浅金', '灰白色'],
    wood: ['青色', '绿色', '翠色', '浅绿', '豆绿', '薄荷绿', '墨绿', '橄榄绿'],
    water: ['黑色', '深灰', '炭灰', '蓝色', '藏蓝', '深蓝', '牛仔蓝', '浅蓝色'],
    fire: ['红色', '酒红', '粉色', '浅粉', '橙色', '橘色', '紫色', '淡紫', '玫红', '花色'],
    earth: ['黄色', '姜黄', '咖色', '棕色', '卡其色', '褐色', '驼色', '焦糖色'],
  };
  for (const [element, names] of Object.entries(expectMap)) {
    for (const name of names) {
      assert.equal(colorElement[name], element, `${name} 应归为 ${element}`);
    }
  }
});

test('每日五行颜色等级规则（后台配置）：五天干顺序符合需求', () => {
  const expected = {
    water: { best: ['wood'], secondary: ['water'], peace: ['earth'], consume: ['metal'], avoid: ['fire'] },
    earth: { best: ['metal'], secondary: ['earth'], peace: ['wood'], consume: ['fire'], avoid: ['water'] },
    wood: { best: ['fire'], secondary: ['wood'], peace: ['metal'], consume: ['water'], avoid: ['earth'] },
    fire: { best: ['earth'], secondary: ['fire'], peace: ['water'], consume: ['wood'], avoid: ['metal'] },
    metal: { best: ['water'], secondary: ['metal'], peace: ['fire'], consume: ['earth'], avoid: ['wood'] },
  };
  assert.deepEqual(loadStaticConfig().rules.rules, expected);
});
