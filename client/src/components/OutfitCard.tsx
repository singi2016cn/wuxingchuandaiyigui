import { Layers, Info } from 'lucide-react';
import { useApp } from '../context';
import type { Outfit, OutfitItem } from '../types';
import { ClothingImage } from './ClothingImage';
import { elementVars } from './ElementSeal';

interface Tile {
  key: string;
  slotLabel: string;
  item?: OutfitItem;
  placeholder?: string;
}

function shortLevel(name: string): string {
  return name.replace(/色$/, '') || name;
}

export function OutfitCard({ outfit, index }: { outfit: Outfit; index: number }) {
  const { config } = useApp();
  const bySlot = new Map<string, OutfitItem>();
  for (const item of outfit.items) bySlot.set(item.slot, item);

  const tiles: Tile[] = [];
  const outer = bySlot.get('outerwear');
  tiles.push({
    key: 'outerwear',
    slotLabel: '外套',
    item: outer,
    placeholder: outer ? undefined : outfit.needs_outerwear ? '暂缺外套' : '无需外套',
  });
  const dress = bySlot.get('dress');
  if (dress) {
    tiles.push({ key: 'dress', slotLabel: '连衣裙', item: dress });
  } else {
    const top = bySlot.get('top');
    const bottom = bySlot.get('bottom');
    if (top) tiles.push({ key: 'top', slotLabel: '上衣', item: top });
    if (bottom) tiles.push({ key: 'bottom', slotLabel: '下装', item: bottom });
  }
  const inner = bySlot.get('inner');
  tiles.push({ key: 'inner', slotLabel: '内搭', item: inner, placeholder: inner ? undefined : '未搭内搭' });
  for (const slot of ['shoes', 'bag', 'accessory']) {
    const it = bySlot.get(slot);
    if (it) tiles.push({ key: slot, slotLabel: it.slot_label, item: it });
  }

  const tone = outfit.score >= 80 ? 'high' : outfit.score >= 65 ? 'mid' : 'low';

  return (
    <article className={`outfit-card outfit-card--${outfit.scheme}`}>
      <header className="outfit-card__head">
        <div className="outfit-card__titles">
          <div className="outfit-card__kicker">
            <span className="scheme-label">{outfit.title || `方案${['一', '二', '三'][index] || ''}`}</span>
            <span className="scheme-sep" />
            <span>{outfit.scheme_name}</span>
          </div>
          <div className="outfit-badges">
            {outfit.badges.map((b) => (
              <span key={b} className="outfit-badge">
                {b}
              </span>
            ))}
          </div>
        </div>
        <div className={`score-ring score-ring--${tone}`} style={{ ['--score' as string]: `${Math.max(0, Math.min(100, outfit.score)) * 3.6}deg` }}>
          <div className="score-ring__inner">
            <strong>{outfit.score}</strong>
            <span>分</span>
          </div>
        </div>
      </header>

      <div className="look-strip" role="list" aria-label={`${outfit.title}搭配单品`}>
        {tiles.map((tile) => {
          if (!tile.item) {
            return (
              <div key={tile.key} className="look-tile look-tile--empty" role="listitem">
                <div className="look-tile__img">
                  <div className="look-tile__empty-inner">
                    <Layers size={22} strokeWidth={1.5} />
                    <span>{tile.placeholder}</span>
                  </div>
                  <span className="look-tile__slot">{tile.slotLabel}</span>
                </div>
                <p className="look-tile__name look-tile__name--muted">{tile.placeholder}</p>
                <p className="look-tile__meta">可按需增减</p>
              </div>
            );
          }
          const c = tile.item.clothing;
          const lvl = tile.item.level;
          return (
            <div key={tile.key} className="look-tile" role="listitem">
              <div className="look-tile__img" style={elementVars(config, c.element)}>
                <ClothingImage
                  src={c.image_url}
                  alt={c.name}
                  subCategory={c.sub_category}
                  mainColor={c.main_color}
                  colorHex={c.main_color_hex}
                  element={c.element}
                />
                <span className="look-tile__slot">{tile.slotLabel}</span>
                <span className={`look-tile__level look-tile__level--${lvl.key}`}>{shortLevel(lvl.name)}</span>
              </div>
              <p className="look-tile__name">{c.name}</p>
              <p className="look-tile__meta">
                {c.main_color} · {c.element_name}
              </p>
            </div>
          );
        })}
      </div>

      <div className="outfit-scorebars">
        <div className="scorebar">
          <span className="scorebar__label">五行配色</span>
          <div className="scorebar__track">
            <i style={{ width: `${Math.max(2, Math.min(100, outfit.color_score))}%` }} />
          </div>
          <b>{Math.round(outfit.color_score)}</b>
        </div>
        <div className="scorebar">
          <span className="scorebar__label">温度适配</span>
          <div className="scorebar__track scorebar__track--temp">
            <i style={{ width: `${Math.max(2, Math.min(100, outfit.temperature_score))}%` }} />
          </div>
          <b>{outfit.temperature_score}</b>
        </div>
      </div>

      {outfit.note && (
        <p className="outfit-note">
          <Info size={14} />
          <span>{outfit.note}</span>
        </p>
      )}

      <div className="outfit-reason">
        <span className="outfit-reason__mark" aria-hidden="true">
          “
        </span>
        <div className="outfit-reason__body">
          <span className="outfit-reason__label">搭配说明</span>
          <p>{outfit.reason}</p>
        </div>
      </div>

      <footer className="outfit-card__foot">
        <span>{outfit.score_breakdown.formula}</span>
        <span>{outfit.items.length} 件单品</span>
      </footer>
    </article>
  );
}
