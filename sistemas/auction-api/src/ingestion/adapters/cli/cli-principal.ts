/**
 * Corpo da linha de comando (ver ingestion.cli.ts, a entrada, que anota os pedidos de parada
 * antes de carregar isto).
 */
import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { JobLogLevel, JobRun } from '@auction/shared';
import { CommonModule } from '../../../common/common.module.js';
import { DatabaseModule } from '../../../database/database.module.js';
import { InvalidInputError } from '../../domain/errors.js';
import { estaNaHora } from '../../../common/domain/daily-schedule.js';
import { IngestionCatalog } from '../../application/ingestion-catalog.js';
import { JobRunner } from '../../application/job-runner.js';
import {
  JOB_RUN_REPOSITORY,
  type JobRunRepository,
} from '../../application/ports/job-run-repository.port.js';
import { IngestionModule } from '../../ingestion.module.js';
import { pararDeAnotar, sinalAntecipado } from './parada-antecipada.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    CommonModule,
    IngestionModule,
  ],
})
class CliModule {}

const AJUDA = `Uso: npm run job -- <comando>
  fontes                                lista as fontes e os recortes
  executar <fonte> [escopo] [--arquivo caminho] [--limite N]
                                        roda o job agora (escopo: recorte, "todos" ou vazio)
  agenda                                lista as agendas diárias
  agenda-agora                          roda as agendas que estão na hora (para o cron do sistema)
  execucoes [fonte]                     últimas execuções
  execucao <id>                         detalhe e registro de uma execução
  continuar <id> [--arquivo caminho] [--nome nome] [--limite N]
                                        roda uma execução que a API abriu (a API chama sozinha)`;

const MARCA: Record<JobLogLevel, string> = { info: ' ', aviso: '!', erro: '✗' };

function eco(nivel: JobLogLevel, mensagem: string): void {
  const hora = new Date().toTimeString().slice(0, 8);
  (nivel === 'erro' ? process.stderr : process.stdout).write(
    `${hora} ${MARCA[nivel]} ${mensagem}\n`,
  );
}

function linhaExecucao(e: JobRun): string {
  const contas =
    e.total === null
      ? ''
      : ` ${e.total} imóveis, ${e.novos} novos, ${e.alterados} alt., ${e.saidos} saíram`;
  return `#${e.id} ${e.iniciada_em} ${e.fonte}/${e.escopo || 'único'} [${e.origem}] ${e.status}${contas}${
    e.erro ? ` — ${e.erro}` : ''
  }`;
}

function opcao(args: string[], nome: string): string | undefined {
  const i = args.indexOf(nome);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  if (v === undefined) throw new InvalidInputError(`${nome}: informe o valor`);
  return v;
}

async function executar(runner: JobRunner, args: string[]): Promise<number> {
  const caminho = opcao(args, '--arquivo');
  const limiteTxt = opcao(args, '--limite');
  const [fonte, escopo = ''] = args;
  if (!fonte)
    throw new InvalidInputError(
      'informe a fonte (veja "npm run job -- fontes")',
    );
  const limite = limiteTxt === undefined ? undefined : Number(limiteTxt);
  if (limite !== undefined && (!Number.isInteger(limite) || limite < 1)) {
    throw new InvalidInputError(
      '--limite: use um número inteiro a partir de 1',
    );
  }
  const arquivo = caminho ? readFileSync(resolve(caminho)) : undefined;
  // Ctrl+C enquanto a linha de comando abria: nem começa
  await sinaisPendentes();
  if (sinalAntecipado()) {
    eco('aviso', 'interrompido antes de começar: nenhuma execução foi aberta');
    return 1;
  }
  const run = runner.iniciar({
    fonte,
    escopo,
    origem: 'cli',
    arquivo,
    nomeArquivo: caminho ? basename(caminho) : undefined,
    limite,
    eco,
  });
  return aguardarComParada(runner, run.id);
}

/** Deixa o Node tratar os sinais que chegaram enquanto a linha de comando abria. */
function sinaisPendentes(): Promise<void> {
  return new Promise((ok) => setImmediate(ok));
}

/**
 * Espera a execução terminar. Ctrl+C (SIGINT) ou o pedido de parada da API/tela (SIGTERM):
 * pede parada entre uma página e outra e fecha a auditoria direito.
 */
async function aguardarComParada(
  runner: JobRunner,
  id: number,
): Promise<number> {
  const parar = (sinal: NodeJS.Signals) => {
    eco('aviso', 'parando… aguarde fechar a execução');
    runner.parar(
      id,
      sinal === 'SIGINT'
        ? 'interrompida no terminal (Ctrl+C)'
        : 'execução interrompida a pedido',
    );
  };
  pararDeAnotar();
  process.once('SIGINT', parar);
  process.once('SIGTERM', parar);
  const antes = sinalAntecipado();
  if (antes) parar(antes);
  const r = await runner.aguardar(id);
  process.off('SIGINT', parar);
  process.off('SIGTERM', parar);
  return r && r.status === 'ok' ? 0 : 1;
}

