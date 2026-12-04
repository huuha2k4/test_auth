import { zodResolver } from '@hookform/resolvers/zod';
import {
  Activity,
  ArrowRight,
  CircleAlert,
  CircleCheck,
  KeyRound,
  LoaderCircle,
  Lock,
  Mail,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { errorMessage, login, register } from './api';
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

function AuthTabs({ active }: { active: 'login' | 'register' }) {
  return (
    <nav className="auth-tabs" aria-label="Chuyển đổi đăng nhập và đăng ký">
      <Link to="/login" className={active === 'login' ? 'auth-tab is-active' : 'auth-tab'} aria-current={active === 'login' ? 'page' : undefined}>
        Đăng nhập
      </Link>
      <Link to="/register" className={active === 'register' ? 'auth-tab is-active' : 'auth-tab'} aria-current={active === 'register' ? 'page' : undefined}>
        Đăng ký
      </Link>
    </nav>
  );
}

function AuthShell({ active, children }: { active: 'login' | 'register'; children: ReactNode }) {
  return (
    <div className="auth-page">
      <div className="auth-shell">
        <header className="auth-header">
          <Brand />
          <ThemeToggle />
        </header>

        <main className="auth-main">
          <section className="auth-card">
            <AuthTabs active={active} />
            {children}
          </section>

          <aside className="auth-aside" aria-label="Bảo mật tài khoản">
            <div className="aside-visual" aria-hidden="true">
              <span className="orbit orbit-outer" />
              <span className="orbit orbit-inner" />
              <div className="shield-tile">
                <ShieldCheck size={56} strokeWidth={1.5} />
              </div>
            </div>

            <div className="aside-content">
              <h2>Xác thực an toàn cùng Test Auth</h2>
              <p className="aside-lead">
                Quy trình đăng nhập và quản lý phiên được thiết kế gọn nhẹ, rõ ràng và kiểm soát chặt chẽ.
              </p>

              <ul className="aside-features">
                <li>
                  <span className="feature-icon" aria-hidden="true">
                    <KeyRound size={16} />
                  </span>
                  <div>
                    <strong>Mật khẩu được băm trước khi lưu</strong>
                    <span>Không lưu mật khẩu dạng thuần trong cơ sở dữ liệu.</span>
                  </div>
                </li>
                <li>
                  <span className="feature-icon" aria-hidden="true">
                    <Lock size={16} />
                  </span>
                  <div>
                    <strong>Phiên đăng nhập có thời hạn</strong>
                    <span>Tự động hết hạn token để bảo vệ tài khoản của bạn.</span>
                  </div>
                </li>
                <li>
                  <span className="feature-icon" aria-hidden="true">
                    <Activity size={16} />
                  </span>
                  <div>
                    <strong>Theo dõi trạng thái hệ thống</strong>
                    <span>Kiểm tra kết nối Backend API và Neon Database trực tiếp.</span>
                  </div>
                </li>
              </ul>
            </div>
          </aside>
        </main>
      </div>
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

function PasswordStrength({ value }: { value: string }) {
  if (!value) return null;

  const length = [...value].length;
  const hasMixed = /[a-z]/.test(value) && /[A-Z]/.test(value);
  const hasDigitOrSymbol = /[\d\W_]/.test(value);

  let score = 1;
  if (length >= 8 && (hasMixed || hasDigitOrSymbol)) score = 2;
  if (length >= 10 && hasMixed && hasDigitOrSymbol) score = 3;

  const labels = ['', 'Yếu', 'Khá', 'Mạnh'];
  const tones = ['', 'weak', 'medium', 'strong'];

  return (
    <div className={`strength-meter is-${tones[score]}`} aria-live="polite">
      <div className="strength-bars" aria-hidden="true">
        <span className={score >= 1 ? 'filled' : undefined} />
        <span className={score >= 2 ? 'filled' : undefined} />
        <span className={score >= 3 ? 'filled' : undefined} />
      </div>
      <span className="strength-label">Độ mạnh: {labels[score]}</span>
    </div>
  );
}

export function LoginPage() {
  const { session, start } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState('');
  const {
    register: bind,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: location.state?.email ?? '', password: '' },
  });

  if (session) return <Navigate to="/dashboard" replace />;

  return (
    <AuthShell active="login">
      <div className="auth-heading">
        <h1>Đăng nhập</h1>
        <p className="muted intro">Dùng tài khoản Test Auth để truy cập bảng điều khiển.</p>
      </div>

      <FormNotice
        error={formError}
        success={location.state?.registered ? 'Tạo tài khoản thành công. Bạn có thể đăng nhập ngay.' : undefined}
      />

      <form
        noValidate
        onSubmit={handleSubmit(async (values) => {
          setFormError('');
          try {
            start(await login(values));
            navigate('/dashboard', { replace: true });
          } catch (error) {
            setFormError(errorMessage(error));
          }
        })}
      >
        <Field
          label="Email"
          type="email"
          autoComplete="username"
          placeholder="ban@example.com"
          icon={<Mail size={17} />}
          error={errors.email?.message}
          {...bind('email')}
        />
        <Field
          label="Mật khẩu"
          type="password"
          autoComplete="current-password"
          placeholder="Nhập mật khẩu"
          icon={<Lock size={17} />}
          error={errors.password?.message}
          {...bind('password')}
        />
        <button className="primary-button" disabled={isSubmitting}>
          {isSubmitting ? <LoaderCircle className="spin" size={17} /> : null}
          <span>{isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}</span>
          {!isSubmitting && <ArrowRight size={16} />}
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
    watch,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof registrationSchema>>({
    resolver: zodResolver(registrationSchema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
  });

  if (session) return <Navigate to="/dashboard" replace />;

  const passwordValue = watch('password');

  return (
    <AuthShell active="register">
      <div className="auth-heading">
        <h1>Tạo tài khoản</h1>
        <p className="muted intro">Đăng ký tài khoản Test Auth mới chỉ trong vài giây.</p>
      </div>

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
          autoComplete="name"
          placeholder="Nguyễn Văn An"
          icon={<UserRound size={17} />}
          error={errors.fullName?.message}
          {...bind('fullName')}
        />
        <Field
          label="Email"
          type="email"
          autoComplete="username"
          placeholder="ban@example.com"
          icon={<Mail size={17} />}
          error={errors.email?.message}
          {...bind('email')}
        />
        <div className="password-group">
          <Field
            label="Mật khẩu"
            type="password"
            autoComplete="new-password"
            placeholder="Tạo mật khẩu"
            hint="Ít nhất 8 ký tự, tối đa 72 byte UTF-8."
            icon={<Lock size={17} />}
            error={errors.password?.message}
            {...bind('password')}
          />
          <PasswordStrength value={passwordValue} />
        </div>
        <Field
          label="Xác nhận mật khẩu"
          type="password"
          autoComplete="new-password"
          placeholder="Nhập lại mật khẩu"
          icon={<Lock size={17} />}
          error={errors.confirmPassword?.message}
          {...bind('confirmPassword')}
        />
        <button className="primary-button" disabled={isSubmitting}>
          {isSubmitting ? <LoaderCircle className="spin" size={17} /> : null}
          <span>{isSubmitting ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}</span>
          {!isSubmitting && <ArrowRight size={16} />}
        </button>
      </form>

      <p className="auth-switch">
        Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
      </p>
    </AuthShell>
  );
}
