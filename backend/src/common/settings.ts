import 'dotenv/config';

export const accessTokenSeconds = 15 * 60;

export function authSettings() {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('JWT_SECRET phải có ít nhất 32 byte.');
  }

  return { secret, expiresIn: accessTokenSeconds };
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
