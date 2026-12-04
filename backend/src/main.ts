import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  await configureApp(app);
  if (!process.env.VERCEL) app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  if (!process.env.VERCEL) console.info(`Hacore Auth API · cổng ${port}`);
}

void bootstrap().catch(() => {
  console.error('Không thể khởi động Hacore Auth API. Hãy kiểm tra cấu hình môi trường và cổng.');
  process.exitCode = 1;
});
