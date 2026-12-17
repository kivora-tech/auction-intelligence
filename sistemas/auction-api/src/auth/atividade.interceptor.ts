/** Grava no registro de atividade cada alteração que deu certo (ver `DescricoesDeAtividade`). */
import {
  Injectable,
  Logger,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { tap, type Observable } from 'rxjs';
import type { PedidoComUsuario } from './auth.decorators.js';
import { DescricoesDeAtividade } from './atividade.js';
import { AuthService } from './auth.service.js';

@Injectable()
export class AtividadeInterceptor implements NestInterceptor {
  private readonly log = new Logger('Atividade');

  constructor(
    private readonly auth: AuthService,
    private readonly descricoes: DescricoesDeAtividade,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest<PedidoComUsuario>();
    const metodo = req.method;
    if (metodo === 'GET' || metodo === 'HEAD' || metodo === 'OPTIONS')
      return next.handle();
    // descreve antes (o nome do usuário desativado, por exemplo, ainda está lá)
    const caminho = req.originalUrl ?? req.url;
    const registro = (() => {
      try {
        return this.descricoes.descrever(
          metodo,
          caminho,
          req.body as Record<string, unknown> | undefined,
        );
      } catch (erro) {
        this.log.warn(
          `não deu para descrever ${metodo} ${caminho}: ${String(erro)}`,
        );
        return null;
      }
    })();
    if (!registro) return next.handle();
    return next
      .handle()
      .pipe(
        tap(() =>
          this.auth.registrar(
            req.usuario ?? null,
            registro.acao,
            caminho.split('?')[0],
            registro.detalhe,
          ),
        ),
      );
  }
}
