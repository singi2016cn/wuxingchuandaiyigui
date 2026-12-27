import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { api, errorMessage } from '../api';
import { useApp } from '../context';
import type { Clothing, ClothingFormValue } from '../types';
import { formFromClothing, formatDateTimeShort, payloadFromForm, swatchStyle } from '../utils';
import { PageHeader } from '../components/PageHeader';
import { ClothingImage } from '../components/ClothingImage';
import { ClothingForm } from '../components/ClothingForm';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ColorDot, ElementSeal, elementVars } from '../components/ElementSeal';

function validateForm(v: ClothingFormValue): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!v.name.trim()) errors.name = '请填写衣服名称';
  if (v.temperature_min < -30 || v.temperature_min > 45 || v.temperature_max < -30 || v.temperature_max > 45) {
    errors.temperature = '温度应在 -30℃ 到 45℃ 之间';
  } else if (v.temperature_min > v.temperature_max) {
    errors.temperature = '最低适合温度不能高于最高适合温度';
  }
  return errors;
}

export function ItemDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { config, toast, refreshProfile } = useApp();
  const [item, setItem] = useState<Clothing | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<ClothingFormValue | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.get<Clothing>(`/api/clothing/${encodeURIComponent(id)}`);
      setItem(res);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const startEdit = () => {
    if (!item) return;
    setForm(formFromClothing(item));
    setErrors({});
    setEditing(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    if (saving) return;
    setEditing(false);
    setErrors({});
  };

  const saveEdit = async () => {
    if (!form || !item || saving) return;
    const nextErrors = validateForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      toast('请先修正标红的字段', 'warning');
      return;
    }
    setSaving(true);
    try {
      const updated = await api.put<Clothing>(`/api/clothing/${encodeURIComponent(item.id)}`, payloadFromForm(form));
      setItem(updated);
      setEditing(false);
      toast('修改已保存，今日推荐会按新信息更新', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (nextStatus: Clothing['status']) => {
    if (!item || busy) return;
    setBusy(true);
    try {
      const updated = await api.put<Clothing>(`/api/clothing/${encodeURIComponent(item.id)}`, { status: nextStatus });
      setItem(updated);
      if (nextStatus === '已穿') toast(`「${updated.name}」已标记为已穿`, 'success');
      else if (nextStatus === '可用') toast(item.status === '停用' ? '已恢复使用' : '已取消已穿标记', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const deleteItem = async () => {
    if (!item || deleting) return;
    setDeleting(true);
    try {
      await api.del(`/api/clothing/${encodeURIComponent(item.id)}`);
      toast(`已从衣柜移除「${item.name}」`, 'success');
      await refreshProfile();
      navigate('/wardrobe', { replace: true });
    } catch (err) {
      toast(errorMessage(err), 'error');
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="page detail-page">
        <PageHeader title="衣服详情" backTo="/wardrobe" />
        <div className="skeleton skeleton--photo" />
        <div className="skeleton skeleton--rules" />
      </div>
    );
  }

  if (!item || loadError) {
    return (
      <div className="page detail-page">
        <PageHeader title="衣服详情" backTo="/wardrobe" />
        <section className="state-card">
          <h3>没有找到这件衣服</h3>
          <p>{loadError || '它可能已经被删除。'}</p>
          <button type="button" className="btn btn--primary" onClick={() => navigate('/wardrobe')}>
            返回衣柜
          </button>
        </section>
      </div>
    );
  }

  if (editing && form) {
    return (
      <div className="page detail-page detail-page--edit">
        <PageHeader title="编辑衣服" subtitle="修改后保存，推荐会立即更新" onBack={cancelEdit} />
        <div className="detail-edit">
          <div className="edit-photo" style={elementVars(config, item.element)}>
            <ClothingImage
              src={item.image_url}
              alt={item.name}
              subCategory={item.sub_category}
              mainColor={item.main_color}
              colorHex={item.main_color_hex}
              element={item.element}
              className="edit-photo__img"
              eager
            />
            <span className="edit-photo__label">当前图片</span>
          </div>
          <ClothingForm value={form} onChange={setForm} errors={errors} showStatus />
        </div>
        <div className="confirm-bar">
          <button type="button" className="btn btn--ghost confirm-bar__retry" onClick={cancelEdit} disabled={saving}>
            <X size={16} />
            取消
          </button>
          <button type="button" className="btn btn--primary confirm-bar__save" onClick={() => void saveEdit()} disabled={saving}>
            <Check size={17} />
            {saving ? '保存中…' : '保存修改'}
          </button>
        </div>
      </div>
    );
  }

  const statusAction: { label: string; next: Clothing['status'] } =
    item.status === '停用'
      ? { label: '恢复可用', next: '可用' }
      : item.status === '已穿'
        ? { label: '取消已穿', next: '可用' }
        : { label: '标记已穿', next: '已穿' };

  return (
    <div className="page detail-page">
      <PageHeader
        title="衣服详情"
        backTo="/wardrobe"
        right={
          <button type="button" className="icon-btn icon-btn--soft" onClick={startEdit} aria-label="编辑衣服">
            <Pencil size={17} />
          </button>
        }
      />

      <div className="detail-content">
        <div className="detail-media">
        <section className="detail-photo" style={elementVars(config, item.element)}>
          <ClothingImage
            src={item.image_url}
            alt={item.name}
            subCategory={item.sub_category}
            mainColor={item.main_color}
            colorHex={item.main_color_hex}
            element={item.element}
            className="detail-photo__img"
            eager
          />
          <span className={`detail-status detail-status--${item.status}`}>{item.status}</span>
          <span className="detail-photo__element">
            <ElementSeal element={item.element} size="sm" variant="solid" />
            {item.element_name}系
          </span>
        </section>
        </div>

        <div className="detail-info">
        <section className="detail-title">
          <p className="eyebrow">ITEM · {item.id}</p>
          <h1>{item.name}</h1>
          {item.tags.length > 0 && (
            <div className="detail-tag-list">
              {item.tags.map((t) => (
                <span key={t} className="tag-pill is-static">
                  {t}
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="detail-card">
          <div className="detail-grid">
            <div className="detail-cell">
              <span>具体品类</span>
              <strong>{item.sub_category}</strong>
              <small>{item.category_name}</small>
            </div>
            <div className="detail-cell">
              <span>穿搭部位</span>
              <strong>{item.body_part_name}</strong>
              <small>参与每日穿搭的部位匹配</small>
            </div>
            <div className="detail-cell detail-cell--wide">
              <span>颜色</span>
              <div className="detail-colors">
                <span className="color-tag">
                  <i style={swatchStyle(item.main_color, config)} />
                  {item.main_color}
                  <em>主色</em>
                </span>
                {item.secondary_colors.map((c) => (
                  <span key={c} className="color-tag">
                    <i style={swatchStyle(c, config)} />
                    {c}
                    <em>辅色</em>
                  </span>
                ))}
                {item.secondary_colors.length === 0 && <small className="detail-muted">无辅色</small>}
              </div>
            </div>
            <div className="detail-cell">
              <span>五行属性</span>
              <strong className="detail-element">
                <ElementSeal element={item.element} size="xs" />
                {item.element_name}
              </strong>
              <small>{config.element_colors[item.element]?.key_colors.join('、')}</small>
            </div>
            <div className="detail-cell">
              <span>材质 / 厚薄</span>
              <strong>
                {item.material} · {item.thickness}
              </strong>
            </div>
            <div className="detail-cell">
              <span>适合温度</span>
              <strong>
                {item.temperature_min}—{item.temperature_max}℃
              </strong>
            </div>
            <div className="detail-cell">
              <span>适合季节</span>
              <strong>{item.season.length ? item.season.join('、') : '不限'}</strong>
            </div>
            <div className="detail-cell">
              <span>当前状态</span>
              <strong>{item.status}</strong>
            </div>
            <div className="detail-cell">
              <span>录入时间</span>
              <strong>{formatDateTimeShort(item.created_at)}</strong>
            </div>
          </div>
        </section>

        {item.status === '停用' && (
          <p className="detail-paused-tip">这件衣服已停用，不会参与每日穿搭推荐。需要时点击下方「恢复可用」。</p>
        )}
        </div>
      </div>

      <div className="detail-actions">
        <button type="button" className="btn btn--primary" onClick={() => void changeStatus(statusAction.next)} disabled={busy}>
          <Check size={17} />
          {statusAction.label}
        </button>
        <button type="button" className="btn btn--outline" onClick={startEdit} disabled={busy}>
          <Pencil size={16} />
          编辑
        </button>
        <button type="button" className="btn btn--danger-outline detail-actions__delete" onClick={() => setConfirmOpen(true)} disabled={busy} aria-label="删除衣服">
          <Trash2 size={17} />
          删除
        </button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="删除这件衣服？"
        description={`「${item.name}」删除后无法恢复，今日穿搭推荐会立即重新计算。`}
        confirmText="确认删除"
        danger
        loading={deleting}
        onConfirm={() => void deleteItem()}
        onClose={() => setConfirmOpen(false)}
      />
    </div>
  );
}
