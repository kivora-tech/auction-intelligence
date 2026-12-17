import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { DomainError } from './domain/errors.js';

/**
 * Erros do domínio viram respostas HTTP com a mensagem em português:
 * entrada inválida → 400; fonte fora do ar / formato inesperado → 502.
 * Só conhece a base (common/domain/errors.ts): cada módulo declara os seus erros a partir dela.
 */
@Catch(DomainError)
export class DomainExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Erro');

  catch(erro: DomainError, host: ArgumentsHost) {
    const resposta = host.switchToHttp().getResponse<Response>();
    const status =
      erro.tipo === 'fonte_indisponivel'
        ? HttpStatus.BAD_GATEWAY
        : HttpStatus.BAD_REQUEST;
    if (status === HttpStatus.BAD_GATEWAY) this.logger.warn(erro.message);
    resposta.status(status).json({
      statusCode: status,
      message: erro.message,
      error:
        status === HttpStatus.BAD_GATEWAY
          ? 'Fonte indisponível'
          : 'Pedido inválido',
    });
  }
}
