import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ImageOff, RefreshCw, Save, Sparkles, X } from 'lucide-react';
import { api, errorMessage } from '../api';
import { useApp } from '../context';
import type { ClothingFormValue, RecognitionResult } from '../types';
import { formFromRecognition, payloadFromForm } from '../utils';
import { PageHeader } from '../components/PageHeader';
import { ClothingForm } from '../components/ClothingForm';
import { ClothingImage } from '../components/ClothingImage';
import { PENDING_DRAFTS_KEY } from './CapturePage';

function readQueue(): string[] {
  try {
    const raw = sessionStorage.getItem(PENDING_DRAFTS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function validateForm(v: ClothingFormValue): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!v.name.trim()) errors.name = '请填写衣服名称';
  if (!v.main_color) errors.main_color = '请选择主色';
  if (!v.sub_category) errors.sub_category = '请选择具体品类';
  if (!Number.isFinite(v.temperature_min) || !Number.isFinite(v.temperature_max)) {
    errors.temperature = '请填写适合温度范围';
  } else if (v.temperature_min < -30 || v.temperature_min > 45 || v.temperature_max < -30 || v.temperature_max > 45) {
    errors.temperature = '温度应在 -30℃ 到 45℃ 之间';
  } else if (v.temperature_min > v.temperature_max) {
    errors.temperature = '最低适合温度不能高于最高适合温度';
  }
  return errors;
}

export function ConfirmPage() {
  const { draftId = '' } = useParams();
  const navigate = useNavigate();
  const { config, toast, refreshProfile } = useApp();
  const [draft, setDraft] = useState<RecognitionResult | null>(null);
  const [form, setForm] = useState<ClothingFormValue | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [reRecognizing, setReRecognizing] = useState(false);
  const [queue, setQueue] = useState<string[]>(() => readQueue().filter((id) => id !== draftId));

  useEffect(() => {
    setQueue(readQueue().filter((id) => id !== draftId));
  }, [draftId]);

  const loadDraft = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.get<RecognitionResult>(`/api/clothing/drafts/${encodeURIComponent(draftId)}`);
      setDraft(res);
      setForm(formFromRecognition(res, config));
      setErrors({});
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [draftId, config]);

  useEffect(() => {
    void loadDraft();
  }, [loadDraft]);

  const notes = useMemo(() => {
    if (!draft) return [];
    if (draft.notes?.length) return draft.notes;
    return ['识别结果仅作建议，请核对品类、主色、五行与厚薄后再保存。'];
  }, [draft]);

  const cancelCurrent = async () => {
    if (saving || reRecognizing) return;
    try {
      await api.del(`/api/clothing/drafts/${encodeURIComponent(draftId)}`);
    } catch {
      /* 草稿清理失败不阻塞流程 */
    }
    const remaining = readQueue().filter((id) => id !== draftId);
    if (remaining.length) {
      sessionStorage.setItem(PENDING_DRAFTS_KEY, JSON.stringify(remaining.slice(1)));
      toast('已跳过这一件，继续确认下一件', 'default');
      navigate(`/confirm/${remaining[0]}`, { replace: true });
    } else {
      sessionStorage.removeItem(PENDING_DRAFTS_KEY);
      toast('已取消本次录入', 'default');
      navigate('/capture', { replace: true });
    }
  };

  const reRecognize = async () => {
    if (!draft || saving || reRecognizing) return;
    setReRecognizing(true);
    try {
      const res = await api.post<RecognitionResult>(`/api/clothing/drafts/${encodeURIComponent(draftId)}/re-recognize`);
      setDraft(res);
      setForm(formFromRecognition(res, config));
      setErrors({});
      toast('已重新识别，请核对结果', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setReRecognizing(false);
    }
  };

  const save = async () => {
    if (!draft || !form || saving) return;
    const nextErrors = validateForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      toast('请先修正标红的字段', 'warning');
      window.setTimeout(() => {
        document.querySelector('.field__error')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 50);
      return;
    }
    setSaving(true);
    try {
      const res = await api.post<{ id: string; corrections_recorded?: number }>('/api/clothing', {
        ...payloadFromForm(form),
        draft_id: draft.draft_id,
        image_url: draft.image_url,
      });
      const remaining = readQueue().filter((id) => id !== draftId);
      const corrections = res.corrections_recorded || 0;
      toast(corrections > 0 ? `已存入衣柜，并记录 ${corrections} 条人工修正` : '已存入衣柜，今日推荐已更新', 'success');
      void refreshProfile();
      if (remaining.length) {
        sessionStorage.setItem(PENDING_DRAFTS_KEY, JSON.stringify(remaining.slice(1)));
        navigate(`/confirm/${remaining[0]}`, { replace: true });
      } else {
        sessionStorage.removeItem(PENDING_DRAFTS_KEY);
        navigate('/', { replace: true });
      }
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const busy = saving || reRecognizing;

  return (
    <div className="page confirm-page">
      <PageHeader
        title="确认识别结果"
        subtitle="第 2 步 / 共 2 步 · 可修改全部信息"
        onBack={() => void cancelCurrent()}
        right={queue.length > 0 ? <span className="queue-chip">还有 {queue.length} 件待确认</span> : undefined}
      />

      {loading && (
        <div className="confirm-skeleton">
          <div className="skeleton skeleton--photo" />
          <div className="skeleton skeleton--rules" />
          <div className="skeleton skeleton--outfit" />
        </div>
      )}

      {!loading && loadError && (
        <section className="state-card">
          <div className="state-card__icon state-card__icon--warn">
            <ImageOff size={24} />
          </div>
          <h3>识别结果已失效</h3>
          <p>{loadError}</p>
          <div className="state-card__actions">
            <button type="button" className="btn btn--primary" onClick={() => void loadDraft()}>
              重试
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/capture', { replace: true })}>
              重新上传
            </button>
          </div>
        </section>
      )}

      {!loading && draft && form && (
        <>
          <div className="confirm-content">
            <div className="confirm-media">
            <section className="confirm-photo">
              <ClothingImage
                src={draft.image_url}
                alt={draft.filename || '待确认的衣服图片'}
                subCategory={form.sub_category}
                mainColor={form.main_color}
                colorHex={draft.main_color_hex}
                element={form.element}
                className="confirm-photo__img"
                eager
              />
              <span className="confirm-photo__badge">
                <Sparkles size={13} />
                识别建议 · 请核对
              </span>
              <span className="confirm-photo__source">
                {draft.source_label}
                {draft.confidence && (
                  <>
                    {' '}· 品类把握 {Math.round((draft.confidence.category || 0) * 100)}% · 颜色把握{' '}
                    {Math.round((draft.confidence.color || 0) * 100)}%
                  </>
                )}
              </span>
            </section>

            <section className="confirm-summary">
              <div className="confirm-summary__title">
                <span className="confirm-summary__dot" />
                <p>
                  当前识别：<b>{form.main_color}{form.sub_category}</b> · {config.body_parts[form.body_part]?.name} ·{' '}
                  {config.elements[form.element]?.element_name}（{form.thickness}）
                </p>
              </div>
              <ul className="confirm-notes">
                {notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              {draft.filename && (
                <p className="confirm-file">
                  <span>原图</span>
                  {draft.filename}
                </p>
              )}
            </section>
            </div>

            <ClothingForm value={form} onChange={setForm} errors={errors} />
          </div>

          <div className="confirm-bar">
            <button type="button" className="btn btn--soft confirm-bar__retry" onClick={() => void reRecognize()} disabled={busy}>
              <RefreshCw size={16} className={reRecognizing ? 'spin' : ''} />
              {reRecognizing ? '识别中…' : '重新识别'}
            </button>
            <button type="button" className="btn btn--primary confirm-bar__save" onClick={() => void save()} disabled={busy}>
              <Save size={16} />
              {saving ? '保存中…' : '保存到衣柜'}
            </button>
            <button type="button" className="btn btn--text confirm-bar__cancel" onClick={() => void cancelCurrent()} disabled={busy}>
              <X size={15} />
              取消
            </button>
          </div>
        </>
      )}
    </div>
  );
}
