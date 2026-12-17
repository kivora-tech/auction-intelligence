/**
 * Leitor de robots.txt com a mesma semântica do `urllib.robotparser` do Python (que o sistema
 * antigo usava): o primeiro grupo que se aplica ao agente vale, a primeira regra que casa vale,
 * e o caminho casa por prefixo (sem curingas). Assim a coleta continua pedindo exatamente o que
 * já pedia.
 */

/** `urllib.parse.quote` com safe='/': mantém letras, dígitos, `_.-~` e `/`. */
function quotePython(texto: string): string {
  const bytes = new TextEncoder().encode(texto);
  let saida = '';
  for (const b of bytes) {
    const c = String.fromCharCode(b);
    saida += /[A-Za-z0-9_.\-~/]/.test(c)
      ? c
      : `%${b.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return saida;
}

function unquote(texto: string): string {
  try {
    return decodeURIComponent(texto);
  } catch {
    return texto;
  }
}

class RuleLine {
  readonly path: string;
  constructor(
    path: string,
    readonly allowance: boolean,
  ) {
    // "Disallow:" vazio = tudo liberado
    if (path === '' && !allowance) this.allowance = true;
    this.path = quotePython(caminhoDaUrl(path));
  }
  appliesTo(nome: string): boolean {
    return this.path === '*' || nome.startsWith(this.path);
  }
}

class Entry {
  useragents: string[] = [];
  rules: RuleLine[] = [];
  delay: number | null = null;

  appliesTo(useragent: string): boolean {
    const ua = useragent.split('/')[0].toLowerCase();
    for (const agente of this.useragents) {
      if (agente === '*') return true;
      if (ua.includes(agente.toLowerCase())) return true;
    }
    return false;
  }

  allowance(nome: string): boolean {
    for (const r of this.rules) if (r.appliesTo(nome)) return r.allowance;
    return true;
  }
}

/** path;params?query#fragment de uma URL (como urlunparse(('', '', ...)) do Python). */
function caminhoDaUrl(url: string): string {
  const semEsquema = url.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/?#]*/, '');
  return semEsquema;
}

export class RobotsRules {
  private entries: Entry[] = [];
  private defaultEntry: Entry | null = null;
  disallowAll = false;
  allowAll = false;

  static parse(texto: string): RobotsRules {
    const rp = new RobotsRules();
    rp.ler(texto.split(/\r\n|\r|\n/));
    return rp;
  }

  static bloquearTudo(): RobotsRules {
    const rp = new RobotsRules();
    rp.disallowAll = true;
    return rp;
  }

  private adicionar(e: Entry): void {
    if (e.useragents.includes('*')) {
      if (this.defaultEntry === null) this.defaultEntry = e;
    } else {
      this.entries.push(e);
    }
  }

  private ler(linhas: string[]): void {
    // estado 0: começo / 1: viu user-agent / 2: viu regra
    let estado = 0;
    let entrada = new Entry();
    for (let linha of linhas) {
      if (!linha) {
        if (estado === 1) {
          entrada = new Entry();
          estado = 0;
        } else if (estado === 2) {
          this.adicionar(entrada);
          entrada = new Entry();
          estado = 0;
        }
      }
      const comentario = linha.indexOf('#');
      if (comentario >= 0) linha = linha.slice(0, comentario);
      linha = linha.trim();
      if (!linha) continue;
      const pos = linha.indexOf(':');
      if (pos < 0) continue;
      const chave = linha.slice(0, pos).trim().toLowerCase();
      const valor = unquote(linha.slice(pos + 1).trim());
      if (chave === 'user-agent') {
        if (estado === 2) {
          this.adicionar(entrada);
          entrada = new Entry();
        }
        entrada.useragents.push(valor);
        estado = 1;
      } else if (chave === 'disallow' || chave === 'allow') {
        if (estado !== 0) {
          entrada.rules.push(new RuleLine(valor, chave === 'allow'));
          estado = 2;
        }
      } else if (chave === 'crawl-delay') {
        if (estado !== 0) {
          if (/^\d+$/.test(valor.trim())) entrada.delay = Number(valor.trim());
          estado = 2;
        }
      } else if (chave === 'request-rate') {
        if (estado !== 0) estado = 2;
      }
    }
    if (estado === 2) this.adicionar(entrada);
  }

  podeBuscar(useragent: string, url: string): boolean {
    if (this.disallowAll) return false;
    if (this.allowAll) return true;
    let caminho = quotePython(caminhoDaUrl(unquote(url)));
    if (!caminho) caminho = '/';
    for (const e of this.entries)
      if (e.appliesTo(useragent)) return e.allowance(caminho);
    if (this.defaultEntry) return this.defaultEntry.allowance(caminho);
    return true;
  }

  crawlDelay(useragent: string): number | null {
    for (const e of this.entries) if (e.appliesTo(useragent)) return e.delay;
    return this.defaultEntry?.delay ?? null;
  }
}
