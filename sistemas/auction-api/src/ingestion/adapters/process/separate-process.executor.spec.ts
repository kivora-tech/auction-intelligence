import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PropertySource } from '../../application/ports/property-source.port.js';
import { PidFolderRegistry } from './pid-folder.registry.js';
import { SeparateProcessExecutor } from './separate-process.executor.js';

const pastas: string[] = [];
function pastaTemporaria(): string {
  const p = mkdtempSync(join(tmpdir(), 'coletas-'));
  pastas.push(p);
  return p;
}
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});

/** Processo de mentira no lugar da linha de comando: anota os argumentos e o pedido de parada. */
const FILHO = `
import { writeFileSync } from 'node:fs';
const [, , modo, saida, ...args] = process.argv;
process.on('SIGTERM', () => { writeFileSync(saida + '.sinal', 'SIGTERM'); process.exit(0); });
writeFileSync(saida, JSON.stringify(args));
if (modo === 'cai') process.exit(3);
setInterval(() => {}, 1000);
`;

function montar(modo: 'cai' | 'espera') {
  const pasta = pastaTemporaria();
  const script = join(pasta, 'filho.mjs');
  writeFileSync(script, FILHO);
  const saida = join(pasta, 'args.json');
  const processos = new PidFolderRegistry(join(pasta, 'coletas'));
  const executor = new SeparateProcessExecutor({
    pastaApi: pasta,
    pastaProcessos: join(pasta, 'coletas'),
    comando: (args) => ({
      programa: process.execPath,
      argumentos: [script, modo, saida, ...args],
    }),
  });
  const fonte = { nome: 'falsa' } as PropertySource;
  return { pasta, saida, processos, executor, id: 7, fonte };
}

/** Pai de um processo (1 = adotado pelo sistema: fora da árvore de quem o abriu). */
const paiDe = (pid: number) =>
  Number(
    execFileSync('ps', ['-o', 'ppid=', '-p', String(pid)])
      .toString()
      .trim(),
  );

const pidDe = (t: ReturnType<typeof montar>) =>
  Number(readFileSync(join(t.pasta, 'coletas', `${t.id}.pid`), 'utf8'));

describe('registro de processos numa pasta', () => {
  it('sabe se o processo de cada execução está vivo', () => {
    const r = new PidFolderRegistry(join(pastaTemporaria(), 'coletas'));
    expect(r.vivo(1)).toBe(false);
    r.registrar(1, process.pid);
    expect(r.vivo(1)).toBe(true);
    r.esquecer(1);
    expect(r.vivo(1)).toBe(false);
    // processo que já terminou
    const morto = spawnSync(process.execPath, ['-e', '0']).pid;
    r.registrar(2, morto);
    expect(r.vivo(2)).toBe(false);
    expect(r.pedirParada(2)).toBe(false);
  });

  it('manda o pedido de parada ao processo', async () => {
    const r = new PidFolderRegistry(join(pastaTemporaria(), 'coletas'));
    const filho = spawn(process.execPath, [
      '-e',
      "process.on('SIGTERM', () => process.exit(7)); console.log('pronto'); setInterval(() => {}, 1000)",
    ]);
    const saiu = new Promise<number | null>((ok) => filho.on('exit', ok));
    // só depois de o filho instalar o tratador (com a máquina ocupada, o Node demora a abrir)
    await new Promise((ok) => filho.stdout.once('data', ok));
    r.registrar(3, filho.pid!);
    expect(r.pedirParada(3)).toBe(true);
    expect(await saiu).toBe(7);
  });
});

describe('coleta num processo à parte', () => {
  it('abre a coleta fora da árvore de processos da API e guarda o arquivo enviado', async () => {
    const t = montar('espera');
    t.executor.rodar({
      execucao: t.id,
      fonte: t.fonte,
      escopo: 'SP',
      origem: 'tela',
      arquivo: Buffer.from('a;b\n1;2\n'),
      nomeArquivo: '../Lista imoveis SP.csv',
      limite: 5,
    });
    await vi.waitFor(() => expect(t.processos.vivo(t.id)).toBe(true));
    await vi.waitFor(() => expect(existsSync(t.saida)).toBe(true));
    const guardado = join(t.pasta, 'coletas', `${t.id}-Lista_imoveis_SP.csv`);
    expect(JSON.parse(readFileSync(t.saida, 'utf8'))).toEqual([
      'continuar',
      String(t.id),
      '--arquivo',
      guardado,
      '--nome',
      '../Lista imoveis SP.csv',
      '--limite',
      '5',
    ]);
    expect(readFileSync(guardado, 'utf8')).toBe('a;b\n1;2\n');
    // quem mata a árvore de processos da API (o modo watch ao reiniciar) não alcança a coleta
    expect(paiDe(pidDe(t))).not.toBe(process.pid);
    expect(paiDe(pidDe(t))).toBe(1);

    // desligar a API não mexe na coleta; parar vai pelo registro (o mesmo pedido do Ctrl+C)
    await t.executor.pararTudo();
    expect(t.processos.vivo(t.id)).toBe(true);
    expect(t.executor.parar()).toBe(false);
    expect(t.processos.pedirParada(t.id)).toBe(true);
    await vi.waitFor(() =>
      expect(readFileSync(`${t.saida}.sinal`, 'utf8')).toBe('SIGTERM'),
    );
    await vi.waitFor(() => expect(t.processos.vivo(t.id)).toBe(false));
  });

  it('coleta que cai: o processo some e o registro diz que não está viva', async () => {
    const t = montar('cai');
    t.executor.rodar({
      execucao: t.id,
      fonte: t.fonte,
      escopo: 'SP',
      origem: 'tela',
    });
    await vi.waitFor(() =>
      expect(existsSync(join(t.pasta, 'coletas', `${t.id}.pid`))).toBe(true),
    );
    await vi.waitFor(() => expect(t.processos.vivo(t.id)).toBe(false));
  });

  it('programa que não abre: fica anotado no registro de saída da execução', async () => {
    const pasta = pastaTemporaria();
    const executor = new SeparateProcessExecutor({
      pastaApi: pasta,
      pastaProcessos: join(pasta, 'coletas'),
      comando: () => ({ programa: join(pasta, 'nao-existe'), argumentos: [] }),
    });
    executor.rodar({
      execucao: 9,
      fonte: { nome: 'falsa' } as PropertySource,
      escopo: 'SP',
      origem: 'tela',
    });
    await vi.waitFor(() =>
      expect(readFileSync(join(pasta, 'coletas', '9.log'), 'utf8')).toContain(
        'o processo da coleta não abriu',
      ),
    );
    expect(existsSync(join(pasta, 'coletas', '9.pid'))).toBe(false);
  });

  it('sem o build da API, diz o que fazer', () => {
    const pasta = pastaTemporaria();
    const executor = new SeparateProcessExecutor({
      pastaApi: pasta,
      pastaProcessos: join(pasta, 'coletas'),
    });
    expect(executor.pronto()).toMatch(/rode "npm run build"/);
  });
});
