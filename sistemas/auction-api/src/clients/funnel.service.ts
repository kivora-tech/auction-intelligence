/**
 * Funil por cliente: cada imóvel ofertado a um cliente anda pelas etapas
 * ofertado → interessado → visita/análise → lance → arrematado | perdido.
 * Cada mudança é uma linha nova em `funil_eventos` (nada é apagado; desfazer também é linha nova).
 * Descartar vale só para aquele cliente.
 *
 * Honorário = % do cliente (ou o padrão dos ajustes) × lance/arrematação informado NA OFERTA
 * ATUAL; sem valor informado, estimado pelo preço atual da fonte (e marcado como estimativa).
 * Lance desfeito ou de oferta antiga não conta (ver `domain/funil.ts`).
 */
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type Database from 'better-sqlite3';
import type {
  Client,
  FunnelEntry,
  FunnelStage,
  FunnelStageTotal,
  GetFunnelResponse,
  MoveFunnelRequest,
} from '@auction/shared';
import { mascararDadosPessoais } from '../common/domain/dados-pessoais.js';
import { DatabaseService } from '../database/database.service.js';
import { CLOCK, isoLocal, type Clock } from '../common/clock.js';
import { PropertiesService } from '../properties/properties.service.js';
import { ClientsStore } from './clients.store.js';
import {
  estadoDoFunil,
  MARCA_DESFEITO,
  ROTULO_ETAPA,
  textoDesfazer,
} from './domain/funil.js';
import { reais } from './domain/match.js';
import { MatchingService } from './matching.service.js';
import { SettingsService } from './settings.service.js';

export { ROTULO_ETAPA };

export const ETAPAS_FUNIL: FunnelStage[] = [
  'ofertado',
  'interessado',
  'visita',
  'lance',
  'arrematado',
  'perdido',
  'descartado',
  'reaberto',
];
const MARCA_DESFEITO_RE = /^desfeito:/i;

/** Etapas em que o negócio ainda pode sair. */
export const ETAPAS_ABERTAS: FunnelStage[] = [
  'ofertado',
  'interessado',
  'visita',
  'lance',
];
/** Etapas que aparecem no funil (descartado e reaberto saem dele). */
const ETAPAS_DO_FUNIL: FunnelStage[] = [
  ...ETAPAS_ABERTAS,
  'arrematado',
  'perdido',
];

interface LinhaEvento {
  id: number;
  cliente_id: number;
  imovel_id: number;
  etapa: FunnelStage;
  valor: number | null;
  motivo: string | null;
  nota: string | null;
  quando: string;
  veio_do_match: number | null;
  usuario: string | null;
}

/** Quem está mexendo (o controller passa o usuário logado; sem login, null). */
export interface Autor {
  nome: string;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * "Veio do match" de cada linha: o da oferta a que ela pertence. Desfazer a oferta não apaga a
 * origem das linhas antigas (a planilha continua dizendo "não" na oferta desfeita).
 */
function origemPorLinha(
  hist: LinhaEvento[],
): (LinhaEvento & { origem: boolean | null })[] {
  let origem: boolean | null = null;
  return hist.map((e) => {
    if (e.veio_do_match !== null) origem = e.veio_do_match === 1;
    const linha = { ...e, origem };
    if (['reaberto', 'descartado', 'perdido'].includes(e.etapa)) origem = null;
    return linha;
  });
}

@Injectable()
export class FunnelService {
  private readonly db: Database.Database;

  constructor(
    database: DatabaseService,
    private readonly imoveis: PropertiesService,
    private readonly clientes: ClientsStore,
    private readonly ajustes: SettingsService,
    private readonly match: MatchingService,
    @Inject(CLOCK) private readonly relogio: Clock,
  ) {
    this.db = database.db;
  }

  private eventos(clienteId?: number, imovelId?: number): LinhaEvento[] {
    const where: string[] = [];
    const args: unknown[] = [];
    if (clienteId !== undefined) {
      where.push('cliente_id = ?');
      args.push(clienteId);
    }
    if (imovelId !== undefined) {
      where.push('imovel_id = ?');
      args.push(imovelId);
    }
    return this.db
      .prepare(
        `SELECT id, cliente_id, imovel_id, etapa, valor, motivo, nota, quando, veio_do_match, usuario FROM funil_eventos
          ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id`,
      )
      .all(...args) as LinhaEvento[];
  }

