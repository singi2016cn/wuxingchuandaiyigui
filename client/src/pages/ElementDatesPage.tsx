import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, ChevronRight, Info, Plus, RotateCcw, ShieldCheck } from 'lucide-react';
import { api, errorMessage } from '../api';
import { useApp } from '../context';
import type { ElementCode, ElementDateEntry } from '../types';
import { addDays, monthDay, toDateStr } from '../utils';
import { PageHeader } from '../components/PageHeader';
import { Sheet } from '../components/Sheet';
import { ElementSeal, elementVars } from '../components/ElementSeal';

interface RangeResponse {
  start_date: string;
  end_date: string;
  official_range: { start: string; end: string };
  today: string;
  items: ElementDateEntry[];
}

export function ElementDatesPage() {
  const { config, toast } = useApp();
  const [searchParams] = useSearchParams();
  const today = toDateStr(new Date());
  const paramDate = searchParams.get('date');
  const selectedDate = paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate) ? paramDate : today;

  const [items, setItems] = useState<ElementDateEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<ElementDateEntry | null>(null);
  const [pickedElement, setPickedElement] = useState<ElementCode>('water');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addDate, setAddDate] = useState(selectedDate);
  const [addElement, setAddElement] = useState<ElementCode>('water');
  const [addSaving, setAddSaving] = useState(false);
  const scrolledRef = useRef(false);

  const range = useMemo(() => {
    const official = config.server.official_range;
    return { start: addDays(official.start, -3), end: addDays(official.end, 10) };
  }, [config.server.official_range]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get<RangeResponse>(`/api/element-date?start_date=${range.start}&end_date=${range.end}`);
      setItems(res.items);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [range.start, range.end]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (loading || scrolledRef.current || !items.length) return;
    scrolledRef.current = true;
    const timer = window.setTimeout(() => {
      document.getElementById(`date-row-${selectedDate}`)?.scrollIntoView({ block: 'center' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [loading, items, selectedDate]);

  const counts = useMemo(() => {
    const c = { official: 0, manual: 0, calculated: 0 };
    for (const it of items) c[it.source] += 1;
    return c;
  }, [items]);

  const openEdit = (entry: ElementDateEntry) => {
    setEditing(entry);
    setPickedElement(entry.element);
  };

  const openAdd = () => {
    setAddDate(selectedDate);
    setAddElement('water');
    setAddOpen(true);
  };

  const saveEdit = async () => {
    if (!editing || saving) return;
    setSaving(true);
    try {
      if (editing.id) {
        await api.put(`/api/element-date/${editing.id}`, { element: pickedElement });
      } else {
        await api.post('/api/element-date', { date: editing.date, element: pickedElement });
      }
      toast(`${monthDay(editing.date)} 已设为${config.elements[pickedElement].element_name}日`, 'success');
      setEditing(null);
      await load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const resetEdit = async () => {
    if (!editing?.id || resetting) return;
    setResetting(true);
    try {
      const res = await api.del<{ action: string; entry: ElementDateEntry }>(`/api/element-date/${editing.id}`);
      toast(res.action === 'restored_official' ? '已恢复为官方日期表数据' : '已移除手动覆盖，恢复为规则推算', 'success');
      setEditing(null);
      await load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setResetting(false);
    }
  };

  const saveAdd = async () => {
    if (addSaving) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(addDate)) {
      toast('请选择要新增的日期', 'warning');
      return;
    }
    setAddSaving(true);
    try {
      await api.post('/api/element-date', { date: addDate, element: addElement });
      toast(`${monthDay(addDate)} 已设为${config.elements[addElement].element_name}日并标为手动维护`, 'success');
      setAddOpen(false);
      await load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setAddSaving(false);
    }
  };

  const renderElementOptions = (selected: ElementCode, onPick: (el: ElementCode) => void) => (
    <div className="element-cards">
      {config.element_order.map((el) => {
        const active = selected === el;
        return (
          <button
            key={el}
            type="button"
            className={`element-card ${active ? 'is-active' : ''}`}
            style={elementVars(config, el)}
            onClick={() => onPick(el)}
            aria-pressed={active}
          >
            <ElementSeal element={el} size="md" variant={active ? 'solid' : 'soft'} />
            <span className="element-card__name">{config.elements[el].element_name}日</span>
            <span className="element-card__colors">{config.element_colors[el].key_colors.slice(0, 2).join('、')}</span>
            {active && (
              <span className="element-card__check">
                <Check size={12} strokeWidth={3} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  const editNote = editing
    ? editing.source === 'official'
      ? '这是官方日期表数据。保存后会覆盖为手动维护值，每日穿搭立即按新值计算；之后仍可恢复官方值。'
      : editing.source === 'manual'
        ? '当前为手动维护值。修改后会继续标记为手动维护，也可随时恢复官方值或规则推算值。'
        : '该日期不在官方日期表中，当前显示的是 12 日循环推算值。保存后会写入日期表并标记为手动维护。'
    : '';

  let prevMonth = '';

  return (
    <div className="page dates-page">
      <PageHeader title="日期五行管理" subtitle="官方表优先 · 推算兜底 · 可手动覆盖" backTo="/me" />

      <div className="rule-banner">
        <span className="rule-banner__icon">
          <ShieldCheck size={19} />
        </span>
        <p>
          每日穿搭以这里维护的日期表为准。<b>官方日期表</b>优先；表外日期按 12 日循环推算，仅作默认值，可随时新增或覆盖为<b>手动维护</b>。
        </p>
      </div>

      <div className="dates-toolbar">
        <p>
          共 {items.length} 天 · 官方 {counts.official} · 手动 {counts.manual} · 推算 {counts.calculated}
        </p>
        <button type="button" className="btn btn--primary btn--sm" onClick={openAdd}>
          <Plus size={15} />
          新增日期
        </button>
      </div>

      {loading && !items.length && (
        <div className="dates-skeleton">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="skeleton skeleton--row" />
          ))}
        </div>
      )}

      {error && !items.length && (
        <section className="state-card state-card--compact">
          <p>{error}</p>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => void load()}>
            重新加载
          </button>
        </section>
      )}

      {items.length > 0 && (
        <div className={`dates-list ${loading ? 'is-refreshing' : ''}`}>
          {items.map((entry) => {
            const monthKey = entry.date.slice(0, 7);
            const showMonth = monthKey !== prevMonth;
            prevMonth = monthKey;
            const [y, m] = monthKey.split('-');
            const isSelected = entry.date === selectedDate;
            const isToday = entry.date === today;
            return (
              <div key={entry.date} className="dates-group">
                {showMonth && (
                  <h2 className="month-label">
                    {y}年{Number(m)}月
                  </h2>
                )}
                <button
                  id={`date-row-${entry.date}`}
                  type="button"
                  className={`date-row ${isSelected ? 'is-selected' : ''} ${isToday ? 'is-today' : ''} ${entry.source === 'calculated' ? 'is-calculated' : ''}`}
                  onClick={() => openEdit(entry)}
                  aria-label={`编辑 ${entry.date} ${entry.weekday} ${entry.element_name}日`}
                >
                  <span className="date-row__date">
                    <strong>{monthDay(entry.date)}</strong>
                    <small>
                      {entry.weekday}
                      {isToday ? ' · 今天' : isSelected ? ' · 已选' : ''}
                    </small>
                  </span>
                  <span className="date-row__lunar">{entry.lunar_date || '农历未录'}</span>
                  <span className="date-row__element" style={elementVars(config, entry.element)}>
                    <ElementSeal element={entry.element} size="xs" variant="solid" />
                    {entry.element_name}日
                  </span>
                  <span className={`source-pill source-pill--${entry.source}`}>{entry.source_label}</span>
                  <ChevronRight size={15} className="date-row__chevron" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <p className="dates-foot">修改日期五行后，对应日期的每日穿搭推荐会在下次打开时按新值重新生成。</p>

      <Sheet
        open={Boolean(editing)}
        onClose={() => !saving && !resetting && setEditing(null)}
        title={editing ? `${monthDay(editing.date)} ${editing.weekday}` : ''}
        subtitle={editing ? `${editing.date}${editing.lunar_date ? ` · 农历${editing.lunar_date}` : ''}` : undefined}
        footer={
          editing ? (
            <div className="sheet-actions">
              {editing.stored && editing.source === 'manual' && (
                <button type="button" className="btn btn--ghost" onClick={() => void resetEdit()} disabled={saving || resetting}>
                  <RotateCcw size={15} />
                  {resetting ? '恢复中…' : '恢复默认'}
                </button>
              )}
              <button type="button" className="btn btn--primary btn--grow" onClick={() => void saveEdit()} disabled={saving || resetting}>
                {saving ? '保存中…' : '保存修改'}
              </button>
            </div>
          ) : undefined
        }
      >
        {editing && (
          <div className="element-edit">
            <div className="element-edit__current">
              <span>当前五行</span>
              <span className={`source-pill source-pill--${editing.source}`}>{editing.source_label}</span>
              <strong style={elementVars(config, editing.element)}>
                <ElementSeal element={editing.element} size="sm" />
                {editing.element_name}日
              </strong>
            </div>
            <div className="field">
              <span className="field__label">修改为</span>
              {renderElementOptions(pickedElement, setPickedElement)}
            </div>
            <div className="element-edit__note">
              <Info size={15} />
              <p>{editNote}</p>
            </div>
          </div>
        )}
      </Sheet>

      <Sheet
        open={addOpen}
        onClose={() => !addSaving && setAddOpen(false)}
        title="新增 / 覆盖日期五行"
        subtitle="写入后来源标记为手动维护，优先级高于官方表与推算"
        footer={
          <div className="sheet-actions">
            <button type="button" className="btn btn--ghost" onClick={() => setAddOpen(false)} disabled={addSaving}>
              取消
            </button>
            <button type="button" className="btn btn--primary btn--grow" onClick={() => void saveAdd()} disabled={addSaving}>
              {addSaving ? '保存中…' : '保存日期'}
            </button>
          </div>
        }
      >
        <div className="element-edit">
          <label className="field">
            <span className="field__label">日期</span>
            <input className="input" type="date" value={addDate} onChange={(e) => setAddDate(e.target.value)} />
          </label>
          <div className="field">
            <span className="field__label">五行</span>
            {renderElementOptions(addElement, setAddElement)}
          </div>
          <div className="element-edit__note">
            <Info size={15} />
            <p>如果所选日期已存在于官方表或手动表中，保存后会覆盖原值并标记为手动维护。选择官方表之外的日期即可补充新的日期五行。</p>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
