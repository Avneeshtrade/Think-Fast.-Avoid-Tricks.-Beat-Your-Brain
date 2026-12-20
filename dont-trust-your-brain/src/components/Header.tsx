import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';

interface HeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backLabel?: string;
  right?: ReactNode;
}

export function Header({ title, subtitle, onBack, backLabel = 'Back', right }: HeaderProps) {
  return (
    <header className="page-header">
      <div className="page-header__side">
        {onBack && (
          <button type="button" className="icon-button" onClick={onBack} aria-label={backLabel} title={backLabel}>
            <ArrowLeft size={22} />
          </button>
        )}
      </div>
      <div className="page-header__titles">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div className="page-header__side page-header__side--right">{right}</div>
    </header>
  );
}
