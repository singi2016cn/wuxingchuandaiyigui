import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface PageHeaderProps {
  title?: ReactNode;
  subtitle?: string;
  right?: ReactNode;
  backTo?: string;
  onBack?: () => void;
  hideBack?: boolean;
}

export function PageHeader({ title, subtitle, right, backTo, onBack, hideBack = false }: PageHeaderProps) {
  const navigate = useNavigate();
  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (backTo) {
      navigate(backTo);
      return;
    }
    navigate(-1);
  };

  return (
    <header className="page-header">
      <div className="page-header__side">
        {!hideBack && (
          <button type="button" className="icon-btn icon-btn--soft" onClick={handleBack} aria-label="返回">
            <ChevronLeft size={20} />
          </button>
        )}
      </div>
      <div className="page-header__center">
        {title && <h1 className="page-header__title">{title}</h1>}
        {subtitle && <p className="page-header__subtitle">{subtitle}</p>}
      </div>
      <div className="page-header__side page-header__side--right">{right}</div>
    </header>
  );
}
