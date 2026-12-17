// O filtro só conhece a base DomainError: cada erro de módulo vira 400 ou 502 pelo seu `tipo`.
import type { ArgumentsHost } from '@nestjs/common';
import {
  InvalidInputError,
  SourceError,
  UnexpectedFormatError,
} from '../ingestion/domain/errors.js';
import { PremissaInvalida } from '../simulations/domain/simulator.js';
import { DomainExceptionFilter } from './domain-exception.filter.js';

function responder(erro: Parameters<DomainExceptionFilter['catch']>[0]) {
  let status = 0;
  let corpo: unknown;
  const resposta = {
    status: (s: number) => ((status = s), resposta),
    json: (c: unknown) => (corpo = c),
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => resposta }),
  } as unknown as ArgumentsHost;
  new DomainExceptionFilter().catch(erro, host);
  return { status, corpo };
}

describe('erros do domínio viram HTTP', () => {
  it('fonte fora do ar ou formato inesperado → 502', () => {
    for (const erro of [
      new SourceError('Caixa fora do ar'),
      new UnexpectedFormatError('coluna nova'),
    ])
      expect(responder(erro)).toEqual({
        status: 502,
        corpo: {
          statusCode: 502,
          message: erro.message,
          error: 'Fonte indisponível',
        },
      });
  });

  it('entrada inválida (coleta ou simulador) → 400', () => {
    for (const erro of [
      new InvalidInputError('horario: use HH:MM (00:00 a 23:59)'),
      new PremissaInvalida('premissas devem ser um objeto'),
    ])
      expect(responder(erro)).toEqual({
        status: 400,
        corpo: {
          statusCode: 400,
          message: erro.message,
          error: 'Pedido inválido',
        },
      });
  });
});
