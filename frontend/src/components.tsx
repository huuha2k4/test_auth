import { Eye, EyeOff, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-icon" aria-hidden="true">
        <ShieldCheck size={20} strokeWidth={2.2} />
      </span>
      <span className="brand-wordmark">
        Test <span className="brand-suffix">Auth</span>
      </span>
    </div>
  );
}

export function ThemeToggle() {
  const [dark, setDark] = useState(() => {
    const stored = localStorage.getItem('test-auth-theme');
    return stored ? stored === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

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
  type = 'text',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
  icon?: ReactNode;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const password = type === 'password';

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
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
