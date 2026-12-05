import { zodResolver } from '@hookform/resolvers/zod';
import {
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  Lock,
  LogIn,
  Mail,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { errorMessage, register } from './api';
import hahomeBanner from './assets/hahome-banner.jpg';
import { Brand, Field, ThemeToggle } from './components';
import { useSession } from './session';

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(255, 'Email chỉ được dài tối đa 255 ký tự.')
  .pipe(z.email({ error: 'Địa chỉ email không hợp lệ.' }));
const password = z
  .string()
  .min(1, 'Vui lòng nhập mật khẩu.')
  .refine((value) => new TextEncoder().encode(value).length <= 72, 'Mật khẩu chỉ được dài tối đa 72 byte UTF-8.');

const loginSchema = z.object({ email, password });

const registrationSchema = z
  .object({
    fullName: z.string().trim().min(1, 'Vui lòng nhập họ và tên.').max(100, 'Họ và tên chỉ được dài tối đa 100 ký tự.'),
    email,
    password: password.refine((value) => [...value].length >= 8, 'Mật khẩu cần ít nhất 8 ký tự.'),
    confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận không khớp.',
  });

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth-split">
      <aside className="auth-showcase" aria-label="HaHome - Không gian số của riêng bạn">
        <img src={hahomeBanner} alt="HaHome - Không gian số của riêng bạn" className="showcase-image" />
      </aside>

      <main className="auth-panel">
        <header className="auth-panel-header">
          <div className="mobile-brand">
            <Brand />
          </div>
          <ThemeToggle />
        </header>

        <div className="auth-panel-body">
          <section className="auth-panel-inner">{children}</section>
        </div>
      </main>
    </div>
  );
}

function FormNotice({ error, success }: { error?: string; success?: string }) {
  if (error) {
    return (
      <div className="notice notice-error" role="alert">
        <CircleAlert size={18} />
        <span>{error}</span>
      </div>
    );
  }
  if (success) {
    return (
      <div className="notice notice-success" role="status">
        <CircleCheck size={18} />
        <span>{success}</span>
      </div>
    );
  }
  return null;
}

const REMEMBERED_EMAIL_KEY = 'hahome-remembered-email';

export function LoginPage() {
  const { session, signIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo: unknown = location.state?.returnTo;
  const destination = typeof returnTo === 'string' && /^\/(?:dashboard|bookmarks|profile)\/?(?:[?#]|$)/.test(returnTo)
    ? returnTo
    : '/dashboard';
  const [formError, setFormError] = useState('');
  const [remember, setRemember] = useState(() => !!localStorage.getItem(REMEMBERED_EMAIL_KEY));

  const {
    register: bind,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: location.state?.email ?? localStorage.getItem(REMEMBERED_EMAIL_KEY) ?? '',
      password: '',
    },
  });

  if (session) return <Navigate to={destination} replace />;

  return (
    <AuthShell>
      <h1>Đăng nhập</h1>
      <p className="muted intro">Truy cập HaHome để quản lý, lưu trữ và sử dụng các tiện ích cá nhân của bạn.</p>

      <FormNotice
        error={formError}
        success={location.state?.registered ? 'Tạo tài khoản thành công. Bạn có thể đăng nhập ngay.' : undefined}
      />

      <form
        noValidate
        onSubmit={handleSubmit(async (values) => {
          setFormError('');
          try {
            if (remember) {
              localStorage.setItem(REMEMBERED_EMAIL_KEY, values.email);
            } else {
              localStorage.removeItem(REMEMBERED_EMAIL_KEY);
            }
            await signIn(values);
            navigate(destination, { replace: true });
          } catch (error) {
            setFormError(errorMessage(error));
          }
        })}
      >
        <Field
          label="Email"
          hideLabel
          type="email"
          autoComplete="username"
          placeholder="Email"
          icon={<Mail size={17} />}
          error={errors.email?.message}
          {...bind('email')}
        />
        <Field
          label="Mật khẩu"
          hideLabel
          type="password"
          autoComplete="current-password"
          placeholder="Mật khẩu"
          icon={<Lock size={17} />}
          error={errors.password?.message}
          {...bind('password')}
        />

        <div className="form-options">
          <label className="remember-check">
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            <span>Ghi nhớ đăng nhập</span>
          </label>
        </div>

        <button className="primary-button" disabled={isSubmitting}>
          {isSubmitting ? <LoaderCircle className="spin" size={18} /> : <LogIn size={18} />}
          <span>{isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}</span>
        </button>
      </form>

      <p className="auth-switch">
        Chưa có tài khoản? <Link to="/register">Đăng ký ngay</Link>
      </p>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { session } = useSession();
  const navigate = useNavigate();
  const [formError, setFormError] = useState('');
  const {
    register: bind,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof registrationSchema>>({
    resolver: zodResolver(registrationSchema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
  });

  if (session) return <Navigate to="/dashboard" replace />;

  return (
    <AuthShell>
      <h1>Đăng ký</h1>
      <p className="muted intro">Tạo tài khoản HaHome để quản lý, lưu trữ và sử dụng các tiện ích cá nhân của bạn.</p>

      <FormNotice error={formError} />

      <form
        noValidate
        onSubmit={handleSubmit(async (values) => {
          setFormError('');
          try {
            await register(values);
            navigate('/login', { replace: true, state: { registered: true, email: values.email } });
          } catch (error) {
            setFormError(errorMessage(error));
          }
        })}
      >
        <Field
          label="Họ và tên"
          hideLabel
          autoComplete="name"
          placeholder="Họ và tên"
          icon={<UserRound size={17} />}
          error={errors.fullName?.message}
          {...bind('fullName')}
        />
        <Field
          label="Email"
          hideLabel
          type="email"
          autoComplete="username"
          placeholder="Email"
          icon={<Mail size={17} />}
          error={errors.email?.message}
          {...bind('email')}
        />
        <Field
          label="Mật khẩu"
          hideLabel
          type="password"
          autoComplete="new-password"
          placeholder="Mật khẩu"
          hint="Ít nhất 8 ký tự, tối đa 72 byte UTF-8."
          icon={<Lock size={17} />}
          error={errors.password?.message}
          {...bind('password')}
        />
        <Field
          label="Xác nhận mật khẩu"
          hideLabel
          type="password"
          autoComplete="new-password"
          placeholder="Xác nhận mật khẩu"
          icon={<Lock size={17} />}
          error={errors.confirmPassword?.message}
          {...bind('confirmPassword')}
        />

        <button className="primary-button" disabled={isSubmitting}>
          {isSubmitting ? <LoaderCircle className="spin" size={18} /> : <UserPlus size={18} />}
          <span>{isSubmitting ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}</span>
        </button>
      </form>

      <p className="auth-switch">
        Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
      </p>
    </AuthShell>
  );
}
