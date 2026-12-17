/**
 * Cópia local das páginas lidas pelas coletas (pasta padrão dados/cache_web), legível e limpa:
 *
 *   cache_web/<site>/<2 primeiros caracteres>/<sha256 do endereço>.<extensão>
 *   cache_web/<site>/indice.tsv        baixado_em, arquivo e endereço de cada cópia gravada
 *
 * - a extensão vem do tipo da resposta (html, pdf, csv, json, xml, txt) ou, sem ele, do começo do
 *   conteúdo; assim a cópia abre direto no navegador ou no leitor de PDF;
 * - para achar a cópia de um endereço: procure o endereço no indice.tsv do site;
 * - a cópia vale por algumas horas (padrão 20 h); depois disso é baixada de novo;
 * - cópias com mais de 48 h (padrão) não servem para nada e são apagadas na primeira gravação de
 *   cada processo de coleta (e no máximo a cada 6 h). O banco não é tocado: aqui só há cópias de
 *   páginas que podem ser baixadas de novo.
 */
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

export const INDICE = 'indice.tsv';
const CABECALHO = 'baixado_em\tarquivo\tendereco\n';
/** Intervalo mínimo entre duas limpezas no mesmo processo. */
const LIMPEZA_A_CADA_MS = 6 * 3600_000;

const POR_TIPO: [RegExp, string][] = [
  [/html/, 'html'],
  [/pdf/, 'pdf'],
  [/csv/, 'csv'],
  [/json/, 'json'],
  [/xml/, 'xml'],
  [/text\/plain/, 'txt'],
];

/** Extensão do arquivo pelo tipo da resposta ou, sem ele, pelo começo do conteúdo. */
export function extensao(tipo: string | null, dados: Buffer): string {
  const t = (tipo ?? '').toLowerCase();
  for (const [re, ext] of POR_TIPO) if (re.test(t)) return ext;
  if (dados.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  const inicio = dados.subarray(0, 512).toString('latin1').trimStart();
  if (inicio.startsWith('<')) return 'html';
  if (inicio.startsWith('{') || inicio.startsWith('[')) return 'json';
  return 'bin';
}

/** Hora local `AAAA-MM-DDTHH:MM:SS` (a mesma forma das datas do banco). */
function horaLocal(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export interface PageCacheOptions {
  /** Validade de uma cópia para ser usada em vez de baixar de novo. */
  validadeMs: number;
  /** Idade a partir da qual a cópia é apagada. */
  limpezaMs: number;
  /** Relógio de parede (troca nos testes). */
  agora?: () => number;
}

export interface CacheCleanup {
  arquivos: number;
  bytes: number;
}

export class PageCache {
  private readonly agora: () => number;
  private ultimaLimpeza = -Infinity;

  constructor(
    private readonly pasta: string,
    private readonly o: PageCacheOptions,
  ) {
    this.agora = o.agora ?? Date.now;
  }

  private local(url: string): { site: string; pasta: string; nome: string } {
    const h = createHash('sha256').update(url).digest('hex');
    const site = new URL(url).host;
    return { site, pasta: join(this.pasta, site, h.slice(0, 2)), nome: h };
  }

  /** Cópias do endereço já gravadas (qualquer extensão). */
  private copias(url: string): string[] {
    const { pasta, nome } = this.local(url);
    if (!existsSync(pasta)) return [];
    return readdirSync(pasta)
      .filter((f) => f.startsWith(`${nome}.`))
      .map((f) => join(pasta, f));
  }

  /** A cópia ainda válida do endereço, ou null. */
  ler(url: string): Buffer | null {
    for (const arquivo of this.copias(url)) {
      if (this.agora() - statSync(arquivo).mtimeMs < this.o.validadeMs)
        return readFileSync(arquivo);
    }
    return null;
  }

  /** Grava a cópia (troca a anterior do mesmo endereço) e anota no índice do site. */
  gravar(url: string, dados: Buffer, tipo: string | null): void {
    this.limparSeEstiverNaHora();
    const { site, pasta, nome } = this.local(url);
    const arquivo = `${nome}.${extensao(tipo, dados)}`;
    mkdirSync(pasta, { recursive: true });
    for (const antiga of this.copias(url))
      if (!antiga.endsWith(arquivo)) rmSync(antiga, { force: true });
    writeFileSync(join(pasta, arquivo), dados);
    const indice = join(this.pasta, site, INDICE);
    if (!existsSync(indice)) writeFileSync(indice, CABECALHO);
    appendFileSync(
      indice,
      `${horaLocal(this.agora())}\t${join(nome.slice(0, 2), arquivo)}\t${url.replace(/[\t\n]/g, ' ')}\n`,
    );
  }

  private limparSeEstiverNaHora(): void {
    if (this.agora() - this.ultimaLimpeza < LIMPEZA_A_CADA_MS) return;
    this.ultimaLimpeza = this.agora();
    this.limpar();
  }

  /**
   * Apaga as cópias mais velhas que o limite (também as do formato antigo, sem extensão), as
   * pastas que ficaram vazias e, no índice de cada site, as linhas de arquivos que não existem mais.
   */
  limpar(): CacheCleanup {
    const r: CacheCleanup = { arquivos: 0, bytes: 0 };
    if (!existsSync(this.pasta)) return r;
    const limite = this.agora() - this.o.limpezaMs;
    for (const site of readdirSync(this.pasta, { withFileTypes: true })) {
      if (!site.isDirectory()) continue;
      const raiz = join(this.pasta, site.name);
      let apagou = false;
      for (const sub of readdirSync(raiz, { withFileTypes: true })) {
        if (!sub.isDirectory()) continue;
        const dir = join(raiz, sub.name);
        for (const f of readdirSync(dir)) {
          const arquivo = join(dir, f);
          const st = statSync(arquivo);
          if (st.mtimeMs >= limite) continue;
          rmSync(arquivo, { force: true });
          r.arquivos += 1;
          r.bytes += st.size;
          apagou = true;
        }
        if (!readdirSync(dir).length) rmdirSync(dir);
      }
      const indice = join(raiz, INDICE);
      if (apagou && existsSync(indice)) {
        // uma linha por arquivo que ainda existe: a da gravação mais recente
        const ultima = new Map<string, string>();
        for (const l of readFileSync(indice, 'utf8').split('\n').slice(1)) {
          const arquivo = l.split('\t')[1];
          if (!arquivo || !existsSync(join(raiz, arquivo))) continue;
          ultima.delete(arquivo);
          ultima.set(arquivo, l);
        }
        writeFileSync(
          indice,
          CABECALHO + [...ultima.values()].map((l) => `${l}\n`).join(''),
        );
      }
      if (!readdirSync(raiz).filter((f) => f !== INDICE).length)
        rmSync(raiz, { recursive: true, force: true });
    }
    return r;
  }
}
