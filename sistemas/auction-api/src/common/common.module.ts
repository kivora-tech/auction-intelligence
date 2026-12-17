import { Global, Module } from '@nestjs/common';
import { CLOCK, systemClock } from './clock.js';

/**
 * O que a API inteira usa, disponível em todos os módulos sem importar este:
 * hoje, o relógio (trocável nos testes).
 */
@Global()
@Module({
  providers: [{ provide: CLOCK, useValue: systemClock }],
  exports: [CLOCK],
})
export class CommonModule {}
