/**
 * Painel: o que mudou, onde estão as oportunidades e como andam os jobs de coleta.
 * Tudo sai do banco; nenhuma conta inventa valor de mercado (desconto = sobre a avaliação da fonte).
 * Os números dos imóveis vêm do módulo de imóveis (PropertyQueries); os dos jobs, da coleta.
 */
import { Inject, Injectable } from '@nestjs/common';
import type {
  DailyActivity,
  DiscountBand,
  GetDashboardResponse,
} from '@auction/shared';
import { IngestionCatalog } from '../ingestion/application/ingestion-catalog.js';
import { CLOCK, dataLocal, isoLocal, type Clock } from '../common/clock.js';
import {
  JOB_RUN_REPOSITORY,
  type JobRunRepository,
} from '../ingestion/application/ports/job-run-repository.port.js';
import {
  PROPERTY_SOURCES,
  type PropertySource,
} from '../ingestion/application/ports/property-source.port.js';
import { PropertyListService } from '../properties/property-list.service.js';
import { PropertyQueries } from '../properties/property-queries.js';

const FAIXAS: [string, number, number | null][] = [
  ['até 20%', 0, 20],
  ['20–35%', 20, 35],
  ['35–50%', 35, 50],
  ['50–65%', 50, 65],
  ['acima de 65%', 65, null],
];

@Injectable()
export class DashboardService {
  constructor(
    private readonly consultas: PropertyQueries,
    private readonly lista: PropertyListService,
    private readonly catalogo: IngestionCatalog,
    @Inject(JOB_RUN_REPOSITORY) private readonly execucoes: JobRunRepository,
    @Inject(PROPERTY_SOURCES) private readonly fontes: PropertySource[],
    @Inject(CLOCK) private readonly relogio: Clock,
  ) {}

  painel(): GetDashboardResponse {
    const q = this.consultas;
    const agora = this.relogio.now();
    const dia = (dias: number) =>
      dataLocal(new Date(agora.getTime() - dias * 86_400_000));
    const hoje = dataLocal(agora);
    const semana = `${dia(7)}T00:00:00`;
    const agoraIso = isoLocal(agora).slice(0, 16);
    const daquiSete = isoLocal(
      new Date(agora.getTime() + 7 * 86_400_000),
    ).slice(0, 16);

    const ativos = q.contarAtivos();
    const porFonte = q.porFonte(semana);
    const faixas: DiscountBand[] = FAIXAS.map(([faixa, de, ate]) => ({
      faixa,
      de,
      ate,
      n: q.contarNaFaixaDeDesconto(de, ate),
    }));

    // atividade dos últimos 14 dias (dia local)
    const dias = Array.from({ length: 14 }, (_, i) => dia(13 - i));
    const desde = `${dias[0]}T00:00:00`;
    const novosDia = q.entradasPorDia(desde);
    const saidosDia = q.saidasPorDia(desde);
    const quedasDia = q.baixasDePrecoPorDia(desde);
    const atividade: DailyActivity[] = dias.map((d) => ({
      dia: d,
      novos: novosDia.get(d) ?? 0,
      saidos: saidosDia.get(d) ?? 0,
      quedas_preco: quedasDia.get(d) ?? 0,
    }));

    const desconto = q.descontoMedio();
    return {
      gerado_em: isoLocal(agora),
      imoveis: {
        ativos,
        unicos: ativos - q.contarRepetidosAtivos(),
        novos_hoje: q.contarEntradasDesde(`${hoje}T00:00:00`),
        novos_7d: q.contarEntradasDesde(semana),
        saidos_7d: q.contarSaidasDesde(semana),
        quedas_preco_7d: q.contarBaixasDePrecoDesde(semana),
        desconto_medio:
          desconto === null ? null : Math.round(desconto * 10) / 10,
        com_financiamento: q.contarAtivosComFinanciamento(),
        leiloes_7d: q.contarAtivosComLeilaoEntre(agoraIso, daquiSete),
      },
      por_fonte: this.fontes.map((f) => ({
        fonte: f.nome,
        rotulo: f.rotulo,
        ativos: porFonte.get(f.nome)?.ativos ?? 0,
        novos_7d: porFonte.get(f.nome)?.novos ?? 0,
      })),
      por_estagio: this.lista.contarPorEstagio(),
      por_categoria: q.ativosPorCategoria(),
      faixas_desconto: faixas,
      atividade,
      oportunidades: q.oportunidades(8),
      proximos_leiloes: q.comLeilaoEntre(agoraIso, daquiSete, 8),
      quedas_recentes: q.baixasDePrecoRecentes(8),
      jobs: {
        em_execucao: this.execucoes.listar({ status: 'rodando', limite: 20 }),
        recentes: this.execucoes.listar({ limite: 8 }),
        agendas: this.catalogo.agendas(),
      },
    };
  }
}
