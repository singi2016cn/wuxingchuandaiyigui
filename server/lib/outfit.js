import { formatDateTime } from './time.js';

const SCHEME_META = [
  { key: 'best', name: '贵人色主搭配', label: '方案一' },
  { key: 'secondary', name: '次吉色稳妥搭配', label: '方案二' },
  { key: 'substitute', name: '现有衣柜替代方案', label: '方案三' },
];

const round1 = (n) => Math.round(n * 10) / 10;
const round3 = (n) => Math.round(n * 1000) / 1000;

export function gapToTempScore(gap) {
  if (gap <= 0) return 100;
  if (gap <= 5) return 70;
  if (gap <= 11) return 40;
  return 0;
}

export function itemTempScore(item, weather) {
  const coldGap = Math.max(0, item.temperature_min - weather.low_temp);
  const hotGap = Math.max(0, weather.high_temp - item.temperature_max);
  return gapToTempScore(Math.max(coldGap, hotGap));
}

export function outfitTempScore(coreItems, weather) {
  if (!coreItems.length) return 0;
  const min = Math.min(...coreItems.map((i) => i.temperature_min));
  const max = Math.max(...coreItems.map((i) => i.temperature_max));
  const coldGap = Math.max(0, min - weather.low_temp);
  const hotGap = Math.max(0, weather.high_temp - max);
  return gapToTempScore(Math.max(coldGap, hotGap));
}

function needsOuterwearFor(weather) {
  const { low_temp: low, high_temp: high } = weather;
  const span = high - low;
  return low <= 14 || (span >= 10 && low <= 17);
}

function laneNeedsOuter(weather) {
  return needsOuterwearFor(weather);
}

function publicClothing(item, elementService) {
  const colorInfo = elementService.getColorInfo(item.element);
  const lookup = elementService.getColorLookup();
  return {
    id: item.id,
    name: item.name,
    image_url: item.image_url,
    category: item.category,
    sub_category: item.sub_category,
    body_part: item.body_part,
    main_color: item.main_color,
    main_color_hex: lookup.byName[item.main_color]?.hex || '#CCCCCC',
    secondary_colors: item.secondary_colors || [],
    element: item.element,
    element_name: colorInfo?.element_name || item.element,
    material: item.material,
    thickness: item.thickness,
    temperature_min: item.temperature_min,
    temperature_max: item.temperature_max,
    season: item.season || [],
    tags: item.tags || [],
    status: item.status,
  };
}

