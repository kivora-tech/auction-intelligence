/**
 * Resumo do dia: para cada cliente ativo, o que entrou ou mudou desde ontem (a lista principal
 * do match, sem o desconto a confirmar) e os lembretes de praça dos imóveis do funil (D-3, D-2,
 * D-1 e hoje). Gerado às 07:00 pela agenda da própria API (ou na hora, pelo botão) e guardado: nada é
 * apagado, cada geração é uma linha nova.
 *
 * Não manda e-mail nem WhatsApp: isso seria um serviço externo novo, que depende de aprovação.
 * A tela mostra o resumo com "Copiar" e "Imprimir".
 */
import { Inject, Injectable } from '@nestjs/common';
import type Database from 'better-sqlite3';
import type {
  DailyClientSummary,
  DailyReminder,
  DailySummary,
  FunnelEntry,
  PropertyListItem,
} from '@auction/shared';
import { DatabaseService } from '../database/database.service.js';
import {
  JOB_RUN_REPOSITORY,
  type JobRunRepository,
} from '../ingestion/application/ports/job-run-repository.port.js';
import { CLOCK, isoLocal, type Clock } from '../common/clock.js';
import { nomeDaCidade } from '../properties/municipios.js';
import { ClientsStore } from './clients.store.js';
import { ROTULO_ETAPA } from './domain/funil.js';
import { reais } from './domain/match.js';
import { ETAPAS_ABERTAS, FunnelService } from './funnel.service.js';
import { MatchingService } from './matching.service.js';

const CATEGORIA: Record<string, string> = {
  apartamento: 'Apartamento',
  casa: 'Casa',
  terreno: 'Terreno',
  comercial: 'Comercial',
  rural: 'Rural',
  outros: 'Imóvel',
};
/** Dias antes da praça em que o lembrete aparece: D-3, D-2, D-1 e o próprio dia. */
const DIAS_LEMBRETE = [3, 2, 1, 0];
const MAX_ITENS = 5;

function tituloImovel(im: PropertyListItem): string {
  const cidade =
    nomeDaCidade(im.cidade, im.uf) ?? im.cidade ?? 'cidade não informada';
  return `${CATEGORIA[im.categoria ?? 'outros'] ?? 'Imóvel'} em ${cidade}${im.bairro ? ` · ${im.bairro}` : ''}`;
}

const diaDe = (d: Date) => isoLocal(d).slice(0, 10);

/** Dias inteiros de `hoje` até a data da praça (pelo calendário, não por 24 h). */
function diasAte(hoje: Date, praca: string): number {
  const [a, m, d] = praca.slice(0, 10).split('-').map(Number);
  const alvo = Date.UTC(a, m - 1, d);
  const base = Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.round((alvo - base) / 86_400_000);
}

const dataHora = (d: string) => {
  const [dia, hora] = d.split('T');
  const [a, m, dd] = dia.split('-');
  const h = (hora ?? '').slice(0, 5);
  return `${dd}/${m}/${a}${h && h !== '00:00' ? ` ${h}` : ''}`;
};

