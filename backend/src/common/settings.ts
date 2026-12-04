import 'dotenv/config';

export function authSettings() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('JWT_SECRET phải có ít nhất 32 byte.');
  }

  const expiry = /^(\d{1,8})(s|m|h|d)$/.exec(process.env.JWT_EXPIRES_IN ?? '1h');
  if (!expiry || Number(expiry[1]) === 0) {
    throw new Error('JWT_EXPIRES_IN phải có dạng như 30m hoặc 1h.');
  }

  const units = { s: 1, m: 60, h: 3600, d: 86400 } as const;
  return { secret, expiresIn: Number(expiry[1]) * units[expiry[2] as keyof typeof units] };
}

export function frontendOrigins() {
  const configured = process.env.FRONTEND_URL ?? (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173');
  return configured.split(',').map((value) => value.trim()).filter(Boolean).map((value) => {
    const origin = new URL(value);
    if (!['http:', 'https:'].includes(origin.protocol) ||
        origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password) {
      throw new Error('FRONTEND_URL chỉ được chứa origin HTTP(S), cách nhau bằng dấu phẩy.');
    }
    return origin.origin;
  });
}