export function generateOutfits({ wardrobe, dayElement, weather, elementService }) {
  const categories = elementService.getConfigResponse().sub_categories;
  const ruleTable = elementService.getRuleTable();
  const dayColor = elementService.getDailyColorConfig(dayElement);
  const dayName = elementService.getColorInfo(dayElement)?.element_name || dayElement;
  const bestEl = dayColor.color_rules.best?.[0] || null;
  const secondaryEl = dayColor.color_rules.secondary?.[0] || null;
  const { low_temp: low, high_temp: high, weather_text: weatherTextRaw = '' } = weather;
  const span = high - low;
  const needsOuter = laneNeedsOuter(weather);

  const colorInfoCache = {};
  const colorInfo = (el) => {
    if (!(el in colorInfoCache)) colorInfoCache[el] = elementService.getColorInfo(el);
    return colorInfoCache[el];
  };
  const elementShort = (el) => colorInfo(el)?.element_name || el || '';
  const family = (el) => `${colorInfo(el)?.key_colors?.[0] || colorInfo(el)?.colors?.[0] || ''}系`;
  const keyColorsText = (el) => (colorInfo(el)?.key_colors || []).join('、');

  const levelCache = {};
  const levelOf = (el) => {
    if (!(el in levelCache)) levelCache[el] = elementService.levelFor(dayElement, el, ruleTable);
    return levelCache[el];
  };

  const usable = wardrobe.filter((w) => ['可用', '已穿'].includes(w.status));
  const byPart = {
    top: [],
    bottom: [],
    outerwear: [],
    inner: [],
    dress: [],
    shoes: [],
    bag: [],
    accessory: [],
  };
  for (const item of usable) {
    if (byPart[item.body_part]) byPart[item.body_part].push(item);
  }

  function makeLane(items) {
    return items
      .map((item) => ({ item, ts: itemTempScore(item, weather), lvl: levelOf(item.element) }))
      .sort(
        (a, b) =>
          b.lvl.score - a.lvl.score ||
          b.ts - a.ts ||
          Number(a.item.status !== '可用') - Number(b.item.status !== '可用') ||
          String(a.item.id).localeCompare(String(b.item.id)),
      );
  }

  // 核心单品只剔除明显不适合（0 分）的；偏薄/偏厚（40 分）仍保留，
  // 由外套叠穿或整体温度分来体现。排序时颜色分高、温度分高的优先。
  function eligibleCore(items) {
    return makeLane(items).filter((x) => x.ts > 0);
  }

  function dropAvoid(lane) {
    const clean = lane.filter((x) => x.lvl.level !== 'avoid');
    return clean.length ? clean : lane;
  }

  function eligibleOuter() {
    if (!needsOuter) return [];
    return makeLane(byPart.outerwear).filter(
      (x) => x.item.temperature_min <= low + 5 && x.item.temperature_max >= low + 2,
    );
  }

  // ---------- 缺失部位与颜色提示 ----------
  const missingDetails = [];
  const seenMissing = new Set();
  const addMissing = (label, part, kind) => {
    if (seenMissing.has(label)) return;
    seenMissing.add(label);
    missingDetails.push({ label, part, kind });
  };

  const hasTopBase = byPart.top.length + byPart.dress.length > 0;
  const hasBottomBase = byPart.bottom.length + byPart.dress.length > 0;
  const topEligibleAny = eligibleCore(byPart.top).length > 0 || eligibleCore(byPart.dress).length > 0;
  const bottomEligibleAny = eligibleCore(byPart.bottom).length > 0 || eligibleCore(byPart.dress).length > 0;
  const outerEligibleAll = eligibleOuter();

  if (!hasTopBase) addMissing('上衣', 'top', 'part');
  else if (!topEligibleAny) addMissing(`适合${low}—${high}℃的上衣`, 'top', 'temperature');
  if (!hasBottomBase) addMissing('下装', 'bottom', 'part');
  else if (!bottomEligibleAny) addMissing(`适合${low}—${high}℃的下装`, 'bottom', 'temperature');
  if (needsOuter && outerEligibleAll.length === 0) {
    addMissing(`适合${low}℃低温的外套`, 'outerwear', 'temperature');
  }
  if (low <= 16 && byPart.inner.length === 0) addMissing('内搭', 'inner', 'part');
  if (byPart.shoes.length === 0) addMissing('鞋', 'shoes', 'part');
  if (byPart.bag.length === 0) addMissing('包', 'bag', 'part');
  if (byPart.accessory.length === 0) addMissing('配饰', 'accessory', 'part');

  if (bestEl) {
    const mainCandidates = [...byPart.top, ...byPart.dress, ...byPart.outerwear];
    if (mainCandidates.length > 0 && !mainCandidates.some((i) => i.element === bestEl)) {
      addMissing(`贵人色上衣（${keyColorsText(bestEl)}）`, 'best_top', 'color');
    }
  }
  if (secondaryEl) {
    const bottomCandidates = [...byPart.bottom, ...byPart.dress];
    if (bottomCandidates.length > 0 && !bottomCandidates.some((i) => i.element === bestEl || i.element === secondaryEl)) {
      addMissing(`次吉色下装（${keyColorsText(secondaryEl)}）`, 'ideal_bottom', 'color');
    }
  }

  const missingParts = missingDetails.map((m) => m.label);

  // ---------- 候选单品池 ----------
  const topPool = dropAvoid(eligibleCore(byPart.top)).slice(0, 6);
  const bottomPool = dropAvoid(eligibleCore(byPart.bottom)).slice(0, 6);
  const dressPool = dropAvoid(eligibleCore(byPart.dress)).slice(0, 4);
  let outerPool = [];
  if (needsOuter) {
    outerPool = dropAvoid(eligibleOuter()).slice(0, 3);
  }
  const innerClean = dropAvoid(eligibleCore(byPart.inner));
  const innerPool = innerClean.slice(0, 2);
  const shoesClean = dropAvoid(makeLane(byPart.shoes));
  const shoesPool = shoesClean.slice(0, 2);
  const bagClean = makeLane(byPart.bag).filter((x) => x.lvl.level !== 'avoid');
  const bagPool = bagClean.slice(0, 2);
  const accClean = makeLane(byPart.accessory).filter((x) => x.lvl.level !== 'avoid' && x.lvl.score >= 50);
  const accPool = accClean.slice(0, 2);

  const useDress = !(topPool.length > 0 && bottomPool.length > 0) && dressPool.length > 0;
  if (!(topPool.length > 0 && bottomPool.length > 0) && !useDress) {
    return {
      outfits: [],
      missing_parts: missingParts,
      missing_details: missingDetails,
      season_note: null,
    };
  }

  const outerOptions = outerPool.length ? outerPool : [null];
  const innerOptions = innerPool.length ? [null, ...innerPool] : [null];
  const shoesOptions = shoesPool.length ? [...shoesPool] : [null];
  const bagOptions = bagPool.length ? [...bagPool] : [null];
  const accOptions = accPool.length ? [null, ...accPool] : [null];

  function evaluate({ top = null, bottom = null, dress = null, outer = null, inner = null, shoes = null, bag = null, accessory = null }) {
    const isDress = Boolean(dress);
    const topItem = isDress ? dress.item : top.item;
    const bottomItem = isDress ? dress.item : bottom.item;
    const topLvl = isDress ? dress.lvl : top.lvl;
    const bottomLvl = isDress ? dress.lvl : bottom.lvl;
    const outerLvl = outer?.lvl || null;
    const innerLvl = inner?.lvl || null;

    const weights = { top: 0.35, bottom: 0.25, outer: 0.25, inner: 0.1, acc: 0.05 };
    if (!outer) {
      weights.top += 0.125;
      weights.bottom += 0.125;
      weights.outer = 0;
    }
    if (!inner) {
      weights.top += 0.05;
      weights.bottom += 0.05;
      weights.inner = 0;
    }
    const accLanes = [shoes, bag, accessory].filter(Boolean);
    if (!accLanes.length) {
      weights.top += 0.025;
      weights.bottom += 0.025;
      weights.acc = 0;
    }

    const accAvg = accLanes.length ? accLanes.reduce((s, x) => s + x.lvl.score, 0) / accLanes.length : 0;
    const colorScore =
      weights.top * topLvl.score +
      weights.bottom * bottomLvl.score +
      (outer ? weights.outer * outerLvl.score : 0) +
      (inner ? weights.inner * innerLvl.score : 0) +
      (accLanes.length ? weights.acc * accAvg : 0);

    const coreItems = [topItem, bottomItem, outer?.item, inner?.item].filter(Boolean);
    const tempScore = outfitTempScore(coreItems, weather);
    const finalScore = colorScore * 0.7 + tempScore * 0.3;

    // 同色系、深浅搭配、风格/场景标签协调（只作为同分排序依据）
    let harmony = 0;
    if (!isDress && topLvl.score === bottomLvl.score) harmony += 1;
    if (!isDress && topItem.element === bottomItem.element) harmony += 1.5;
    if (outer && topItem && outer.item.element === topItem.element) harmony += 1;
    if (bag && topItem && bag.item.element === topItem.element) harmony += 0.8;
    if (bag && bottomItem && bag.item.element === bottomItem.element) harmony += 0.8;
    if (shoes && bag && shoes.item.element === bag.item.element) harmony += 1;
    if (accessory && outer && accessory.item.element === outer.item.element) harmony += 0.5;
    const coreForTags = [topItem, bottomItem, outer?.item, inner?.item].filter(Boolean);
    let sharedTags = 0;
    for (let i = 0; i < coreForTags.length; i += 1) {
      for (let j = i + 1; j < coreForTags.length; j += 1) {
        const a = coreForTags[i].tags || [];
        const b = coreForTags[j].tags || [];
        sharedTags += a.filter((t) => b.includes(t)).length;
      }
    }
    harmony += Math.min(3.6, sharedTags * 0.6);
    const cleanBonus = coreForTags.every((i) => i.status === '可用') ? 0.4 : 0;

    const allItems = [topItem, bottomItem, outer?.item, inner?.item, shoes?.item, bag?.item, accessory?.item]
      .filter(Boolean)
      .map((i) => i.id)
      .sort();
    const signature = allItems.join('|');
    const mainLevels = [topLvl, bottomLvl, outerLvl].filter(Boolean);
    const avoidMain = mainLevels.some((l) => l.level === 'avoid');
    const hasConsumeOrPeaceMain = [topLvl, outerLvl, isDress ? null : bottomLvl]
      .filter(Boolean)
      .some((l) => ['consume', 'peace'].includes(l.level));

    return {
      isDress,
      topItem,
      bottomItem,
      outerItem: outer?.item || null,
      innerItem: inner?.item || null,
      shoesItem: shoes?.item || null,
      bagItem: bag?.item || null,
      accessoryItem: accessory?.item || null,
      topLvl,
      bottomLvl,
      outerLvl,
      innerLvl,
      shoesLvl: shoes?.lvl || null,
      bagLvl: bag?.lvl || null,
      accessoryLvl: accessory?.lvl || null,
      weights,
      colorScore,
      tempScore,
      finalScore,
      score: Math.round(finalScore),
      harmony,
      cleanBonus,
      signature,
      avoidMain,
      hasConsumeOrPeaceMain,
      topEl: topItem.element,
      outerEl: outer?.item?.element || null,
      bottomEl: bottomItem.element,
      innerEl: inner?.item?.element || null,
      accAvg,
    };
  }

  const combos = [];
  const seenSignatures = new Set();
  const pushCombo = (combo) => {
    if (seenSignatures.has(combo.signature)) return;
    seenSignatures.add(combo.signature);
    combos.push(combo);
  };

  if (useDress) {
    for (const dress of dressPool) {
      for (const outer of outerOptions) {
        for (const inner of innerOptions) {
          for (const shoes of shoesOptions) {
            for (const bag of bagOptions) {
              for (const accessory of accOptions) {
                pushCombo(evaluate({ dress, outer, inner, shoes, bag, accessory }));
              }
            }
          }
        }
      }
    }
  } else {
    for (const top of topPool) {
      for (const bottom of bottomPool) {
        for (const outer of outerOptions) {
          for (const inner of innerOptions) {
            for (const shoes of shoesOptions) {
              for (const bag of bagOptions) {
                for (const accessory of accOptions) {
                  pushCombo(evaluate({ top, bottom, outer, inner, shoes, bag, accessory }));
                }
              }
            }
          }
        }
      }
    }
  }

  combos.sort(
    (a, b) =>
      b.finalScore - a.finalScore ||
      b.colorScore - a.colorScore ||
      b.tempScore - a.tempScore ||
      b.harmony - a.harmony ||
      b.cleanBonus - a.cleanBonus ||
      a.signature.localeCompare(b.signature),
  );

  // ---------- 三套方案筛选 ----------
  const s1Eligible = combos.filter((c) => c.topEl === bestEl || c.outerEl === bestEl);
  const s1Fallback = s1Eligible.length === 0;
  const s1 = (s1Fallback ? combos : s1Eligible)[0];

  const hasAnySecondary = usable.some((i) => i.element === secondaryEl);
  let s2 = combos.find((c) => c.signature !== s1.signature && (c.topEl === secondaryEl || c.outerEl === secondaryEl)) || null;
  let s2Fallback = null;
  if (!s2) {
    const alt = combos.filter((c) => c.signature !== s1.signature && !c.avoidMain);
    if (alt.length) {
      s2 = alt[0];
      s2Fallback = hasAnySecondary ? 'secondary_conflict' : 'no_secondary';
    } else {
      s2 = s1;
      s2Fallback = 'limited';
    }
  }

  const chosenSigs = new Set([s1.signature, s2.signature]);
  const remaining = combos.filter((c) => !chosenSigs.has(c.signature));
  let s3 = null;
  let s3Fallback = null;
  const substitutePool = remaining.filter((c) => ['consume', 'peace'].includes(c.topLvl.level));
  if (substitutePool.length) s3 = substitutePool[0];
  if (!s3) {
    const secondaryPool = remaining.filter((c) => c.hasConsumeOrPeaceMain);
    if (secondaryPool.length) s3 = secondaryPool[0];
  }
  if (!s3 && remaining.length) {
    s3 = remaining[0];
  }
  if (!s3) {
    s3 = s2.signature !== s1.signature ? s2 : s1;
    s3Fallback = 'limited';
  }

  // ---------- 文案 ----------
  function weatherNote(combo) {
    let text;
    if (low <= 5) text = `可以应对 ${low}℃ 的低温，早晚温差达 ${span}℃`;
    else if (span >= 9) text = `适合 ${low}—${high}℃、早晚温差较大的天气`;
    else if (high >= 30) text = `轻薄透气，适合 ${low}—${high}℃ 的炎热天气`;
    else text = `厚薄适中，适合 ${low}—${high}℃ 的天气`;
    if (combo.tempScore === 70) text += '，厚薄基本合适';
    else if (combo.tempScore === 40) text += '，温度适配一般，注意加减衣物';
    else if (combo.tempScore === 0) text += '，现有单品厚薄不太适合，请谨慎参考';
    return text;
  }

  function pieceDesc(item, lvl, role = '') {
    return `${role}${item.name}（${elementShort(item.element)}·${lvl.level_name}）`;
  }

  function buildReason(combo, schemeKey) {
    const lead = `今天是${dayName}日，贵人色为${bestEl ? family(bestEl) : '—'}。`;
    const wNote = weatherNote(combo);
    const mainName = combo.topItem.name;
    const mainLvl = combo.topLvl;
    const mainEl = elementShort(combo.topEl);
    const bottomPart = combo.isDress
      ? `连衣裙一体成型`
      : `搭配${pieceDesc(combo.bottomItem, combo.bottomLvl)}`;
    const outerPart = combo.outerItem
      ? `，外搭${pieceDesc(combo.outerItem, combo.outerLvl)}`
      : needsOuter
        ? '，今日暂缺合适的外套'
        : '，无需外套';
    const bagPart = combo.bagItem ? `，再用${pieceDesc(combo.bagItem, combo.bagLvl)}收尾` : '';
    const mainDescCore = combo.isDress
      ? `${mainName}（${mainEl}·${mainLvl.level_name}）作为整体主色，${bottomPart}`
      : `${mainName}（${mainEl}·${mainLvl.level_name}）作为上衣主色，${bottomPart}`;
    const mainDesc = `这套以${mainDescCore}`;

    if (schemeKey === 'best') {
      if (s1Fallback) {
        return `${lead}${mainDesc}${outerPart}，${wNote}。衣柜暂缺${bestEl ? family(bestEl) : '贵人色'}上衣或外套，先用现有单品替代；建议后续补充${bestEl ? family(bestEl) : '贵人色'}上衣。`;
      }
      const altText = secondaryEl ? `如果没有${bestEl ? family(bestEl) : '贵人色'}上衣，可用${keyColorsText(secondaryEl)}等次吉色作为替代` : '';
      return `${lead}${mainDesc}${outerPart}，${wNote}。${altText ? `${altText}。` : ''}`;
    }

    if (schemeKey === 'secondary') {
      const secondaryLed = combo.topEl === secondaryEl || combo.outerEl === secondaryEl;
      if (secondaryLed) {
        return `${lead}${mainDesc}${outerPart}，${wNote}。整体以次吉色稳住主调，${combo.isDress ? '裙装' : '下装'}与鞋包保持协调，通勤日常都稳妥。`;
      }
      if (s2Fallback === 'limited') {
        return `${lead}${mainDesc}${outerPart}，${wNote}。现有单品较少，本套沿用最稳妥的组合，作为方案一的补充。`;
      }
      if (s2Fallback === 'secondary_conflict') {
        return `${lead}次吉色单品与方案一组合重复，这套改用${mainDescCore}${outerPart}${bagPart}，${wNote}，作为稳妥的替代方案。`;
      }
      return `${lead}次吉色上衣或外套暂缺，这套改用${mainDescCore}${outerPart}${bagPart}，${wNote}，作为稳妥的替代方案。`;
    }

    // substitute
    if (s3Fallback === 'limited') {
      return `${lead}现有单品较少，本套沿用${mainName}${combo.isDress ? '' : `搭配${combo.bottomItem.name}`}${combo.outerItem ? `与${combo.outerItem.name}` : ''}，${wNote}。后续补充${bestEl ? family(bestEl) : '贵人色'}上衣或${secondaryEl ? keyColorsText(secondaryEl) : '次吉色'}下装，方案会更丰富。`;
    }
    if (['consume', 'peace'].includes(mainLvl.level)) {
      return `${lead}现有衣柜替代方案：当衣柜暂缺${bestEl ? family(bestEl) : '贵人色'}主单品时，不必急着购买。这套用${pieceDesc(combo.topItem, combo.topLvl)}替代主色，${combo.isDress ? '连衣裙一体成型' : `搭配${pieceDesc(combo.bottomItem, combo.bottomLvl)}`}${combo.outerItem ? `，外搭${combo.outerItem.name}` : ''}${bagPart}，${wNote}。`;
    }
    return `${lead}现有衣柜里还有另一种组合：${mainDescCore}${outerPart}${bagPart}，${wNote}，作为前两套的补充。`;
  }

  function buildBadges(combo, schemeKey) {
    const badges = [];
    if (combo.topEl === bestEl || combo.outerEl === bestEl) badges.push('贵人色主调');
    else if (combo.topEl === secondaryEl || combo.outerEl === secondaryEl) badges.push('次吉色主调');
    else if (combo.topLvl.level === 'consume') badges.push('消耗色替代');
    else if (combo.topLvl.level === 'peace') badges.push('和平色主调');
    else if (combo.topLvl.level === 'avoid') badges.push('现有颜色');
    else badges.push(`${combo.topLvl.level_name}主调`);
    if (!needsOuter) badges.push('无需外套');
    else if (combo.outerItem) badges.push(`适穿 ${low}—${high}℃`);
    else badges.push('暂缺外套');
    if (schemeKey === 'substitute') badges.push('无需购买');
    return badges;
  }

  function buildOutfit(combo, scheme, index, fallbackReason) {
    const items = [];
    const addItem = (slot, label, item, lvl) => {
      if (!item) return;
      items.push({
        slot,
        slot_label: label,
        level: { key: lvl.level, name: lvl.level_name, score: lvl.score, meaning: lvl.meaning },
        clothing: publicClothing(item, elementService),
      });
    };
    if (combo.outerItem) addItem('outerwear', '外套', combo.outerItem, combo.outerLvl);
    if (combo.isDress) addItem('dress', '连衣裙', combo.topItem, combo.topLvl);
    else {
      addItem('top', '上衣', combo.topItem, combo.topLvl);
      addItem('bottom', '下装', combo.bottomItem, combo.bottomLvl);
    }
    if (combo.innerItem) addItem('inner', '内搭', combo.innerItem, combo.innerLvl);
    if (combo.shoesItem) addItem('shoes', '鞋', combo.shoesItem, combo.shoesLvl);
    if (combo.bagItem) addItem('bag', '包', combo.bagItem, combo.bagLvl);
    if (combo.accessoryItem) addItem('accessory', '配饰', combo.accessoryItem, combo.accessoryLvl);

    const notes = [];
    if (scheme.key === 'best' && s1Fallback) notes.push('衣柜里暂无贵人色上衣或外套，先用现有单品完成搭配，建议后续补充。');
    if (scheme.key === 'secondary' && fallbackReason === 'no_secondary') notes.push('次吉色上衣或外套暂缺，本套使用现有单品做稳妥替代。');
    if (scheme.key === 'secondary' && fallbackReason === 'secondary_conflict') notes.push('次吉色单品与方案一的组合重复，本套换用其他现有单品搭配。');
    if (scheme.key === 'substitute' && fallbackReason === 'limited') notes.push('现有单品有限，本套组合与前面方案相近，补充单品后可生成更多变化。');
    if (combo.avoidMain) notes.push('现有衣柜中没有更合适的主色单品，本套使用了大面积不宜色，建议尽快补充其他颜色。');
    if ((scheme.key === 'secondary' || scheme.key === 'substitute') && fallbackReason === 'limited') {
      if (!notes.some((n) => n.includes('现有单品有限') || n.includes('现有单品较少'))) notes.push('现有单品较少，本套组合与前面方案相近。');
    }

    return {
      id: `scheme_${index + 1}`,
      scheme: scheme.key,
      scheme_name: scheme.name,
      title: scheme.label,
      score: combo.score,
      color_score: round1(combo.colorScore),
      temperature_score: combo.tempScore,
      final_score_raw: round1(combo.finalScore),
      items,
      badges: buildBadges(combo, scheme.key),
      reason: buildReason(combo, scheme.key),
      note: notes.length ? notes.join(' ') : null,
      is_repeat: Boolean(fallbackReason === 'limited'),
      score_breakdown: {
        color_score: round1(combo.colorScore),
        temperature_score: combo.tempScore,
        formula: '五行配色 × 0.7 + 温度适配 × 0.3',
        weights: {
          top: round3(combo.weights.top),
          bottom: round3(combo.weights.bottom),
          outer: round3(combo.weights.outer),
          inner: round3(combo.weights.inner),
          accessory: round3(combo.weights.acc),
        },
        accessory_score: round1(combo.accAvg),
      },
      has_outerwear: Boolean(combo.outerItem),
      needs_outerwear: needsOuter,
      signature: combo.signature,
    };
  }

  const outfits = [
    buildOutfit(s1, SCHEME_META[0], 0, s1Fallback ? 'no_best' : null),
    buildOutfit(s2, SCHEME_META[1], 1, s2Fallback),
    buildOutfit(s3, SCHEME_META[2], 2, s3Fallback),
  ];

  return {
    outfits,
    missing_parts: missingParts,
    missing_details: missingDetails,
    season_note: weatherTextRaw ? null : null,
  };
}

