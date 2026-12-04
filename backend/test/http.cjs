require('reflect-metadata');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module.js');
const { configureApp } = require('../dist/configure-app.js');

async function startApi(t) {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  await configureApp(app);
  await app.listen(0, '127.0.0.1');
  const baseUrl = await app.getUrl();

  const defaultOrigin = process.env.FRONTEND_URL?.split(',')[0].trim() || 'http://localhost:5173';
  return async (path, { body, token, origin = defaultOrigin, headers, ...options } = {}) => {
    const response = await fetch(`${baseUrl}/api${path}`, {
      ...options,
      headers: {
        ...(origin && { Origin: origin }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });

    const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null;
    return { status: response.status, headers: response.headers, data };
  };
}

function responseCookie(response) {
  return response.headers.get('set-cookie')?.split(';')[0];
}

module.exports = { startApi, responseCookie };
