import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { DescricoesDeAtividade } from './atividade.js';
import { AtividadeInterceptor } from './atividade.interceptor.js';
import { AuthController, TeamController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';

@Module({
  controllers: [AuthController, TeamController],
  providers: [
    AuthService,
    DescricoesDeAtividade,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_INTERCEPTOR, useClass: AtividadeInterceptor },
  ],
  exports: [AuthService, DescricoesDeAtividade],
})
export class AuthModule {}