export function createOutfitService({ db, elementService, userId = 'user_001' }) {
  function getDailyOutfit({ date, elementEntry, weather, weatherSource, weatherMessage, wardrobe }) {
    const dayColor = elementService.getDailyColorConfig(elementEntry.element);
    const result = generateOutfits({ wardrobe, dayElement: elementEntry.element, weather, elementService });
    const topScore = result.outfits.reduce((m, o) => Math.max(m, o.score), 0);
    return {
      ...result,
      topScore,
      dayColor,
    };
  }

  function saveRecord({ userId: uid = userId, date, city, outfits, weather }) {
    const now = formatDateTime();
    const topScore = outfits.reduce((m, o) => Math.max(m, o.score), 0);
    db.prepare(
      `INSERT INTO outfit_records (user_id, date, city, outfit_json, score, weather_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, date, city) DO UPDATE SET
         outfit_json = excluded.outfit_json,
         score = excluded.score,
         weather_json = excluded.weather_json,
         created_at = excluded.created_at`,
    ).run(uid, date, city, JSON.stringify({ outfits }), topScore, JSON.stringify(weather), now);
  }

  function listRecords(uid = userId, limit = 10) {
    const rows = db
      .prepare('SELECT id, date, city, score, weather_json, outfit_json, created_at FROM outfit_records WHERE user_id = ? ORDER BY date DESC, created_at DESC LIMIT ?')
      .all(uid, Number(limit) || 10);
    return rows.map((r) => {
      let top = null;
      try {
        top = JSON.parse(r.outfit_json)?.outfits?.[0] || null;
      } catch {
        top = null;
      }
      return {
        id: r.id,
        date: r.date,
        city: r.city,
        score: r.score,
        weather: r.weather_json ? JSON.parse(r.weather_json) : null,
        top_outfit: top ? { title: top.title, scheme_name: top.scheme_name, score: top.score, items: top.items?.map((i) => i.clothing?.name) || [] } : null,
        created_at: r.created_at,
      };
    });
  }

  return { getDailyOutfit, saveRecord, listRecords };
}
