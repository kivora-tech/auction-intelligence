/** Marcas de rota para o porteiro (AuthGuard) e o usuário logado no pedido. */
import {
  createParamDecorator,
  SetMetadata,
  type ExecutionContext,
} from '@nestjs/common';
import type { AppUser } from '@auction/shared';
import type { Request } from 'express';

export const ROTA_PUBLICA = 'rota_publica';
export const SO_DONO = 'so_dono';

/** Abre sem login (saúde da API, estado do login, entrar). */
export const Publica = () => SetMetadata(ROTA_PUBLICA, true);
/** Só o dono (equipe, registro de atividade). */
export const SoDono = () => SetMetadata(SO_DONO, true);

export type PedidoComUsuario = Request & { usuario?: AppUser | null };

/** O usuário logado (null só nas rotas @Publica(), que abrem sem login). */
export const UsuarioLogado = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AppUser | null =>
    ctx.switchToHttp().getRequest<PedidoComUsuario>().usuario ?? null,
);

export function tokenDoPedido(req: Request): string | null {
  const h = req.headers?.authorization ?? '';
  const m = /^Bearer\s+([A-Za-z0-9_-]{20,})$/.exec(h);
  return m ? m[1] : null;
}
