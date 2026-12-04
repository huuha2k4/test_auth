import { Eye, EyeOff, Moon, Sun } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';

export function accountInitials(fullName: string) {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => [...word][0])
    .slice(-2)
    .join('')
    .toLocaleUpperCase('vi');
}

export function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <div className="brand">
      <img src="/hahome-mark.png" alt="" className="brand-logo" width={36} height={36} />
      <span className="brand-copy">
        <span className="brand-name">HaHome</span>
        {subtitle && <span className="brand-subtitle">{subtitle}</span>}
      </span>
    </div>
  );
}

export function ThemeToggle() {
  const [dark, setDark] = useState(() => localStorage.getItem('test-auth-theme') === 'dark');

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);

  return (
    <button
      type="button"
      className="icon-button"
      aria-label={dark ? 'Bật giao diện sáng' : 'Bật giao diện tối'}
      title={dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
      onClick={() => {
        const next = !dark;
        localStorage.setItem('test-auth-theme', next ? 'dark' : 'light');
        setDark(next);
      }}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

export function Field({
  label,
  error,
  hint,
  icon,
  hideLabel = false,
  type = 'text',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
  icon?: ReactNode;
  hideLabel?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const password = type === 'password';

  return (
    <div className="field">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : undefined}>
        {label}
      </label>
      <div className="input-wrap">
        {icon && (
          <span className="input-icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <input
          {...props}
          id={id}
          type={password && visible ? 'text' : type}
          data-password={password}
          data-has-icon={!!icon}
          aria-invalid={!!error}
          aria-describedby={error || hint ? `${id}-detail` : undefined}
        />
        {password && (
          <button
            className="reveal"
            type="button"
            onClick={() => setVisible(!visible)}
            aria-label={`${visible ? 'Ẩn' : 'Hiện'} ${label.toLowerCase()}`}
          >
            {visible ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </div>
      {error || hint ? (
        <p id={`${id}-detail`} className={error ? 'field-error' : 'field-hint'}>
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}
