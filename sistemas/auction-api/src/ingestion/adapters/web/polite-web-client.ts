/**
 * Acesso educado à web, igual para todas as fontes que leem sites (porta WebFetcher):
 * - respeita o robots.txt de cada site (e o Crawl-delay, se houver);
 * - espera um intervalo mínimo entre pedidos ao mesmo site (padrão: 3 segundos);
 * - guarda cópia local das páginas de lote por algumas horas (padrão: 20 h), legível e com
 *   limpeza (ver page-cache.ts): um lote conhecido não é pedido duas vezes no mesmo dia. As
 *   listas de lotes pedem sem cópia (usarCache: false);
 * - se identifica com um nome genérico do projeto, sem dados pessoais.
 * Falha de acesso vira SourceError com mensagem clara.
 */
import { SourceError } from '../../domain/errors.js';
import type {
  FetchOptions,
  WebFetcher,
} from '../../application/ports/web-fetcher.port.js';
import { PageCache } from './page-cache.js';
import { RobotsRules } from './robots.js';

export const AGENTE = 'captacao-imoveis/0.1 (coleta diaria, uso interno)';
const TAMANHO_MAX = 30 * 1024 * 1024;

/** Resposta de um pedido: o conteúdo e o tipo que o site informou (Content-Type). */
interface Resposta {
  dados: Buffer;
  tipo: string | null;
}

export interface PoliteWebClientOptions {
  agente?: string;
  /** Segundos entre pedidos ao mesmo site. */
  intervalo?: number;
  timeoutMs?: number;
  /** Pasta da cópia local (null = sem cópia). */
  pastaCache?: string | null;
  validadeCacheHoras?: number;
  /** Cópias mais velhas que isto são apagadas (padrão: 48 h). */
  limpezaCacheHoras?: number;
  /** Trocáveis nos testes. */
  buscar?: typeof fetch;
  dormir?: (ms: number, sinal?: AbortSignal) => Promise<void>;
  relogio?: () => number;
}

function esperar(ms: number, sinal?: AbortSignal): Promise<void> {
  return new Promise((ok, falha) => {
    if (sinal?.aborted)
      return falha(
        sinal.reason instanceof Error
          ? sinal.reason
          : new Error('interrompido'),
      );
    const t = setTimeout(() => {
      sinal?.removeEventListener('abort', parar);
      ok();
    }, ms);
    const parar = () => {
      clearTimeout(t);
      falha(
        sinal?.reason instanceof Error
          ? sinal.reason
          : new Error('interrompido'),
      );
    };
    sinal?.addEventListener('abort', parar, { once: true });
  });
}

export class PoliteWebClient implements WebFetcher {
  readonly agente: string;
  private readonly intervalo: number;
  private readonly timeoutMs: number;
  private readonly cache: PageCache | null;
  private readonly buscar: typeof fetch;
  private readonly dormir: (ms: number, sinal?: AbortSignal) => Promise<void>;
  private readonly relogio: () => number;
  private readonly robots = new Map<string, RobotsRules>();
  private readonly ultimo = new Map<string, number>();
  /** Fila por site: dois jobs no mesmo site esperam a vez (o ritmo vale para o site, não para o job). */
  private readonly filas = new Map<string, Promise<unknown>>();
  /** Pedidos de fato feitos à rede. */
  pedidos = 0;

  constructor(opcoes: PoliteWebClientOptions = {}) {
    this.agente = opcoes.agente ?? AGENTE;
    this.intervalo = (opcoes.intervalo ?? 3) * 1000;
    this.timeoutMs = opcoes.timeoutMs ?? 30_000;
    this.cache = opcoes.pastaCache
      ? new PageCache(opcoes.pastaCache, {
          validadeMs: (opcoes.validadeCacheHoras ?? 20) * 3600_000,
          limpezaMs: (opcoes.limpezaCacheHoras ?? 48) * 3600_000,
        })
      : null;
    this.buscar = opcoes.buscar ?? fetch;
    this.dormir = opcoes.dormir ?? esperar;
    this.relogio = opcoes.relogio ?? (() => performance.now());
  }

  async baixar(url: string, opcoes: FetchOptions = {}): Promise<Buffer> {
    let alvo: URL;
    try {
      alvo = new URL(url);
    } catch {
      throw new SourceError(`endereço inválido: ${url}`);
    }
    if (!['https:', 'http:'].includes(alvo.protocol) || !alvo.host)
      throw new SourceError(`endereço inválido: ${url}`);

    const respeitar = (opcoes.respeitarRobots ?? true) && !opcoes.sobDemanda;
    if (respeitar && !(await this.permitido(url, opcoes.sinal))) {
      throw new SourceError(
        `o robots.txt de ${alvo.host} não permite acessar ${alvo.pathname}`,
      );
    }

    // sem cópia local pedida: nem lê nem grava (uma página de bloqueio não vira "cópia")
    const cache = (opcoes.usarCache ?? true) ? this.cache : null;
    const copia = cache?.ler(url);
    if (copia) return copia;
    const { dados, tipo } = await this.pedir(url, opcoes);
    cache?.gravar(url, dados, tipo);
    return dados;
  }

