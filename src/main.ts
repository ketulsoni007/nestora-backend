import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import compression from 'compression';
import { AppModule } from './app.module.js';
import { httpLogger } from './common/middleware/http-logger.middleware.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const port = process.env.PORT ?? 8080;

  // 1. every route starts with /api/v1
  app.setGlobalPrefix('api/v1');

  // 2. security headers + smaller responses
if (process.env.NODE_ENV === 'development') {
  app.use(httpLogger);
}
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(compression());

  // 3. CORS: allowed origins come from .env (comma separated)
  app.enableCors({
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
  });

  // 4. validate request bodies
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // 5. Swagger with access + refresh token
  const config = new DocumentBuilder()
    .setTitle('Nestora API')
    .setDescription('Real estate platform API')
    .setVersion('1.0')
    .addTag('Auth', 'Login, register, refresh token')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Enter access token',
      },
      'JWT-auth',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Enter refresh token',
      },
      'JWT-refresh',
    )
    .addServer(`http://localhost:${port}`, 'Development server')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
    },
    customSiteTitle: 'Nestora API Docs',
    customCss: `.swagger-ui .topbar { display: none }`,
  });

  // 6. start the server (always last)
  await app.listen(port);
  Logger.log(`API:     http://localhost:${port}/api/v1`);
  Logger.log(`Swagger: http://localhost:${port}/api/docs`);
}

await bootstrap().catch((err) => {
  Logger.error('Error starting the application', err);
  process.exit(1);
});