  /** Monta as entradas (cliente × imóvel) a partir dos eventos, na ordem em que aconteceram. */
  private entradas(
    eventos: LinhaEvento[],
    clientes: Map<number, Client>,
  ): FunnelEntry[] {
    const pares = new Map<string, LinhaEvento[]>();
    for (const e of eventos) {
      const k = `${e.cliente_id}:${e.imovel_id}`;
      const lista = pares.get(k) ?? [];
      lista.push(e);
      pares.set(k, lista);
    }
    const ids = [...new Set(eventos.map((e) => e.imovel_id))];
    const imoveis = new Map(this.imoveis.itens(ids).map((i) => [i.id, i]));
    const padrao = this.ajustes.ler().honorario_pct_padrao;
    const saida: FunnelEntry[] = [];
    for (const hist of pares.values()) {
      const ultimo = hist[hist.length - 1];
      const cliente = clientes.get(ultimo.cliente_id);
      const imovel = imoveis.get(ultimo.imovel_id);
      if (!cliente || !imovel) continue;
      const estado = estadoDoFunil(hist);
      const valor = estado.valor;
      const base = valor ?? imovel.preco;
      const pct = cliente.honorario_pct ?? padrao;
      const honorario = base === null ? null : round2((base * pct) / 100);
      const origem = estado.inicio?.veio_do_match;
      saida.push({
        cliente_id: cliente.id,
        cliente_nome: cliente.nome,
        cliente_perfil: cliente.perfil,
        imovel,
        etapa: estado.etapa,
        valor,
        base_honorario: base,
        base_estimada: valor === null,
        honorario_pct: pct,
        honorario,
        honorario_texto:
          base === null
            ? null
            : `${pct.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% de ${reais(base)} (${
                valor === null
                  ? 'preço da fonte, estimativa'
                  : estado.valorDe === 'arrematado'
                    ? 'arrematação informada'
                    : estado.etapa === 'arrematado'
                      ? 'último lance informado'
                      : 'lance informado'
              })`,
        veio_do_match:
          origem === null || origem === undefined ? null : origem === 1,
        desde: estado.pilha.at(-1)?.quando ?? ultimo.quando,
        historico: origemPorLinha(hist).map(
          ({ id, etapa, valor: v, motivo, nota, quando, usuario }, i, l) => ({
            id,
            etapa,
            valor: v,
            motivo,
            nota,
            quando,
            texto: estado.textos.get(id) ?? ROTULO_ETAPA[etapa],
            usuario,
            veio_do_match: l[i].origem,
          }),
        ),
      });
    }
    return saida;
  }

  entrada(clienteId: number, imovelId: number): FunnelEntry {
    const cliente = this.clientes.obter(clienteId);
    const [e] = this.entradas(
      this.eventos(clienteId, imovelId),
      new Map([[cliente.id, cliente]]),
    );
    if (!e)
      throw new BadRequestException('este imóvel não está no funil do cliente');
    return e;
  }

  mover(
    clienteId: number,
    pedido: MoveFunnelRequest,
    autor: Autor | null = null,
  ): FunnelEntry {
    const cliente = this.clientes.obter(clienteId);
    if (cliente.arquivado)
      throw new BadRequestException(
        'cliente arquivado: reative para mexer no funil',
      );
    this.imoveis.item(pedido.imovel_id); // 404 se não existir
    const hist = this.eventos(clienteId, pedido.imovel_id);
    const estado = hist.length ? estadoDoFunil(hist) : null;
    const nota =
      pedido.nota?.trim().replace(MARCA_DESFEITO_RE, '').trim() || null;
    const mesma = estado !== null && estado.etapa === pedido.etapa;
    if (mesma && pedido.valor == null && !nota)
      throw new BadRequestException(
        `o imóvel já está em '${ROTULO_ETAPA[pedido.etapa]}' para ${cliente.nome}`,
      );
    if (pedido.etapa === 'reaberto' && !estado)
      throw new BadRequestException(
        'só dá para reabrir o que já está no funil',
      );
    if (pedido.valor != null && !(pedido.valor > 0))
      throw new BadRequestException('valor: informe um valor maior que zero');
    // oferta nova: guarda se o imóvel casava com o cliente nesse momento
    const fora =
      !estado ||
      ['reaberto', 'descartado', 'perdido', 'arrematado'].includes(
        estado.etapa,
      );
    const abre = [
      'ofertado',
      'interessado',
      'visita',
      'lance',
      'arrematado',
    ].includes(pedido.etapa);
    const veioDoMatch =
      fora && abre && !mesma
        ? this.match.conferir(cliente, pedido.imovel_id).casa
          ? 1
          : 0
        : null;
    this.gravar(
      clienteId,
      pedido.imovel_id,
      pedido.etapa,
      pedido.valor ?? null,
      pedido.motivo?.trim() || null,
      // a marca de "desfeito" é só do sistema (é ela que o desfazer lê)
      nota,
      veioDoMatch,
      autor,
    );
    return this.entrada(clienteId, pedido.imovel_id);
  }

  /** Volta à etapa anterior com uma linha nova; o primeiro passo desfeito volta às sugestões. */
  desfazer(
    clienteId: number,
    imovelId: number,
    autor: Autor | null = null,
  ): FunnelEntry {
    const cliente = this.clientes.obter(clienteId);
    if (cliente.arquivado)
      throw new BadRequestException(
        'cliente arquivado: reative para mexer no funil',
      );
    const { pilha } = estadoDoFunil(this.eventos(clienteId, imovelId));
    const atual = pilha.at(-1);
    if (!atual) throw new BadRequestException('não há etapa para desfazer');
    const anterior = pilha.at(-2);
    this.gravar(
      clienteId,
      imovelId,
      anterior?.etapa ?? 'reaberto',
      null,
      null,
      `${MARCA_DESFEITO}${textoDesfazer(atual, anterior)}`,
      null,
      autor,
    );
    return this.entrada(clienteId, imovelId);
  }

