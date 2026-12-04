import { Eye, EyeOff, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { InputHTMLAttributes } from 'react';

export function Brand() {
  return <div className="brand">
    <span className="brand-icon"><ShieldCheck size={21} strokeWidth={2.15} /></span>
    <span>Hacore <span className="brand-suffix">Auth</span></span>
  </div>;
}

export function accountInitials(fullName: string) {
  return fullName.trim().split(/\s+/).slice(-2).map((word) => [...word][0]).join('').toLocaleUpperCase('vi');
}

export function ThemeToggle() {
  const [dark, setDark] = useState(() => {
    const stored = localStorage.getItem('hacore-theme');
    return stored ? stored === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);

  return <button type="button" className="icon-button" aria-label={dark ? 'Bật giao diện sáng' : 'Bật giao diện tối'}
    onClick={() => {
      localStorage.setItem('hacore-theme', dark ? 'light' : 'dark');
      setDark(!dark);
    }}>
    {dark ? <Sun size={18} /> : <Moon size={18} />}
  </button>;
}

export function Field({ label, error, hint, type = 'text', ...props }: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const password = type === 'password';

  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <div className="input-wrap">
      <input {...props} id={id} type={password && visible ? 'text' : type} data-password={password}
        aria-invalid={!!error} aria-describedby={error || hint ? `${id}-detail` : undefined} />
      {password && <button className="reveal" type="button" onClick={() => setVisible(!visible)}
        aria-label={`${visible ? 'Ẩn' : 'Hiện'} ${label.toLowerCase()}`}>
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>}
    </div>
    {error || hint ? <p id={`${id}-detail`} className={error ? 'field-error' : 'muted text-sm'}>{error ?? hint}</p> : null}
  </div>;
}
