import { BadRequestException, PayloadTooLargeException, ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { json } from 'express';
import helmet from 'helmet';
import { ApiExceptionFilter, ApiResponseInterceptor } from './common/http';
import { frontendOrigins } from './common/settings';
import { validKnowledgeRequestDepth } from './knowledge/tiptap';

export async function configureApp(app: INestApplication) {
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.enableCors({
    origin: frontendOrigins(),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  });
  const parseAiJson = json({ limit: '64kb', inflate: false });
  app.use('/api/ai', (request: Request, response: Response, next: NextFunction) => {
    parseAiJson(request, response, (error?: { status?: number }) => {
      if (!error) return next();
      next(error.status === 413 ? new PayloadTooLargeException() : new BadRequestException());
    });
  });
  const parseKnowledgeJson = json({ limit: 1_114_112 });
  app.use('/api/knowledge', (request: Request, response: Response, next: NextFunction) => {
    parseKnowledgeJson(request, response, (error?: { status?: number }) => {
      if (!error) return next(validKnowledgeRequestDepth(request.body) ? undefined : new BadRequestException());
      next(error.status === 413 ? new PayloadTooLargeException() : new BadRequestException());
    });
  });
  const parsePlannerJson = json({ limit: '64kb', inflate: false });
  app.use('/api/planner', (request: Request, response: Response, next: NextFunction) => {
    parsePlannerJson(request, response, (error?: { status?: number }) => {
      if (error) return next(error.status === 413 ? new PayloadTooLargeException() : new BadRequestException());
      if (Array.isArray(request.body)) return next(new BadRequestException());
      next();
    });
  });
  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    validationError: { target: false, value: false },
    exceptionFactory: (errors) => new BadRequestException(
      errors.flatMap(({ constraints }) => Object.entries(constraints ?? {}).map(
        ([key, message]) => key === 'whitelistValidation' ? 'Yêu cầu chứa trường không được hỗ trợ.' : message,
      )),
    ),
  }));
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalInterceptors(new ApiResponseInterceptor());

  if (process.env.NODE_ENV === 'development' && !process.env.VERCEL) {
    const { DocumentBuilder, SwaggerModule } = await import('@nestjs/swagger');
    const config = new DocumentBuilder().setTitle('HaHome API').setVersion('1.0').addBearerAuth().build();
    SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, config));
  }
}