const quando = (dias: number) =>
  dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`;

function textoDoResumo(r: Omit<DailySummary, 'id' | 'texto'>): string {
  const l: string[] = [`Resumo do dia ${r.dia.split('-').reverse().join('/')}`];
  if (r.lembretes.length) {
    l.push('', 'Praças chegando (imóveis do funil):');
    for (const x of r.lembretes)
      l.push(
        `- ${quando(x.dias)}, ${dataHora(x.praca)}: ${x.cliente_nome} · ${x.titulo} (${ROTULO_ETAPA[x.etapa]}${x.valor !== null ? `, lance ${reais(x.valor)}` : ''})`,
      );
  } else l.push('', 'Nenhuma praça de imóvel do funil nos próximos 3 dias.');
  for (const c of r.clientes) {
    l.push(
      '',
      `${c.cliente_nome}: ${c.novos === 0 ? 'nada novo desde ontem' : `${c.novos} ${c.novos === 1 ? 'novo ou alterado' : 'novos ou alterados'} desde ontem (${c.novos_conferem} conferem tudo)`}`,
    );
    for (const i of c.itens)
      l.push(
        `- ${i.titulo}: ${i.preco !== null ? reais(i.preco) : 'preço não informado'}${i.desconto !== null ? `, −${Math.round(i.desconto)}%` : ''}${i.proxima_praca ? `, praça ${dataHora(i.proxima_praca)}` : ''}${i.mudanca_texto ? ` (${i.mudanca_texto})` : ''}`,
      );
    if (c.novos > c.itens.length)
      l.push(`- e mais ${c.novos - c.itens.length} no sistema`);
  }
  return l.join('\n');
}

@Injectable()
export class SummaryService {
  private readonly db: Database.Database;

  constructor(
    database: DatabaseService,
    private readonly clientes: ClientsStore,
    private readonly match: MatchingService,
    private readonly funil: FunnelService,
    @Inject(JOB_RUN_REPOSITORY) private readonly execucoes: JobRunRepository,
    @Inject(CLOCK) private readonly relogio: Clock,
  ) {
    this.db = database.db;
  }

  private lembretes(entradas: FunnelEntry[], hoje: Date): DailyReminder[] {
    return entradas
      .filter((e) => ETAPAS_ABERTAS.includes(e.etapa) && e.imovel.proxima_praca)
      .map((e) => ({ e, dias: diasAte(hoje, e.imovel.proxima_praca!) }))
      .filter(({ dias }) => DIAS_LEMBRETE.includes(dias))
      .map(({ e, dias }) => ({
        dias,
        cliente_id: e.cliente_id,
        cliente_nome: e.cliente_nome,
        imovel_id: e.imovel.id,
        titulo: tituloImovel(e.imovel),
        etapa: e.etapa,
        praca: e.imovel.proxima_praca!,
        valor: e.valor,
        preco: e.imovel.preco,
      }))
      .sort((a, b) => a.praca.localeCompare(b.praca));
  }

  /** Monta e guarda o resumo de agora. */
  gerar(origem: 'agenda' | 'manual'): DailySummary {
    const agora = this.relogio.now();
    const painel = this.funil.painel();
    const lembretes = this.lembretes(painel.itens, agora);
    const clientes: DailyClientSummary[] = this.clientes
      .listar(false)
      .map((c) => {
        const r = this.match.listar(c.id, {
          desde: 'ontem',
          so_mudancas: 1,
          ordem: 'praca',
          limite: MAX_ITENS,
        });
        const conferem = this.match.listar(c.id, {
          desde: 'ontem',
          so_mudancas: 1,
          grupo: 'confere',
          limite: 1,
        }).total_lista;
        const res = this.funil.resumo(c);
        return {
          cliente_id: c.id,
          cliente_nome: c.nome,
          novos: r.total_lista,
          novos_conferem: conferem,
          itens: r.itens.map((m) => ({
            imovel_id: m.imovel.id,
            titulo: tituloImovel(m.imovel),
            preco: m.imovel.preco,
            desconto: m.fatos.desconto_real ?? m.imovel.desconto_pct,
            proxima_praca: m.imovel.proxima_praca,
            mudanca: m.mudanca ?? 'novo',
            mudanca_texto: m.mudanca_texto,
            a_confirmar: m.a_confirmar,
          })),
          lembretes: lembretes.filter((x) => x.cliente_id === c.id),
          abertos: res.abertos,
          honorario_em_jogo: res.honorario_em_jogo,
        };
      });
    const base = {
      dia: diaDe(agora),
      gerado_em: isoLocal(agora),
      origem,
      desde: this.match.desde('ontem'),
      primeira_coleta: this.match.primeiraColeta(),
      ultima_coleta: this.execucoes.ultimaConcluida(),
      lembretes,
      clientes,
    };
    const texto = textoDoResumo(base);
    const id = Number(
      this.db
        .prepare(
          'INSERT INTO resumos_dia (dia, gerado_em, origem, conteudo) VALUES (?, ?, ?, ?)',
        )
        .run(
          base.dia,
          base.gerado_em,
          origem,
          JSON.stringify({ ...base, texto }),
        ).lastInsertRowid,
    );
    return { id, ...base, texto };
  }

  /** O mais recente do dia (null = ainda não gerado hoje). */
  deHoje(): DailySummary | null {
    const r = this.db
      .prepare(
        'SELECT id, conteudo FROM resumos_dia WHERE dia = ? ORDER BY id DESC LIMIT 1',
      )
      .get(diaDe(this.relogio.now())) as
      { id: number; conteudo: string } | undefined;
    return r
      ? { id: r.id, ...(JSON.parse(r.conteudo) as Omit<DailySummary, 'id'>) }
      : null;
  }

  /** Quando a agenda gerou o resumo sozinha pela última vez (null = ainda não gerou). */
  ultimaAutomatica(): string | null {
    return (
      this.db
        .prepare(
          `SELECT MAX(gerado_em) AS q FROM resumos_dia WHERE origem = 'agenda'`,
        )
        .get() as { q: string | null }
    ).q;
  }

  /** A agenda já gerou o resumo de hoje? */
  agendaRodouHoje(): boolean {
    return Boolean(
      this.db
        .prepare(
          `SELECT 1 FROM resumos_dia WHERE dia = ? AND origem = 'agenda' LIMIT 1`,
        )
        .get(diaDe(this.relogio.now())),
    );
  }
}
