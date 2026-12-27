import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';
import { api, errorMessage } from './api';
import type { AppConfig, Profile } from './types';

type ToastTone = 'default' | 'success' | 'warning' | 'error';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface AppContextValue {
  config: AppConfig;
  profile: Profile;
  setProfile: (p: Profile) => void;
  refreshProfile: () => Promise<Profile | null>;
  toast: (message: string, tone?: ToastTone) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [profile, setProfileState] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(0);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [cfg, prof] = await Promise.all([api.get<AppConfig>('/api/config'), api.get<Profile>('/api/profile')]);
      setConfig(cfg);
      setProfileState(prof);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toast = useCallback((message: string, tone: ToastTone = 'default') => {
    toastSeq.current += 1;
    const id = toastSeq.current;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const prof = await api.get<Profile>('/api/profile');
      setProfileState(prof);
      return prof;
    } catch {
      return null;
    }
  }, []);

  const value = useMemo<AppContextValue | null>(() => {
    if (!config || !profile) return null;
    return { config, profile, setProfile: setProfileState, refreshProfile, toast };
  }, [config, profile, refreshProfile, toast]);

  if (loadError) {
    return (
      <div className="splash">
        <div className="splash__seal">五</div>
        <h1 className="splash__title">五色衣橱</h1>
        <p className="splash__error">{loadError}</p>
        <button className="btn btn--primary" onClick={() => void load()}>
          重新加载
        </button>
      </div>
    );
  }

  if (!value) {
    return (
      <div className="splash">
        <div className="splash__seal">五</div>
        <h1 className="splash__title">五色衣橱</h1>
        <p className="splash__sub">正在整理今日衣橱…</p>
        <div className="splash__dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </div>
    );
  }

  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="toast-viewport" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.tone}`} role="status">
            {t.tone === 'success' ? (
              <CheckCircle2 size={17} />
            ) : t.tone === 'warning' ? (
              <TriangleAlert size={17} />
            ) : t.tone === 'error' ? (
              <AlertCircle size={17} />
            ) : (
              <Info size={17} />
            )}
            <span>{t.message}</span>
            <button
              className="toast__close"
              aria-label="关闭提示"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
