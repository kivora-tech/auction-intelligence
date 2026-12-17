/**
 * Casos de uso das informações derivadas, sem rede e sem IA, rodados depois de cada coleta:
 * - condições de pagamento (financiamento, FGTS, parcelamento, à vista) com o trecho que prova;
 * - mesmo imóvel anunciado em portais diferentes (grupos).
 * Idempotentes: recalculam tudo a partir do que está gravado.
 */
import { agrupar } from '../domain/identity.js';
import {
  CONDICOES,
  consolidar,
  extrair,
  paginasDeTabela,
  somenteAVista,
} from '../../common/domain/payment.js';
import type { PaymentEvidence } from '@auction/shared';
import type {
  IngestionRepository,
  UniqueCount,
} from './ports/ingestion-repository.port.js';

export class RefreshPaymentUseCase {
  constructor(private readonly repo: IngestionRepository) {}

  /** Condições de um imóvel (porta de aplicacao/pagamento.atualizar). */
  atualizar(imovelId: number, agora: string): void {
    const t = this.repo.textosParaPagamento(imovelId);
    const evid: PaymentEvidence[] = [...extrair(t.anuncio, 'anuncio', t.link)];
    if (t.pagina) {
      evid.push(
        ...extrair(t.pagina.formas.join('\n'), 'pagina_fonte', t.pagina.url, {
          listaFechada: true,
        }),
      );
    }
    const porAnexo = new Map<number, { pagina: number; texto: string }[]>();
    for (const pg of t.editais) {
      const lista = porAnexo.get(pg.anexo_id) ?? [];
      lista.push(pg);
      porAnexo.set(pg.anexo_id, lista);
    }
    for (const [anexoId, paginas] of porAnexo) {
      // edital coletivo: "somente à vista" da tabela pode ser de outro imóvel
      if (paginasDeTabela(paginas.map((p) => p.texto)).size) continue;
      for (const pg of paginas) {
        evid.push(
          ...extrair(pg.texto, 'edital', `anexo:${anexoId}:p${pg.pagina}`, {
            paragrafos: true,
            estrito: true,
          }),
        );
      }
    }
    const consolidado = consolidar(evid);
    const valor = (c: keyof typeof consolidado) => consolidado[c].valor;
    this.repo.gravarCondicoes(
      imovelId,
      evid,
      {
        financiamento: valor('financiamento'),
        fgts: valor('fgts'),
        parcelamento: valor('parcelamento'),
        a_vista: valor('a_vista'),
        somente_a_vista: somenteAVista(consolidado),
      },
      agora,
    );
  }

  /** Vários imóveis numa transação só. Devolve quantos. */
  atualizarVarios(ids: number[], agora: string): number {
    return this.repo.emTransacao(() => {
      for (const id of ids) this.atualizar(id, agora);
      return ids.length;
    });
  }

  /** Nomes das condições (para a ficha). */
  static readonly condicoes = CONDICOES;
}

export class RefreshIdentityUseCase {
  constructor(private readonly repo: IngestionRepository) {}

  /** Reagrupa os anúncios ativos (porta de aplicacao/identidade.atualizar). */
  atualizar(agora: string): UniqueCount {
    const grupos = agrupar(this.repo.registrosIdentidade());
    this.repo.gravarGrupos(grupos, agora);
    return this.repo.contarUnicos();
  }
}