  private gravar(
    clienteId: number,
    imovelId: number,
    etapa: FunnelStage,
    valor: number | null,
    motivo: string | null,
    nota: string | null,
    veioDoMatch: number | null,
    autor: Autor | null,
  ) {
    this.db
      .prepare(
        `INSERT INTO funil_eventos (cliente_id, imovel_id, etapa, valor, motivo, nota, quando, veio_do_match, usuario)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        clienteId,
        imovelId,
        etapa,
        valor,
        mascararDadosPessoais(motivo),
        mascararDadosPessoais(nota),
        isoLocal(this.relogio.now()),
        veioDoMatch,
        autor?.nome ?? null,
      );
  }

  /** Tudo, de todos os clientes (arquivados também), para a planilha. */
  exportar(): FunnelEntry[] {
    const clientes = new Map(this.clientes.listar(true).map((c) => [c.id, c]));
    return this.entradas(this.eventos(), clientes);
  }

  /** Abertos e honorário em jogo de um cliente (lista de clientes). */
  resumo(cliente: Client): { abertos: number; honorario_em_jogo: number } {
    const abertas = this.entradas(
      this.eventos(cliente.id),
      new Map([[cliente.id, cliente]]),
    ).filter((e) => ETAPAS_ABERTAS.includes(e.etapa));
    return {
      abertos: abertas.length,
      honorario_em_jogo: round2(
        abertas.reduce((s, e) => s + (e.honorario ?? 0), 0),
      ),
    };
  }

  painel(clienteId?: number): GetFunnelResponse {
    const clientes = new Map(
      (clienteId !== undefined
        ? [this.clientes.obter(clienteId)]
        : this.clientes.listar(false)
      ).map((c) => [c.id, c]),
    );
    const todas = this.entradas(this.eventos(clienteId), clientes);
    const ordem = (e: FunnelEntry) => ETAPAS_FUNIL.indexOf(e.etapa);
    const itens = todas
      .filter((e) => ETAPAS_DO_FUNIL.includes(e.etapa))
      .sort(
        (a, b) =>
          ordem(a) - ordem(b) ||
          (a.imovel.proxima_praca ?? '9999').localeCompare(
            b.imovel.proxima_praca ?? '9999',
          ) ||
          b.desde.localeCompare(a.desde),
      );
    const etapas: FunnelStageTotal[] = ETAPAS_DO_FUNIL.map((etapa) => {
      const da = itens.filter((e) => e.etapa === etapa);
      return {
        etapa,
        n: da.length,
        honorario: round2(da.reduce((s, e) => s + (e.honorario ?? 0), 0)),
        estimados: da.filter((e) => e.base_estimada).length,
      };
    });
    const abertas = itens.filter((e) => ETAPAS_ABERTAS.includes(e.etapa));
    // em jogo: cada imóvel uma vez, pelo maior honorário (um imóvel só pode ser comprado por um cliente)
    const porImovel = new Map<number, FunnelEntry>();
    for (const e of abertas) {
      const ja = porImovel.get(e.imovel.id);
      if (!ja || (e.honorario ?? 0) > (ja.honorario ?? 0))
        porImovel.set(e.imovel.id, e);
    }
    const unicas = [...porImovel.values()];
    const ganhas = itens.filter((e) => e.etapa === 'arrematado');
    const agora = this.relogio.now();
    const daqui7 = new Date(agora.getTime() + 7 * 24 * 3600 * 1000);
    const [ini, fim] = [isoLocal(agora), isoLocal(daqui7)];
    return {
      honorario_pct_padrao: this.ajustes.ler().honorario_pct_padrao,
      etapas,
      em_jogo: {
        n: unicas.length,
        ofertas: abertas.length,
        honorario: round2(unicas.reduce((s, e) => s + (e.honorario ?? 0), 0)),
        estimados: unicas.filter((e) => e.base_estimada).length,
      },
      arrematado: {
        n: ganhas.length,
        honorario: round2(ganhas.reduce((s, e) => s + (e.honorario ?? 0), 0)),
      },
      pracas_7d: abertas
        .filter((e) => {
          const p = e.imovel.proxima_praca;
          return p !== null && p >= ini && p <= fim;
        })
        .sort((a, b) =>
          (a.imovel.proxima_praca ?? '').localeCompare(
            b.imovel.proxima_praca ?? '',
          ),
        ),
      itens,
      descartados:
        clienteId === undefined
          ? []
          : todas
              .filter((e) => e.etapa === 'descartado')
              .sort((a, b) => b.desde.localeCompare(a.desde)),
    };
  }
}
