import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { Sheet } from './Sheet';
import { ElementSeal, elementVars } from './ElementSeal';
import { useApp } from '../context';
import { swatchStyle } from '../utils';

interface ColorPickerSheetProps {
  open: boolean;
  mode: 'single' | 'multi';
  title: string;
  subtitle?: string;
  selected: string[];
  max?: number;
  onClose: () => void;
  onConfirm: (colors: string[]) => void;
}

export function ColorPickerSheet({ open, mode, title, subtitle, selected, max = 4, onClose, onConfirm }: ColorPickerSheetProps) {
  const { config } = useApp();
  const [draft, setDraft] = useState<string[]>(selected);

  useEffect(() => {
    if (open) setDraft(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = (name: string) => {
    if (mode === 'single') {
      onConfirm([name]);
      return;
    }
    setDraft((prev) => {
      if (prev.includes(name)) return prev.filter((c) => c !== name);
      if (prev.length >= max) return [...prev.slice(1), name];
      return [...prev, name];
    });
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle || (mode === 'single' ? '选择最接近衣服大面积的颜色' : `可多选，最多 ${max} 个辅色 / 花纹色`)}
      tall
      footer={
        mode === 'multi' ? (
          <div className="sheet-actions">
            <button type="button" className="btn btn--ghost" onClick={() => setDraft([])}>
              清空
            </button>
            <button type="button" className="btn btn--primary btn--grow" onClick={() => onConfirm(draft)}>
              确定{draft.length ? `（${draft.length}）` : ''}
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="color-picker">
        {config.element_order.map((el) => {
          const info = config.element_colors[el];
          return (
            <section key={el} className="color-group" style={elementVars(config, el)}>
              <header className="color-group__head">
                <ElementSeal element={el} size="sm" />
                <div>
                  <strong>{info.element_name}系</strong>
                  <span>{info.key_colors.join(' · ')}</span>
                </div>
              </header>
              <div className="color-grid">
                {info.color_items.map((c) => {
                  const active = mode === 'single' ? selected[0] === c.name : draft.includes(c.name);
                  return (
                    <button
                      key={c.name}
                      type="button"
                      className={`color-option ${active ? 'is-active' : ''}`}
                      onClick={() => toggle(c.name)}
                      aria-pressed={active}
                    >
                      <span className="color-option__swatch" style={swatchStyle(c.name, config)}>
                        {active && <Check size={15} strokeWidth={3} />}
                      </span>
                      <span className="color-option__name">{c.name}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </Sheet>
  );
}
