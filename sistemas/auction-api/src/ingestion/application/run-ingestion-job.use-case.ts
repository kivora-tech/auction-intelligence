/**
 * Caso de uso: executar o job de coleta de uma fonte (um recorte ou todos) com auditoria.
 * Com andamento por recorte, registro e parada a pedido.
 *
 * Uma "execução" é o que a agenda (ou a tela, ou o cron) chama 1 vez (Caixa SP, Mega SP,
 * Soleon todos) — não confundir com a tabela `coletas`, que grava 1 linha por recorte.
 * Erro num recorte não aborta os outros. Só é falha total se nenhum recorte deu certo.
 */
import type { JobLogLevel } from '@auction/shared';
import { JobCancelledError, SourceError } from '../domain/errors.js';
import { CollectScopeUseCase } from './collect-scope.use-case.js';
import type { Clock } from '../../common/clock.js';
import { isoLocal } from '../../common/clock.js';
import {
  RECORTE_PARADO,
  type JobRunRepository,
  type JobTotals,
} from './ports/job-run-repository.port.js';
import type { PropertySource } from './ports/property-source.port.js';

export interface RunJobOptions {
  /** Execução já aberta (por `abrir`, em outro processo); sem ela, `executar` abre uma nova. */
  execucaoId?: number;
  arquivo?: Buffer;
  nomeArquivo?: string;
  limite?: number;
  sinal?: AbortSignal;
  /** Chamado logo que a execução é aberta (antes de qualquer espera), com o id. */
  aoAbrir?: (execucaoId: number) => void;
  /** Eco do registro (ex.: terminal do cron). */
  eco?: (nivel: JobLogLevel, mensagem: string) => void;
}

export interface RunJobResult extends JobTotals {
  execucao: number;
  status: 'ok' | 'erro' | 'parada';
  erros_parciais: string[];
  interrompida: boolean;
}

/** Número no formato da tela (3.625). */
const br = (n: number) => n.toLocaleString('pt-BR');

/** Avisos de uma coleta que vão para o registro (o resto é contado). */
const AVISOS_NO_REGISTRO = 40;

export class RunIngestionJobUseCase {
  constructor(
    private readonly coletar: CollectScopeUseCase,
    private readonly execucoes: JobRunRepository,
    private readonly relogio: Clock,
  ) {}

  /** Recortes que o escopo cobre ("todos" = todos os recortes da fonte, um por vez). */
  static alvos(fonte: PropertySource, escopo: string): string[] {
    if (escopo === 'todos') {
      const todos = fonte.recortes();
      return todos.length ? todos : [''];
    }
    return [CollectScopeUseCase.validarRecorte(fonte, escopo)];
  }

  /** Abre a execução (com um recorte por alvo) e devolve o id; quem roda é `executar`. */
  abrir(fonte: PropertySource, escopo: string, origem: string): number {
    return this.execucoes.iniciar(
      fonte.nome,
      escopo,
      origem,
      RunIngestionJobUseCase.alvos(fonte, escopo),
      isoLocal(this.relogio.now()),
    );
  }

