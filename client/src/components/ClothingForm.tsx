import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { useApp } from '../context';
import type { BodyPartCode, ClothingFormValue, ClothingStatus, ElementCode, Season, Thickness } from '../types';
import { swatchStyle } from '../utils';
import { ColorPickerSheet } from './ColorPickerSheet';
import { ElementSeal, elementVars } from './ElementSeal';

interface ClothingFormProps {
  value: ClothingFormValue;
  onChange: (next: ClothingFormValue) => void;
  errors?: Record<string, string>;
  showStatus?: boolean;
}

export function ClothingForm({ value, onChange, errors = {}, showStatus = false }: ClothingFormProps) {
  const { config } = useApp();
  const [picker, setPicker] = useState<'main' | 'secondary' | null>(null);
  const [customTag, setCustomTag] = useState('');
  const [tagHint, setTagHint] = useState('');
  const [minText, setMinText] = useState(String(value.temperature_min));
  const [maxText, setMaxText] = useState(String(value.temperature_max));

  useEffect(() => {
    setMinText(String(value.temperature_min));
  }, [value.temperature_min]);
  useEffect(() => {
    setMaxText(String(value.temperature_max));
  }, [value.temperature_max]);

  const subList = config.categories[value.category] || [];
  const materials = useMemo(() => {
    const list = [...config.materials];
    if (value.material && !list.includes(value.material)) list.unshift(value.material);
    return list;
  }, [config.materials, value.material]);

  const suggestedTags = useMemo(() => {
    const subTags = config.sub_categories[value.sub_category]?.tags || [];
    return [...new Set([...config.default_tags, ...subTags])];
  }, [config, value.sub_category]);

  const autoName = (prev: ClothingFormValue, patch: Partial<ClothingFormValue>): string => {
    const next = { ...prev, ...patch };
    const wasAuto = !prev.name.trim() || prev.name === `${prev.main_color}${prev.sub_category}`;
    return wasAuto ? `${next.main_color}${next.sub_category}` : next.name;
  };

  const selectSubCategory = (sub: string) => {
    const info = config.sub_categories[sub];
    if (!info) return;
    const patch: Partial<ClothingFormValue> = {
      sub_category: sub,
      category: info.group,
      body_part: info.body_part,
      material: info.material,
      thickness: info.thickness,
      temperature_min: info.temp[0],
      temperature_max: info.temp[1],
      season: [...info.seasons],
      tags: [...info.tags],
    };
    onChange({ ...value, ...patch, name: autoName(value, patch) });
  };

  const selectGroup = (group: string) => {
    if (value.category === group) return;
    const first = config.categories[group]?.[0];
    if (value.sub_category && config.sub_categories[value.sub_category]?.group === group) {
      onChange({ ...value, category: group });
      return;
    }
    if (first) selectSubCategory(first);
  };

  const handleMainColor = (colors: string[]) => {
    const main = colors[0];
    if (!main) return;
    const patch: Partial<ClothingFormValue> = {
      main_color: main,
      element: config.colors_by_name[main]?.element || value.element,
      secondary_colors: value.secondary_colors.filter((c) => c !== main),
    };
    onChange({ ...value, ...patch, name: autoName(value, patch) });
    setPicker(null);
  };

  const handleSecondary = (colors: string[]) => {
    onChange({ ...value, secondary_colors: colors.filter((c) => c !== value.main_color).slice(0, 4) });
    setPicker(null);
  };

  const toggleSeason = (s: Season) => {
    const set = new Set(value.season);
    if (set.has(s)) set.delete(s);
    else set.add(s);
    onChange({ ...value, season: config.seasons.filter((x) => set.has(x)) });
  };

  const toggleTag = (tag: string) => {
    const exists = value.tags.includes(tag);
    if (exists) {
      onChange({ ...value, tags: value.tags.filter((t) => t !== tag) });
      setTagHint('');
      return;
    }
    if (value.tags.length >= 8) {
      setTagHint('最多添加 8 个标签');
      return;
    }
    onChange({ ...value, tags: [...value.tags, tag] });
    setTagHint('');
  };

  const addCustomTag = () => {
    const tag = customTag.trim().replace(/[,，]/g, '').slice(0, 8);
    if (!tag) return;
    if (value.tags.includes(tag)) {
      setCustomTag('');
      return;
    }
    if (value.tags.length >= 8) {
      setTagHint('最多添加 8 个标签');
      return;
    }
    onChange({ ...value, tags: [...value.tags, tag] });
    setCustomTag('');
    setTagHint('');
  };

  const onTempChange = (kind: 'min' | 'max', raw: string) => {
    if (kind === 'min') setMinText(raw);
    else setMaxText(raw);
    if (raw === '' || raw === '-') return;
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    if (kind === 'min') onChange({ ...value, temperature_min: Math.round(n) });
    else onChange({ ...value, temperature_max: Math.round(n) });
  };

  const onTempBlur = (kind: 'min' | 'max') => {
    if (kind === 'min' && (minText === '' || minText === '-')) {
      setMinText(String(value.temperature_min));
    }
    if (kind === 'max' && (maxText === '' || maxText === '-')) {
      setMaxText(String(value.temperature_max));
    }
  };

  return (
    <div className="clothing-form">
      <section className="form-card">
        <div className="form-card__head">
          <span className="form-step">01</span>
          <h2>基本信息</h2>
        </div>

        <label className="field">
          <span className="field__label">衣服名称</span>
          <input
            className={`input ${errors.name ? 'has-error' : ''}`}
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            placeholder="例如：米白针织开衫"
            maxLength={40}
          />
          {errors.name && <span className="field__error">{errors.name}</span>}
        </label>

        <div className="field">
          <span className="field__label">品类大类</span>
          <div className="chip-wrap">
            {config.category_order.map((group) => (
              <button
                key={group}
                type="button"
                className={`chip ${value.category === group ? 'is-active' : ''}`}
                onClick={() => selectGroup(group)}
              >
                {config.category_groups[group]?.name || group}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field__label">
            具体品类 <em>可修改识别结果</em>
          </span>
          <div className="chip-wrap">
            {subList.map((sub) => (
              <button
                key={sub}
                type="button"
                className={`chip chip--outline ${value.sub_category === sub ? 'is-active' : ''}`}
                onClick={() => selectSubCategory(sub)}
              >
                {sub}
              </button>
            ))}
          </div>
          {errors.sub_category && <span className="field__error">{errors.sub_category}</span>}
        </div>

        <div className="field">
          <span className="field__label">穿搭部位</span>
          <div className="chip-wrap">
            {config.body_part_order.map((bp) => (
              <button
                key={bp}
                type="button"
                className={`chip ${value.body_part === bp ? 'is-active' : ''}`}
                onClick={() => onChange({ ...value, body_part: bp as BodyPartCode })}
              >
                {config.body_parts[bp]?.name || bp}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="form-card">
        <div className="form-card__head">
          <span className="form-step">02</span>
          <h2>颜色与五行</h2>
        </div>

        <div className="field">
          <span className="field__label">主色</span>
          <button type="button" className="color-field" onClick={() => setPicker('main')}>
            <span className="color-field__swatch" style={swatchStyle(value.main_color, config)} />
            <span className="color-field__main">
              <strong>{value.main_color}</strong>
              <small>{config.colors_by_name[value.main_color]?.element_name}系 · 点击更换</small>
            </span>
            <ChevronDown size={17} />
          </button>
          {errors.main_color && <span className="field__error">{errors.main_color}</span>}
        </div>

        <div className="field">
          <span className="field__label">
            辅色 / 花纹色 <em>选填</em>
          </span>
          <div className="secondary-row">
            {value.secondary_colors.map((c) => (
              <span key={c} className="color-tag">
                <i style={swatchStyle(c, config)} />
                {c}
                <button
                  type="button"
                  aria-label={`移除辅色 ${c}`}
                  onClick={() => handleSecondary(value.secondary_colors.filter((x) => x !== c))}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
            <button type="button" className="color-add" onClick={() => setPicker('secondary')}>
              <Plus size={14} />
              {value.secondary_colors.length ? '修改辅色' : '添加辅色'}
            </button>
          </div>
        </div>

        <div className="field">
          <span className="field__label">
            五行属性 <em>随主色自动匹配，可手动调整</em>
          </span>
          <div className="element-picker">
            {config.element_order.map((el) => {
              const active = value.element === el;
              return (
                <button
                  key={el}
                  type="button"
                  className={`element-option ${active ? 'is-active' : ''}`}
                  style={elementVars(config, el)}
                  onClick={() => onChange({ ...value, element: el as ElementCode })}
                >
                  <ElementSeal element={el} size="sm" variant={active ? 'solid' : 'soft'} />
                  <span>{config.elements[el]?.element_name}</span>
                  {active && <Check size={14} strokeWidth={3} />}
                </button>
              );
            })}
          </div>
          <p className="field-hint">
            {config.elements[value.element]?.element_name}系主色：{config.element_colors[value.element]?.key_colors.join('、')}。手动修正五行会被记录，用于优化后续识别。
          </p>
        </div>
      </section>

      <section className="form-card">
        <div className="form-card__head">
          <span className="form-step">03</span>
          <h2>材质、厚薄与温度</h2>
        </div>

        <div className="field">
          <span className="field__label">材质</span>
          <div className="chip-wrap chip-wrap--tight">
            {materials.map((m) => (
              <button
                key={m}
                type="button"
                className={`chip chip--sm ${value.material === m ? 'is-active' : ''}`}
                onClick={() => onChange({ ...value, material: m })}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field__label">厚薄</span>
          <div className="segmented">
            {config.thicknesses.map((t) => (
              <button
                key={t}
                type="button"
                className={value.thickness === t ? 'is-active' : ''}
                onClick={() => onChange({ ...value, thickness: t as Thickness })}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field__label">适合温度范围</span>
          <div className={`temp-range ${errors.temperature ? 'has-error' : ''}`}>
            <div className="temp-input">
              <input
                type="number"
                inputMode="numeric"
                value={minText}
                onChange={(e) => onTempChange('min', e.target.value)}
                onBlur={() => onTempBlur('min')}
                aria-label="最低适合温度"
              />
              <span>℃</span>
            </div>
            <span className="temp-range__dash">至</span>
            <div className="temp-input">
              <input
                type="number"
                inputMode="numeric"
                value={maxText}
                onChange={(e) => onTempChange('max', e.target.value)}
                onBlur={() => onTempBlur('max')}
                aria-label="最高适合温度"
              />
              <span>℃</span>
            </div>
          </div>
          {errors.temperature ? (
            <span className="field__error">{errors.temperature}</span>
          ) : (
            <p className="field-hint">温度区间用于每日穿搭的厚薄筛选，例如 8—18℃。</p>
          )}
        </div>

        <div className="field">
          <span className="field__label">适合季节</span>
          <div className="chip-wrap">
            {config.seasons.map((s) => (
              <button
                key={s}
                type="button"
                className={`chip ${value.season.includes(s) ? 'is-active' : ''}`}
                onClick={() => toggleSeason(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="form-card">
        <div className="form-card__head">
          <span className="form-step">04</span>
          <h2>风格与场景标签</h2>
          <span className="form-card__count">{value.tags.length}/8</span>
        </div>

        {value.tags.length > 0 && (
          <div className="tag-selected">
            {value.tags.map((t) => (
              <button key={t} type="button" className="tag-pill is-selected" onClick={() => toggleTag(t)}>
                {t}
                <X size={12} />
              </button>
            ))}
          </div>
        )}

        <div className="tag-suggest">
          {suggestedTags
            .filter((t) => !value.tags.includes(t))
            .map((t) => (
              <button key={t} type="button" className="tag-pill" onClick={() => toggleTag(t)}>
                <Plus size={12} />
                {t}
              </button>
            ))}
        </div>

        <div className="tag-add-row">
          <input
            className="input"
            value={customTag}
            onChange={(e) => setCustomTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCustomTag();
              }
            }}
            placeholder="自定义标签，如：通勤、叠穿"
            maxLength={8}
          />
          <button type="button" className="btn btn--soft btn--sm" onClick={addCustomTag}>
            添加
          </button>
        </div>
        {tagHint && <span className="field__error">{tagHint}</span>}
      </section>

      {showStatus && (
        <section className="form-card">
          <div className="form-card__head">
            <span className="form-step">05</span>
            <h2>当前状态</h2>
          </div>
          <div className="segmented">
            {(['可用', '已穿', '停用'] as ClothingStatus[]).map((s) => (
              <button
                key={s}
                type="button"
                className={value.status === s ? 'is-active' : ''}
                onClick={() => onChange({ ...value, status: s })}
              >
                {s}
              </button>
            ))}
          </div>
          <p className="field-hint">「停用」的衣服不会出现在每日穿搭推荐中；「已穿」仍可参与推荐。</p>
        </section>
      )}

      <ColorPickerSheet
        open={picker === 'main'}
        mode="single"
        title="选择主色"
        selected={[value.main_color]}
        onClose={() => setPicker(null)}
        onConfirm={handleMainColor}
      />
      <ColorPickerSheet
        open={picker === 'secondary'}
        mode="multi"
        title="选择辅色 / 花纹色"
        selected={value.secondary_colors}
        max={4}
        onClose={() => setPicker(null)}
        onConfirm={handleSecondary}
      />
    </div>
  );
}