  async permitido(url: string, sinal?: AbortSignal): Promise<boolean> {
    return (await this.regras(url, sinal)).podeBuscar(this.agente, url);
  }

  private async regras(url: string, sinal?: AbortSignal): Promise<RobotsRules> {
    const u = new URL(url);
    const base = `${u.protocol}//${u.host}`;
    const conhecida = this.robots.get(base);
    if (conhecida) return conhecida;
    let regras: RobotsRules;
    try {
      const texto = (
        await this.pedir(`${base}/robots.txt`, { sinal })
      ).dados.toString('utf8');
      regras = RobotsRules.parse(texto);
    } catch (e) {
      if (e instanceof SourceError && /respondeu 404/.test(e.message)) {
        regras = RobotsRules.parse(''); // sem robots.txt = sem restrições
      } else if (e instanceof SourceError) {
        regras = RobotsRules.bloquearTudo(); // inacessível (não 404): por cautela, não coleta
      } else {
        throw e;
      }
    }
    this.robots.set(base, regras);
    return regras;
  }

  private intervaloDoHost(host: string): number {
    const rp =
      this.robots.get(`https://${host}`) ?? this.robots.get(`http://${host}`);
    const atraso = rp?.crawlDelay(this.agente) ?? 0;
    return Math.max(this.intervalo, atraso * 1000);
  }

  /** Um pedido por vez por site, respeitando o intervalo. */
  private pedir(url: string, opcoes: FetchOptions): Promise<Resposta> {
    const host = new URL(url).host;
    const anterior = this.filas.get(host) ?? Promise.resolve();
    const atual = anterior
      .catch(() => undefined)
      .then(() => this.pedirAgora(url, host, opcoes));
    this.filas.set(host, atual);
    return atual;
  }

  private async pedirAgora(
    url: string,
    host: string,
    opcoes: FetchOptions,
  ): Promise<Resposta> {
    const espera =
      this.intervaloDoHost(host) -
      (this.relogio() - (this.ultimo.get(host) ?? -1e12));
    if (espera > 0) await this.dormir(espera, opcoes.sinal);
    // Relógio próprio (não AbortSignal.timeout + AbortSignal.any: no Node o sinal combinado pode
    // ser recolhido e nunca disparar, deixando a coleta presa numa conexão aberta).
    const ms = opcoes.timeoutMs ?? this.timeoutMs;
    const controle = new AbortController();
    let esgotou = false;
    let desistir: (e: Error) => void = () => undefined;
    const prazo = new Promise<never>((_, falha) => (desistir = falha));
    const timer = setTimeout(() => {
      esgotou = true;
      controle.abort(new Error('tempo esgotado'));
      desistir(new Error('tempo esgotado'));
    }, ms);
    const repassar = () => {
      controle.abort(opcoes.sinal?.reason);
      desistir(
        opcoes.sinal?.reason instanceof Error
          ? opcoes.sinal.reason
          : new Error('interrompido'),
      );
    };
    if (opcoes.sinal?.aborted) repassar();
    else opcoes.sinal?.addEventListener('abort', repassar, { once: true });
    try {
      // a corrida garante a saída mesmo se o fetch ignorar o cancelamento
      return await Promise.race([
        (async () => {
          const resp = await this.buscar(url, {
            headers: {
              'User-Agent': opcoes.agente ?? this.agente,
              'Accept-Language': 'pt-BR',
            },
            redirect: 'follow',
            signal: controle.signal,
          });
          if (!resp.ok)
            throw new SourceError(
              `o site respondeu ${resp.status} para ${url}`,
            );
          const dados = Buffer.from(await resp.arrayBuffer());
          if (dados.length > TAMANHO_MAX)
            throw new SourceError(`resposta grande demais de ${url}`);
          return { dados, tipo: resp.headers?.get('content-type') ?? null };
        })(),
        prazo,
      ]);
    } catch (e) {
      if (e instanceof SourceError) throw e;
      if (opcoes.sinal?.aborted)
        throw opcoes.sinal.reason instanceof Error ? opcoes.sinal.reason : e;
      const err = e as Error & { cause?: { code?: string; message?: string } };
      const motivo = esgotou
        ? 'tempo esgotado'
        : (err.cause?.code ?? err.cause?.message ?? err.message);
      throw new SourceError(`não foi possível acessar ${url} (${motivo})`);
    } finally {
      clearTimeout(timer);
      opcoes.sinal?.removeEventListener('abort', repassar);
      this.ultimo.set(host, this.relogio());
      this.pedidos++;
    }
  }
}