  async executar(
    fonte: PropertySource,
    escopo: string,
    origem: string,
    opcoes: RunJobOptions = {},
  ): Promise<RunJobResult> {
    const agora = () => isoLocal(this.relogio.now());
    const alvos = RunIngestionJobUseCase.alvos(fonte, escopo);
    const id = opcoes.execucaoId ?? this.abrir(fonte, escopo, origem);
    opcoes.aoAbrir?.(id);
    const log = (nivel: JobLogLevel, mensagem: string) => {
      this.execucoes.registrar(id, nivel, mensagem, agora());
      opcoes.eco?.(nivel, mensagem);
    };

    const t: JobTotals = {
      total: 0,
      novos: 0,
      alterados: 0,
      saidos: 0,
      avisos: 0,
    };
    const erros: string[] = [];
    let interrompida = false;
    let feitos = 0;
    log(
      'info',
      `Início: ${fonte.rotulo}, ${escopo === 'todos' ? `todos os ${alvos.length} recortes` : `recorte ${escopo || 'único'}`} (origem: ${origem}).`,
    );

    for (const [i, recorte] of alvos.entries()) {
      // devolve a vez antes de cada recorte: um pedido de parada feito logo depois de começar
      // (ou entre recortes) chega antes do trabalho, que pode ser longo e sem pausas (CSV da Caixa)
      await Promise.resolve();
      if (opcoes.sinal?.aborted) {
        interrompida = true;
        break;
      }
      const nome = recorte || 'único';
      let ultimoProgresso = 0;
      let lido: [number, number] | null = null;
      this.execucoes.iniciarRecorte(id, recorte, agora());
      if (alvos.length > 1)
        log('info', `Recorte ${i + 1}/${alvos.length}: ${nome}`);
      try {
        const r = await this.coletar.executar(fonte, recorte, {
          arquivo: opcoes.arquivo,
          nomeArquivo: opcoes.nomeArquivo,
          limite: opcoes.limite,
          sinal: opcoes.sinal,
          relatar: (m) => log('info', m),
          progresso: (lidos, total) => {
            lido = [lidos, total];
            // grava no máximo a cada segundo (e sempre o último), para a tela acompanhar
            const agoraMs = Date.now();
            if (lidos < total && agoraMs - ultimoProgresso < 1000) return;
            ultimoProgresso = agoraMs;
            this.execucoes.andamentoRecorte(id, recorte, lidos, total);
          },
        });
        t.total += r.total;
        t.novos += r.novos;
        t.alterados += r.alterados;
        t.saidos += r.saidos;
        t.avisos += r.avisos;
        this.execucoes.concluirRecorte(id, recorte, r, agora());
        feitos += 1;
        for (const a of r.lista_avisos.slice(0, AVISOS_NO_REGISTRO))
          log('aviso', a);
        if (r.lista_avisos.length > AVISOS_NO_REGISTRO) {
          log(
            'aviso',
            `… e mais ${br(r.lista_avisos.length - AVISOS_NO_REGISTRO)} avisos neste recorte.`,
          );
        }
        log(
          'info',
          `${nome}: ${br(r.total)} imóveis, ${br(r.novos)} novos, ${br(r.alterados)} alterados, ${br(r.saidos)} saíram da lista` +
            `${r.completa ? '' : ' (coleta incompleta: ninguém foi marcado como saído)'}; ` +
            `${br(r.unicos.unicos)} imóveis únicos na base.`,
        );
      } catch (e) {
        if (e instanceof JobCancelledError || opcoes.sinal?.aborted) {
          // na parada, o recorte mostra até onde de fato leu
          if (lido)
            this.execucoes.andamentoRecorte(id, recorte, lido[0], lido[1]);
          this.execucoes.falharRecorte(id, recorte, RECORTE_PARADO, agora());
          interrompida = true;
          break;
        }
        const msg = e instanceof Error ? e.message : String(e);
        const texto =
          e instanceof SourceError ? msg : `erro inesperado: ${msg}`;
        erros.push(`${nome}: ${texto}`);
        this.execucoes.falharRecorte(id, recorte, texto, agora());
        log('erro', `${nome}: ${texto}`);
      }
    }

    if (interrompida) {
      const motivo =
        opcoes.sinal?.reason instanceof Error
          ? opcoes.sinal.reason.message
          : 'execução interrompida a pedido';
      const concluidos =
        feitos === 1
          ? 'do recorte concluído'
          : `dos ${br(feitos)} recortes concluídos`;
      const parcial = feitos
        ? ` (${br(t.total)} imóveis ${concluidos} foram gravados; o recorte em andamento foi descartado)`
        : ' (nada foi gravado: o recorte em andamento foi descartado)';
      this.execucoes.falhar(id, `${motivo}${parcial}`, agora(), 'parada');
      log('aviso', `Parada: ${motivo}${parcial}.`);
      return {
        execucao: id,
        status: 'parada',
        erros_parciais: erros,
        interrompida: true,
        ...t,
      };
    }
    // falha de verdade só se nenhum recorte deu certo (recorte vazio que deu certo conta)
    if (erros.length && !feitos) {
      this.execucoes.falhar(id, erros.join('; '), agora());
      log('erro', 'Falhou: nenhum recorte deu certo.');
      return {
        execucao: id,
        status: 'erro',
        erros_parciais: erros,
        interrompida: false,
        ...t,
      };
    }
    this.execucoes.concluir(id, t, erros.join('; ') || null, agora());
    log(
      'info',
      `Concluída: ${br(t.total)} imóveis, ${br(t.novos)} novos, ${br(t.alterados)} alterados, ${br(t.saidos)} saíram` +
        `${erros.length ? `; ${erros.length} de ${alvos.length} recortes com erro` : ''}.`,
    );
    return {
      execucao: id,
      status: 'ok',
      erros_parciais: erros,
      interrompida: false,
      ...t,
    };
  }
}
