/**
 * Match diário: os imóveis ativos que casam com o desejo de cada cliente.
 *
 * Reaproveita o filtro da triagem (cidades e categorias, sem repetidos nem leilões encerrados)
 * e confere o resto com as regras de `domain/match.ts`. Sai da lista o que a fonte diz e
 * contraria o desejo, o que já está no funil do cliente e o que foi descartado na triagem;
 * cada exclusão é contada por motivo.
 */
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type Database from 'better-sqlite3';
import type {
  Client,
  ClientMatch,
  ClientMatchSummary,
  GetClientMatchesQuery,
  GetClientMatchesResponse,
  MatchChange,
  MatchExclusion,
  MatchGroup,
  MatchWindow,
} from '@auction/shared';
import { DatabaseService } from '../database/database.service.js';
import { CLOCK, isoLocal, type Clock } from '../common/clock.js';
import {
  trechoOcupacao,
  lerQuartos,
  lerVagas,
} from '../properties/descricao.js';
import { nomeDaCidade } from '../properties/municipios.js';
import { PropertiesService } from '../properties/properties.service.js';
import {
  PropertyQueries,
  type FiltroDeCliente,
  type ImovelParaMatch,
} from '../properties/property-queries.js';
import { lerRiscos } from '../properties/riscos.js';
import { ClientsStore } from './clients.store.js';
import { estadoDoFunil, type EventoFunil } from './domain/funil.js';
import { avaliar, reais, type Candidato } from './domain/match.js';

interface Casado {
  id: number;
  criterios: ClientMatch['criterios'];
  a_confirmar: number;
  confirmados: number;
  fatos: ClientMatch['fatos'];
  desconto: number | null;
  praca: string | null;
  mudanca: MatchChange | null;
  mudanca_texto: string | null;
}

export interface ResultadoMatch {
  casados: Casado[];
  fora: MatchExclusion[];
}

const FORA_FUNIL = 'Já no funil deste cliente';
const FORA_DESCARTADO_CLIENTE = 'Descartado para este cliente';
const FORA_TRIAGEM = 'Descartado na triagem (vale para todos)';

const ROTULO_CAMPO: Record<string, string> = {
  preco: 'Preço',
  valor_avaliacao: 'Avaliação',
  desconto_pct: 'Desconto',
  modalidade: 'Modalidade',
};

function textoMudanca(
  campo: string | null,
  antes: string | null,
  depois: string | null,
): string {
  const rotulo = ROTULO_CAMPO[campo ?? ''] ?? campo ?? 'Anúncio';
  const fmt = (v: string | null) => {
    if (v === null || v === '') return '—';
    const n = Number(v);
    if (!Number.isFinite(n)) return v;
    if (campo === 'desconto_pct')
      return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
    return reais(n);
  };
  return `${rotulo}: ${fmt(antes)} → ${fmt(depois)}`;
}

@Injectable()
export class MatchingService {
  private readonly db: Database.Database;

  constructor(
    database: DatabaseService,
    private readonly imoveis: PropertiesService,
    private readonly consultas: PropertyQueries,
    private readonly clientes: ClientsStore,
    @Inject(CLOCK) private readonly relogio: Clock,
  ) {
    this.db = database.db;
  }

  /** Início da janela: ontem 00:00, sete dias atrás 00:00, ou sem janela. */
  desde(janela: MatchWindow = 'ontem'): string | null {
    if (janela === 'tudo') return null;
    const d = this.relogio.now();
    const inicio = new Date(
      d.getFullYear(),
      d.getMonth(),
      d.getDate() - (janela === '7d' ? 7 : 1),
    );
    return isoLocal(inicio);
  }

  /** Etapa atual de cada imóvel no funil do cliente (desfazer conta, ver `domain/funil.ts`). */
  private etapasNoFunil(clienteId: number): Map<number, string> {
    const linhas = this.db
      .prepare(
        `SELECT id, imovel_id, etapa, valor, motivo, nota, quando FROM funil_eventos
          WHERE cliente_id = ? ORDER BY id`,
      )
      .all(clienteId) as (EventoFunil & { imovel_id: number })[];
    const porImovel = new Map<number, EventoFunil[]>();
    for (const l of linhas) {
      const lista = porImovel.get(l.imovel_id) ?? [];
      lista.push(l);
      porImovel.set(l.imovel_id, lista);
    }
    return new Map(
      [...porImovel.entries()].map(([id, hist]) => [
        id,
        estadoDoFunil(hist).etapa,
      ]),
    );
  }