/** Roda a execução que a API abriu (processo à parte, chamado pelo executor da API). */
async function continuar(runner: JobRunner, args: string[]): Promise<number> {
  const caminho = opcao(args, '--arquivo');
  const nome = opcao(args, '--nome');
  const limiteTxt = opcao(args, '--limite');
  const id = Number(args[0]);
  if (!Number.isInteger(id) || id < 1)
    throw new InvalidInputError('informe o número da execução');
  // a execução já está aberta: um pedido de parada que chegou enquanto abria fecha como parada
  await sinaisPendentes();
  runner.continuar(id, {
    arquivo: caminho ? readFileSync(resolve(caminho)) : undefined,
    nomeArquivo: caminho ? (nome ?? basename(caminho)) : undefined,
    limite: limiteTxt === undefined ? undefined : Number(limiteTxt),
    eco,
  });
  return aguardarComParada(runner, id);
}

async function principal(): Promise<number> {
  const [comando, ...args] = process.argv.slice(2);
  if (
    !comando ||
    comando === 'ajuda' ||
    comando === '--help' ||
    comando === '-h'
  ) {
    console.log(AJUDA);
    return comando ? 0 : 1;
  }
  const app = await NestFactory.createApplicationContext(CliModule, {
    logger: ['warn', 'error'],
  });
  try {
    const runner = app.get(JobRunner);
    const catalogo = app.get(IngestionCatalog);
    const execucoes = app.get<JobRunRepository>(JOB_RUN_REPOSITORY);
    switch (comando) {
      case 'fontes':
        for (const f of catalogo.fontes()) {
          const rec = f.recortes.length
            ? `${f.recortes.length} recortes (${f.recortes.slice(0, 8).join(', ')}${f.recortes.length > 8 ? ', …' : ''})`
            : 'recorte único';
          console.log(
            `${f.nome.padEnd(12)} ${f.rotulo.padEnd(16)} ${String(f.imoveis_ativos).padStart(6)} ativos · ${rec}`,
          );
        }
        return 0;
      case 'executar':
        return await executar(runner, args);
      case 'continuar':
        return await continuar(runner, args);
      case 'agenda':
        for (const a of catalogo.agendas()) {
          console.log(
            `#${a.agenda_id} ${a.horario} ${a.fonte}/${a.escopo || 'único'} ${a.ativo ? 'ligada' : 'desligada'}` +
              ` · próxima ${a.proxima_execucao ?? '—'} · última ${a.ultima_execucao ? linhaExecucao(a.ultima_execucao) : '—'}`,
          );
        }
        return 0;
      case 'agenda-agora': {
        let falhas = 0;
        let rodadas = 0;
        for (const a of execucoes.agendas()) {
          if (
            a.ativo !== 1 ||
            !estaNaHora(a.horario, new Date(), catalogo.rodouHoje(a))
          )
            continue;
          rodadas += 1;
          try {
            falhas += await executar(runner, [a.fonte, a.escopo]);
          } catch (e) {
            falhas += 1;
            eco(
              'erro',
              `${a.fonte}/${a.escopo || 'único'}: ${(e as Error).message}`,
            );
          }
        }
        if (!rodadas)
          eco(
            'info',
            'nenhuma agenda na hora (cada uma roda no máximo 1 vez por dia).',
          );
        return falhas ? 1 : 0;
      }
      case 'execucoes':
        for (const e of execucoes.listar({ fonte: args[0], limite: 20 }))
          console.log(linhaExecucao(e));
        return 0;
      case 'execucao': {
        const d = execucoes.buscar(Number(args[0]));
        if (!d)
          throw new InvalidInputError(`execução ${args[0]} não encontrada`);
        console.log(linhaExecucao(d));
        for (const r of d.recortes)
          console.log(
            `  ${r.recorte || 'único'}: ${r.status}${r.total === null ? '' : ` (${r.total})`}${r.erro ? ` — ${r.erro}` : ''}`,
          );
        for (const l of d.registro)
          console.log(
            `  ${l.quando.slice(11)} ${MARCA[l.nivel]} ${l.mensagem}`,
          );
        return 0;
      }
      default:
        console.error(`comando desconhecido: ${comando}\n\n${AJUDA}`);
        return 1;
    }
  } finally {
    await app.close();
  }
}

try {
  process.exitCode = await principal();
} catch (e) {
  console.error(e instanceof InvalidInputError ? `✗ ${e.message}` : e);
  process.exitCode = 1;
}
