/** Como salvar uma simulação aparece no registro de atividade (a prévia ao digitar não entra). */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  DescricoesDeAtividade,
  type PedidoQueAltera,
  type Registro,
} from '../auth/atividade.js';
import { PropertyQueries } from '../properties/property-queries.js';

@Injectable()
export class AtividadeDasSimulacoes implements OnModuleInit {
  constructor(
    private readonly descricoes: DescricoesDeAtividade,
    private readonly imoveis: PropertyQueries,
  ) {}

  onModuleInit(): void {
    this.descricoes.adicionar((p) => this.descrever(p));
  }

  descrever({ rota }: PedidoQueAltera): Registro | null {
    const m = /^\/properties\/(\d+)\/simulation$/.exec(rota);
    return m
      ? { acao: 'Salvou simulação', detalhe: this.imoveis.descricaoCurta(m[1]) }
      : null;
  }
}