  /** Mudanças de preço, desconto, modalidade ou volta à lista desde a janela. */
  private mudancas(desde: string | null): Map<number, string> {
    const porImovel = new Map<number, string>();
    if (!desde) return porImovel;
    for (const h of this.consultas.mudancasDesde(desde)) {
      const texto =
        h.evento === 'voltou'
          ? 'Voltou à lista da fonte'
          : textoMudanca(h.campo, h.valor_antigo, h.valor_novo);
      const antes = porImovel.get(h.imovel_id);
      // o preço é o que mais interessa: fica na frente
      porImovel.set(
        h.imovel_id,
        antes
          ? h.campo === 'preco'
            ? `${texto}; ${antes}`
            : `${antes}; ${texto}`
          : texto,
      );
    }
    return porImovel;
  }

  private candidato(c: Client, r: ImovelParaMatch): Candidato {
    const precisaOcupacao =
      r.ocupacao !== 'nao_informado' &&
      (c.aceita_ocupado || r.ocupacao === 'desocupado');
    return {
      id: r.id,
      cidade: nomeDaCidade(r.cidade, r.uf),
      bairro: r.bairro,
      categoria: r.categoria,
      preco: r.preco,
      valor_avaliacao: r.valor_avaliacao,
      desconto_pct: r.desconto_pct,
      area: r.area,
      modalidade: r.modalidade,
      ocupacao: r.ocupacao,
      trecho_ocupacao: precisaOcupacao ? trechoOcupacao(r.descricao) : null,
      financiamento: r.financiamento,
      fgts: r.fgts,
      parcelamento: r.parcelamento,
      somente_a_vista: Boolean(r.somente_a_vista),
      proxima_praca: r.proxima_praca,
      quartos: c.quartos_min ? lerQuartos(r.descricao) : null,
      vagas: c.vagas_min ? lerVagas(r.descricao) : null,
      riscos: r.descricao
        ? lerRiscos({
            descricao: r.descricao,
            preco: r.preco,
            area: r.area,
            categoria: r.categoria,
          })
        : [],
    };
  }

  private filtroDoCliente(c: Client): FiltroDeCliente {
    return { cidades: c.cidades, categorias: c.categorias };
  }

  /** Todos os imóveis que casam com o cliente, e quantos ficaram de fora por motivo. */
  casar(c: Client, desde: string | null): ResultadoMatch {
    const linhas = this.consultas.paraMatch(this.filtroDoCliente(c));
    const funil = this.etapasNoFunil(c.id);
    const mudou = this.mudancas(desde);
    const carga = this.consultas.primeiraEntradaPorRecorte();
    const fora = new Map<string, number>();
    const contarFora = (m: string) => fora.set(m, (fora.get(m) ?? 0) + 1);
    const casados: Casado[] = [];
    for (const r of linhas) {
      const etapa = funil.get(r.id);
      if (etapa && etapa !== 'reaberto') {
        contarFora(
          etapa === 'descartado' ? FORA_DESCARTADO_CLIENTE : FORA_FUNIL,
        );
        continue;
      }
      if (r.estagio === 'descartado') {
        contarFora(FORA_TRIAGEM);
        continue;
      }
      const a = avaliar(c, this.candidato(c, r));
      if (!a.casa) {
        contarFora(a.motivo);
        continue;
      }
      const aConfirmar = a.criterios.filter(
        (x) => x.estado === 'confirmar',
      ).length;
      // a primeira coleta de uma fonte (ou região) nova é a base, não novidade do dia
      const novo =
        desde !== null &&
        r.primeira_vez >= desde &&
        r.primeira_vez > (carga.get(`${r.fonte}|${r.recorte ?? ''}`) ?? '');
      const alterado = mudou.get(r.id) ?? null;
      casados.push({
        id: r.id,
        criterios: a.criterios,
        a_confirmar: aConfirmar,
        confirmados: a.criterios.length - aConfirmar,
        fatos: a.fatos,
        desconto: a.fatos.desconto_real ?? r.desconto_pct,
        praca: r.proxima_praca,
        mudanca: novo ? 'novo' : alterado ? 'alterado' : null,
        mudanca_texto: novo ? null : alterado,
      });
    }
    return {
      casados,
      fora: [...fora.entries()]
        .map(([motivo, n]) => ({ motivo, n }))
        .sort((a, b) => b.n - a.n),
    };
  }

  resumo(c: Client): ClientMatchSummary {
    const { casados } = this.casar(c, this.desde('ontem'));
    const pracas = casados
      .map((x) => x.praca)
      .filter((p): p is string => Boolean(p))
      .sort();
    return {
      total: casados.length,
      novos: casados.filter((x) => x.mudanca).length,
      a_confirmar: casados.filter((x) => x.a_confirmar > 0).length,
      confere: casados.filter((x) => x.a_confirmar === 0).length,
      proxima_praca: pracas[0] ?? null,
    };
  }

