import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { DomainExceptionFilter } from './common/domain-exception.filter.js';
import { createValidationPipe } from './common/validation.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: true,
  });

  // Libera a tela aberta nesta máquina (localhost, 127.0.0.1) ou num PC da
  // rede local (10.x, 172.16-31.x, 192.168.x), em qualquer porta.
  app.enableCors({
    origin: [
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
      /^http:\/\/(10\.\d{1,3}|172\.(1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3}(:\d+)?$/,
    ],
  });
  // o CSV da Caixa baixado pelo navegador chega em base64 no corpo
  app.useBodyParser('json', { limit: '60mb' });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new DomainExceptionFilter());
  app.enableShutdownHooks();

  const porta = Number(process.env.PORT || 3100);
  // Só nesta máquina por padrão (HOST=0.0.0.0 abre para a rede local; o login vale sempre).
  const host = process.env.HOST || '127.0.0.1';
  await app.listen(porta, host);
  Logger.log(
    `API do Auction Intelligence em http://${host}:${porta}`,
    'Bootstrap',
  );
}
await bootstrap();
