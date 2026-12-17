/** Como a triagem e a leitura da página da Caixa aparecem no registro de atividade. */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  DescricoesDeAtividade,
  type PedidoQueAltera,
  type Registro,
} from '../auth/atividade.js';
import { PropertyQueries } from './property-queries.js';

@Injectable()
export class AtividadeDosImoveis implements OnModuleInit {
  constructor(
    private readonly descricoes: DescricoesDeAtividade,
    private readonly imoveis: PropertyQueries,
  ) {}

  onModuleInit(): void {
    this.descricoes.adicionar((p) => this.descrever(p));
  }

  descrever({ rota, corpo: c }: PedidoQueAltera): Registro | null {
    let m: RegExpExecArray | null;
    if ((m = /^\/properties\/(\d+)\/screening$/.exec(rota)))
      return {
        acao: 'Triagem',
        detalhe: `${this.imoveis.descricaoCurta(m[1])}${typeof c.para === 'string' ? ` → ${c.para}` : ''}`,
      };
    if ((m = /^\/properties\/(\d+)\/screening\/undo$/.exec(rota)))
      return {
        acao: 'Triagem: desfez',
        detalhe: this.imoveis.descricaoCurta(m[1]),
      };
    if ((m = /^\/properties\/(\d+)\/caixa-page$/.exec(rota)))
      return {
        acao: 'Leu a página da Caixa',
        detalhe: this.imoveis.descricaoCurta(m[1]),
      };
    return null;
  }
}
