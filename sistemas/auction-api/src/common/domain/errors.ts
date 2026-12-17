/**
 * Base dos erros de regra do sistema, com mensagem em português para quem usa a tela.
 * Cada módulo cria os seus a partir dela (ingestion/domain/errors.ts, o simulador); o filtro
 * HTTP (common/domain-exception.filter.ts) só conhece esta base e o `tipo`.
 */
export type TipoDeErro = 'entrada_invalida' | 'fonte_indisponivel';

export abstract class DomainError extends Error {
  /** entrada_invalida → HTTP 400; fonte_indisponivel → HTTP 502. */
  abstract readonly tipo: TipoDeErro;
}
