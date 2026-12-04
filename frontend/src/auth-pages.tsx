import { zodResolver } from '@hookform/resolvers/zod';
import { CircleAlert, CircleCheck, KeyRound, LoaderCircle, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { errorMessage, login, register } from './api';
import { Brand, Field, ThemeToggle } from './components';
import { useSession } from './session';

const email = z.string().trim().toLowerCase().max(255, 'Email chỉ được dài tối đa 255 ký tự.')
  .pipe(z.email({ error: 'Địa chỉ email không hợp lệ.' }));
const password = z.string().min(1, 'Vui lòng nhập mật khẩu.')
  .refine((value) => new TextEncoder().encode(value).length <= 72, 'Mật khẩu chỉ được dài tối đa 72 byte UTF-8.');
const loginSchema = z.object({ email, password });
const registrationSchema = z.object({
  fullName: z.string().trim().min(1, 'Vui lòng nhập họ và tên.').max(100, 'Họ và tên chỉ được dài tối đa 100 ký tự.'),
  email,
  password: password.refine((value) => [...value].length >= 8, 'Mật khẩu cần ít nhất 8 ký tự.'),
  confirmPassword: z.string().min(1, 'Vui lòng nhập lại mật khẩu.'),
}).refine((values) => values.password === values.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Mật khẩu xác nhận không khớp.',
});

function AuthShell({ children }: { children: ReactNode }) {
  return <div className="auth-shell">
    <header className="auth-header"><Brand /><ThemeToggle /></header>
    <main className="auth-main">
      <section className="auth-form">{children}</section>
      <aside className="auth-aside" aria-label="Bảo mật tài khoản">
        <div className="shield-art" aria-hidden="true">
          <span className="orbit orbit-outer" /><span className="orbit orbit-inner" />
          <div className="shield-tile"><ShieldCheck size={78} strokeWidth={1.3} /></div>
        </div>
        <div className="aside-caption">
          <div className="aside-kicker"><KeyRound size={15} /> Xác thực tài khoản</div>
          <p>Mật khẩu được băm trước khi lưu. Phiên đăng nhập sử dụng token có thời hạn.</p>
        </div>
      </aside>
    </main>
  </div>;
}

function FormNotice({ error, success }: { error?: string; success?: string }) {
  if (error) return <div className="notice notice-error" role="alert"><CircleAlert size={18} />{error}</div>;
  if (success) return <div className="notice notice-success" role="status"><CircleCheck size={18} />{success}</div>;
  return null;
}

export function LoginPage() {
  const { session, start } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const destination = location.state?.returnTo === '/bookmarks' ? '/bookmarks' : '/dashboard';
  const [formError, setFormError] = useState('');
  const { register: bind, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: location.state?.email ?? '', password: '' },
  });

  if (session) return <Navigate to={destination} replace />;

  return <AuthShell>
    <div className="section-icon"><KeyRound size={23} /></div>
    <h1>Đăng nhập</h1>
    <p className="muted intro">Dùng tài khoản Hacore Auth để truy cập bảng điều khiển.</p>
    <FormNotice error={formError} success={location.state?.registered ? 'Tạo tài khoản thành công. Bạn có thể đăng nhập ngay.' : undefined} />
    <form noValidate onSubmit={handleSubmit(async (values) => {
      setFormError('');
      try {
        start(await login(values));
        navigate(destination, { replace: true });
      } catch (error) {
        setFormError(errorMessage(error));
      }
    })}>
      <Field label="Email" type="email" autoComplete="username" placeholder="ban@example.com" error={errors.email?.message} {...bind('email')} />
      <Field label="Mật khẩu" type="password" autoComplete="current-password" placeholder="Nhập mật khẩu" error={errors.password?.message} {...bind('password')} />
      <button className="primary-button" disabled={isSubmitting}>
        {isSubmitting && <LoaderCircle className="spin" size={17} />}
        {isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
      </button>
    </form>
    <p className="auth-switch">Chưa có tài khoản? <Link to="/register">Đăng ký</Link></p>
  </AuthShell>;
}

export function RegisterPage() {
  const { session } = useSession();
  const navigate = useNavigate();
  const [formError, setFormError] = useState('');
  const { register: bind, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof registrationSchema>>({
    resolver: zodResolver(registrationSchema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
  });

  if (session) return <Navigate to="/dashboard" replace />;

  return <AuthShell>
    <div className="section-icon"><ShieldCheck size={23} /></div>
    <h1>Tạo tài khoản</h1>
    <FormNotice error={formError} />
    <form noValidate onSubmit={handleSubmit(async (values) => {
      setFormError('');
      try {
        await register(values);
        navigate('/login', { replace: true, state: { registered: true, email: values.email } });
      } catch (error) {
        setFormError(errorMessage(error));
      }
    })}>
      <Field label="Họ và tên" autoComplete="name" placeholder="Nguyễn Văn An" error={errors.fullName?.message} {...bind('fullName')} />
      <Field label="Email" type="email" autoComplete="username" placeholder="ban@example.com" error={errors.email?.message} {...bind('email')} />
      <Field label="Mật khẩu" type="password" autoComplete="new-password" placeholder="Tạo mật khẩu" hint="Ít nhất 8 ký tự, tối đa 72 byte UTF-8."
        error={errors.password?.message} {...bind('password')} />
      <Field label="Xác nhận mật khẩu" type="password" autoComplete="new-password" placeholder="Nhập lại mật khẩu"
        error={errors.confirmPassword?.message} {...bind('confirmPassword')} />
      <button className="primary-button" disabled={isSubmitting}>
        {isSubmitting && <LoaderCircle className="spin" size={17} />}
        {isSubmitting ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
      </button>
    </form>
    <p className="auth-switch">Đã có tài khoản? <Link to="/login">Đăng nhập</Link></p>
  </AuthShell>;
}
