/**
 * Adaptador do registro de processos: uma pasta (padrão dados/coletas) com um arquivo
 * `<execução>.pid` por coleta em andamento, contendo o número do processo que a roda.
 * Serve à API, à linha de comando e ao processo à parte da coleta, que usam a mesma pasta (quem
 * abre a coleta pela API é um intermediário, que grava o arquivo; ver separate-process.executor.ts).
 * O arquivo some quando a coleta termina; o que sobrar de um processo morto não vale nada
 * (`vivo` confere se o processo ainda existe).
 */
import {
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { ProcessRegistry } from '../../application/ports/job-executor.port.js';

/** O arquivo com o número do processo de uma execução. */
export const arquivoDoPid = (pasta: string, execucao: number): string =>
  join(pasta, `${execucao}.pid`);

/**
 * Idade mínima do processo para receber o pedido de parada. Nos primeiros instantes o Node ainda
 * está abrindo e o sinal o mataria antes de ele anotar o pedido (cli/parada-antecipada.ts);
 * um pedido mais cedo espera até lá.
 */
const IDADE_PARA_PARAR_MS = 500;

export class PidFolderRegistry implements ProcessRegistry {
  constructor(private readonly pasta: string) {}

  private arquivo(execucao: number): string {
    return arquivoDoPid(this.pasta, execucao);
  }

  registrar(execucao: number, pid: number): void {
    mkdirSync(this.pasta, { recursive: true });
    writeFileSync(this.arquivo(execucao), `${pid}\n`);
  }

  esquecer(execucao: number): void {
    rmSync(this.arquivo(execucao), { force: true });
  }

  private pid(execucao: number): number | null {
    try {
      const n = Number(readFileSync(this.arquivo(execucao), 'utf8').trim());
      return Number.isInteger(n) && n > 0 ? n : null;
    } catch {
      return null;
    }
  }

  vivo(execucao: number): boolean {
    const pid = this.pid(execucao);
    return pid !== null && existe(pid);
  }

  pedirParada(execucao: number): boolean {
    const pid = this.pid(execucao);
    if (pid === null || !existe(pid)) return false;
    const sinalizar = () => {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        // o processo acabou nesse meio-tempo
      }
    };
    let idade = Infinity;
    try {
      idade = Date.now() - statSync(this.arquivo(execucao)).mtimeMs;
    } catch {
      // sem arquivo: o processo não é novo
    }
    if (idade < IDADE_PARA_PARAR_MS)
      setTimeout(sinalizar, IDADE_PARA_PARAR_MS - idade).unref();
    else sinalizar();
    return true;
  }
}

/** O processo existe? (sinal 0 só confere; sem permissão = existe, é de outro usuário). */
function existe(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}
