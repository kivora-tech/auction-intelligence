import { DomainError } from '../../common/domain/errors.js';

/** A fonte não entregou dados utilizáveis: fora do ar, bloqueio, formato inesperado. */
export class SourceError extends DomainError {
  readonly tipo = 'fonte_indisponivel' as const;

  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'SourceError';
  }
}

/** Formato do arquivo/página diferente do esperado (caso particular de SourceError). */
export class UnexpectedFormatError extends SourceError {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'UnexpectedFormatError';
  }
}

/** Parâmetro ou corpo inválido vindo de quem usa o sistema (HTTP 400). */
export class InvalidInputError extends DomainError {
  readonly tipo = 'entrada_invalida' as const;

  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'InvalidInputError';
  }
}

/** A execução foi interrompida a pedido (botão "Parar" ou desligamento da API). */
export class JobCancelledError extends Error {
  constructor(mensagem = 'execução interrompida a pedido') {
    super(mensagem);
    this.name = 'JobCancelledError';
  }
}
