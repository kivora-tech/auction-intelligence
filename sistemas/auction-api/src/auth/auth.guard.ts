/**
 * Porteiro de todas as rotas.
 * - Todo pedido precisa de sessão válida (Authorization: Bearer <token>), menos as rotas
 *   @Publica() (saúde da API, estado do login, entrar e sair).
 * - Rotas @SoDono(): só quem tem papel "dono".
 */
import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ROTA_PUBLICA,
  SO_DONO,
  tokenDoPedido,
  type PedidoComUsuario,
} from './auth.decorators.js';
import { AuthService } from './auth.service.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest<PedidoComUsuario>();
    const token = tokenDoPedido(req);
    req.usuario = token ? this.auth.sessao(token) : null;
    const alvo = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(ROTA_PUBLICA, alvo))
      return true;

    if (!req.usuario)
      throw new UnauthorizedException(
        this.auth.temUsuarios()
          ? 'Entre com seu usuário e senha.'
          : 'Ainda não há usuários. No computador onde a API roda, crie o dono: npm run equipe -- criar-dono',
      );
    if (
      this.reflector.getAllAndOverride<boolean>(SO_DONO, alvo) &&
      req.usuario.papel !== 'dono'
    )
      throw new ForbiddenException('Só o dono pode fazer isso.');
    return true;
  }
}
