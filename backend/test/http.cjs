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

  return async (path, { body, token, headers, ...options } = {}) => {
    const response = await fetch(`${baseUrl}/api${path}`, {
      ...options,
      headers: {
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

module.exports = { startApi };