  /** Critérios de um imóvel para um cliente (a ficha do cliente). */
  conferir(
    c: Client,
    imovelId: number,
  ):
    | { casa: true; criterios: ClientMatch['criterios'] }
    | { casa: false; motivo: string } {
    const r = this.consultas.umParaMatch(imovelId);
    if (!r) return { casa: false, motivo: 'imóvel não encontrado' };
    // cidade e categoria: o mesmo filtro da triagem que o match usa
    if (!this.consultas.estaNoFiltro(imovelId, this.filtroDoCliente(c)))
      return { casa: false, motivo: 'Fora das cidades ou tipos pedidos' };
    return avaliar(c, this.candidato(c, r));
  }

  primeiraColeta(): string | null {
    return this.consultas.primeiraColeta();
  }

  listar(id: number, q: GetClientMatchesQuery): GetClientMatchesResponse {
    const cliente = this.clientes.obter(id);
    if (cliente.arquivado)
      throw new BadRequestException(
        'cliente arquivado: reative para ver os imóveis que casam',
      );
    const desde = this.desde(q.desde ?? 'ontem');
    const { casados: todos, fora } = this.casar(cliente, desde);
    // desconto a confirmar fica à parte para quem pediu desconto mínimo: nunca misturado
    // com o desconto confirmado
    const descontoAConfirmar = (x: Casado) =>
      cliente.desconto_min !== null && x.fatos.desconto_a_confirmar;
    const grupos: Record<MatchGroup, Casado[]> = {
      principal: todos.filter((x) => !descontoAConfirmar(x)),
      confere: todos.filter((x) => x.a_confirmar === 0),
      desconto_a_confirmar: todos.filter(descontoAConfirmar),
    };
    const grupo = q.grupo ?? 'principal';
    const casados = grupos[grupo];
    const ordem = q.ordem ?? 'praca';
    const porPraca = (a: Casado, b: Casado) =>
      (a.praca ?? '9999').localeCompare(b.praca ?? '9999');
    const porDesconto = (a: Casado, b: Casado) =>
      (b.desconto ?? -1) - (a.desconto ?? -1);
    const semPagador = (x: Casado) =>
      x.fatos.debitos_a_confirmar !== null ? 1 : 0;
    const ordenar: Record<string, (a: Casado, b: Casado) => number> = {
      praca: (a, b) =>
        porPraca(a, b) || a.a_confirmar - b.a_confirmar || porDesconto(a, b),
      aderencia: (a, b) =>
        a.a_confirmar - b.a_confirmar || porDesconto(a, b) || porPraca(a, b),
      // débito citado sem dizer quem paga: o desconto não é confiável, vai para o fim
      desconto: (a, b) =>
        semPagador(a) - semPagador(b) || porDesconto(a, b) || porPraca(a, b),
      novos: (a, b) =>
        Number(Boolean(b.mudanca)) - Number(Boolean(a.mudanca)) ||
        porPraca(a, b) ||
        a.a_confirmar - b.a_confirmar,
    };
    const lista = (q.so_mudancas ? casados.filter((x) => x.mudanca) : casados)
      .slice()
      .sort((a, b) => ordenar[ordem](a, b) || a.id - b.id);
    const limite = q.limite ?? 30;
    const deslocamento = q.deslocamento ?? 0;
    const pagina = lista.slice(deslocamento, deslocamento + limite);
    const imoveis = new Map(
      this.imoveis.itens(pagina.map((x) => x.id)).map((i) => [i.id, i]),
    );
    return {
      cliente,
      desde,
      primeira_coleta: this.primeiraColeta(),
      total: casados.length,
      novos: casados.filter((x) => x.mudanca).length,
      a_confirmar: casados.filter((x) => x.a_confirmar > 0).length,
      total_lista: lista.length,
      grupos: {
        principal: grupos.principal.length,
        confere: grupos.confere.length,
        desconto_a_confirmar: grupos.desconto_a_confirmar.length,
      },
      limite,
      deslocamento,
      itens: pagina
        .filter((x) => imoveis.has(x.id))
        .map((x) => ({
          imovel: imoveis.get(x.id)!,
          criterios: x.criterios,
          confirmados: x.confirmados,
          a_confirmar: x.a_confirmar,
          fatos: x.fatos,
          mudanca: x.mudanca,
          mudanca_texto: x.mudanca_texto,
        })),
      fora,
    };
  }
}
