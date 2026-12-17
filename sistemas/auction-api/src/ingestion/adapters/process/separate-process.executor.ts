/**
 * Executor da API: cada coleta roda num processo à parte, a linha de comando
 * `ingestion.cli.js continuar <execução>`, que NÃO é filho da API. Assim, reiniciar a API ou
 * desligá-la não corta a coleta: ela termina e fecha a própria auditoria no banco, e a tela
 * acompanha pelo id como antes.
 *
 * Por que um intermediário: o modo watch (`nest start --watch`) reinicia a API matando a árvore
 * inteira de processos dela, não só o processo da API. Um processo apenas "detached" continua na
 * árvore (o pai é a API) e morreria junto. Então a API abre um intermediário, que abre a coleta e
 * sai na hora: a coleta fica sem pai (o sistema adota) e fora da árvore da API. O intermediário
 * grava o número do processo da coleta em `<id>.pid` antes de sair.
 *
 * Como a API não é mais a mãe do processo, quem percebe uma coleta que caiu é o JobRunner, pelo
 * registro de processos (`fecharOrfas`, ao subir a API, a cada volta da agenda e antes de abrir
 * outra coleta), e quem pede a parada é o registro (`pedirParada`).
 *
 * Na pasta de processos (padrão dados/coletas) ficam, por execução:
 * - `<id>.pid`: o processo que roda a coleta (ver PidFolderRegistry);
 * - `<id>.log`: o que o processo escreveu na saída (útil se ele cair antes de gravar no banco);
 * - `<id>-<nome>`: o arquivo enviado pela tela (ex.: a lista CSV da Caixa), que o processo lê.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type {
  JobExecution,
  JobExecutor,
} from '../../application/ports/job-executor.port.js';
import type { RunJobResult } from '../../application/run-ingestion-job.use-case.js';
import { arquivoDoPid } from './pid-folder.registry.js';

export interface SeparateProcessOptions {
  /** Pasta da API (cwd do processo da coleta). */
  pastaApi: string;
  /** Pasta de processos, logs e arquivos enviados. */
  pastaProcessos: string;
  /** Comando que roda a execução (padrão: node dist/.../ingestion.cli.js continuar <id>). */
  comando?: (args: string[]) => { programa: string; argumentos: string[] };
}

/** Caminho da linha de comando compilada, a partir da pasta da API. */
const CLI_COMPILADA = join(
  'dist',
  'ingestion',
  'adapters',
  'cli',
  'ingestion.cli.js',
);

/**
 * O intermediário (CommonJS, via `node -e`): abre a coleta separada, anota o número dela e sai.
 * Argumentos: programa, argumentos em JSON, arquivo de log, arquivo do número do processo.
 */
const INTERMEDIARIO = `
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const [programa, args, log, pid] = process.argv.slice(1);
const saida = fs.openSync(log, 'a');
const filho = spawn(programa, JSON.parse(args), { detached: true, stdio: ['ignore', saida, saida] });
if (filho.pid === undefined) {
  filho.on('error', () => undefined);
  fs.appendFileSync(log, 'o processo da coleta não abriu: ' + programa + '\\n');
  process.exit(1);
}
fs.writeFileSync(pid, filho.pid + '\\n');
filho.unref();
process.exit(0);
`;

export class SeparateProcessExecutor implements JobExecutor {
  private readonly comando: (args: string[]) => {
    programa: string;
    argumentos: string[];
  };

  constructor(private readonly o: SeparateProcessOptions) {
    this.comando =
      o.comando ??
      ((args) => ({
        programa: process.execPath,
        argumentos: [join(o.pastaApi, CLI_COMPILADA), ...args],
      }));
  }

  pronto(): string | null {
    if (this.o.comando) return null;
    return existsSync(join(this.o.pastaApi, CLI_COMPILADA))
      ? null
      : `a coleta roda a partir do build da API, que não foi encontrado (${CLI_COMPILADA}): rode "npm run build"`;
  }

  rodar(p: JobExecution): void {
    mkdirSync(this.o.pastaProcessos, { recursive: true });
    const args = ['continuar', String(p.execucao)];
    if (p.arquivo) {
      const nome = limparNome(p.nomeArquivo) || 'arquivo';
      const caminho = join(this.o.pastaProcessos, `${p.execucao}-${nome}`);
      writeFileSync(caminho, p.arquivo);
      args.push('--arquivo', caminho, '--nome', p.nomeArquivo || nome);
    }
    if (p.limite !== undefined) args.push('--limite', String(p.limite));

    const { programa, argumentos } = this.comando(args);
    const intermediario = spawn(
      process.execPath,
      [
        '-e',
        INTERMEDIARIO,
        programa,
        JSON.stringify(argumentos),
        join(this.o.pastaProcessos, `${p.execucao}.log`),
        arquivoDoPid(this.o.pastaProcessos, p.execucao),
      ],
      {
        cwd: this.o.pastaApi,
        detached: true,
        stdio: 'ignore',
        env: process.env,
      },
    );
    if (intermediario.pid === undefined) {
      intermediario.on('error', () => undefined); // a falha vira erro de quem pediu, abaixo
      throw new Error('o sistema não deixou abrir o processo da coleta');
    }
    intermediario.unref();
  }

  /** A coleta não é filha da API: quem sabe se ela está viva é o registro de processos. */
  rodando(): boolean {
    return false;
  }

  /** O pedido de parada vai pelo registro de processos (o mesmo sinal do Ctrl+C). */
  parar(): boolean {
    return false;
  }

  aguardar(): Promise<RunJobResult | null> {
    return Promise.resolve(null);
  }

  /** A API desligou: as coletas seguem nos seus processos e fecham a auditoria sozinhas. */
  pararTudo(): Promise<void> {
    return Promise.resolve();
  }
}

/** Nome de arquivo sem pasta nem caracteres estranhos (o caminho nunca vem de quem envia). */
function limparNome(nome?: string): string {
  return basename((nome ?? '').replace(/\\/g, '/'))
    .replace(/[^\w.-]+/g, '_')
    .slice(0, 80);
}
