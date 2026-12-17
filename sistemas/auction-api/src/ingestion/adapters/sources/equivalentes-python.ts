/**
 * Comportamentos do Python que as fontes imitam.
 *
 * As fontes foram traduzidas do sistema antigo em Python, e o que elas gravam tem que continuar
 * igual ao que já está no banco: o mesmo texto cortado no mesmo lugar, o mesmo número arredondado
 * do mesmo jeito. Senão, a coleta seguinte marcaria imóveis como "alterado" só por diferença de
 * linguagem. Aqui fica uma versão só de cada comportamento, com testes próprios
 * (equivalentes-python.spec.ts). O que é próprio de cada site fica no arquivo da fonte.
 */

// ------------------------------------------------------------------ bytes e espaços

/** `bytes.decode("utf-8", "replace")`: lê os bytes da página como texto, mantendo o BOM. */
export function utf8(dados: Uint8Array): string {
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(dados);
}

/**
 * Caracteres que o Python considera espaço (`\s` e `str.strip()`). O `\s` do JS inclui U+FEFF
 * e não inclui U+001C a U+001F nem U+0085.
 */
export const ESPACO =
  '\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
/** Uma sequência de espaços, no sentido do Python (para trocar por um espaço só). */
export const RE_ESPACOS = new RegExp(`[${ESPACO}]+`, 'g');
const RE_PONTAS = new RegExp(`^[${ESPACO}]+|[${ESPACO}]+$`, 'g');

/** `str.strip()`: tira os espaços das pontas. */
export function strip(s: string): string {
  return s.replace(RE_PONTAS, '');
}

/** `str.strip(caracteres)`: tira das pontas os caracteres dados. */
export function aparar(s: string, caracteres: string): string {
  let i = 0;
  let j = s.length;
  while (i < j && caracteres.includes(s[i])) i++;
  while (j > i && caracteres.includes(s[j - 1])) j--;
  return s.slice(i, j);
}

/** `str.title()`: maiúscula só depois de caractere sem caixa. */
export function title(s: string): string {
  let saida = '';
  let anteriorComCaixa = false;
  for (const c of s) {
    saida += anteriorComCaixa ? c.toLowerCase() : c.toUpperCase();
    anteriorComCaixa = /\p{Cased}/u.test(c);
  }
  return saida;
}

// ------------------------------------------------------------------ pedaços de texto
// O JS conta um emoji como 2 posições e o Python como 1: estas funções contam como o Python.

/** `s[inicio:inicio+n]`: n caracteres a partir de `inicio`. */
export function fatia(s: string, inicio: number, n: number): string {
  let fim = inicio;
  for (let k = 0; k < n && fim < s.length; k++)
    fim += (s.codePointAt(fim) ?? 0) > 0xffff ? 2 : 1;
  return s.slice(inicio, fim);
}

/** `s[:n]`: os n primeiros caracteres. */
export function cortar(s: string, n: number): string {
  return fatia(s, 0, n);
}

/** Posição vinda de `find` usada como fim de um corte: -1 (não achou) é o último caractere. */
export function indicePy(s: string, i: number): number {
  if (i >= 0) return i;
  const n = s.length;
  const par =
    n >= 2 &&
    /[\uDC00-\uDFFF]/.test(s[n - 1]) &&
    /[\uD800-\uDBFF]/.test(s[n - 2]);
  return Math.max(n - (par ? 2 : 1), 0);
}

/** `s[inicio:fim]` com `fim` vindo de `find` (-1 = até antes do último caractere). */
export function trecho(s: string, inicio: number, fim: number): string {
  return s.slice(inicio, indicePy(s, fim));
}

// ------------------------------------------------------------------ expressões regulares

/** `\b` do Python é Unicode: letra acentuada conta como parte da palavra. */
const LETRA = String.raw`[\p{L}\p{N}_]`;

/** A palavra `p` inteira, com o `\b` do Python em volta. */
export function palavra(p: string): RegExp {
  return new RegExp(`(?<!${LETRA})${p}(?!${LETRA})`, 'u');
}

/** `re.escape`: o texto como ele é, dentro de uma expressão regular. */
export function escaparRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ------------------------------------------------------------------ números e JSON

/** `round(x, casas)`: arredonda o valor exato do double; empate exato vai para o par. */
export function arredondar(x: number, casas: number): number {
  if (!Number.isFinite(x) || Math.abs(x) >= 1e21) return x;
  // oxlint-disable-next-line number-arg-out-of-range -- toFixed aceita até 100 desde o ES2018
  const exato = Math.abs(x).toFixed(100);
  const corte = exato.indexOf('.') + 1 + casas;
  if (/^50*$/.test(exato.slice(corte))) {
    const truncado = exato.slice(0, corte);
    const par = Number(truncado.replace('.', '').slice(-1)) % 2 === 0;
    const v = par ? Number(truncado) : Number(Math.abs(x).toFixed(casas));
    return x < 0 ? -v : v;
  }
  return Number(x.toFixed(casas));
}

/** `int(v)` sobre um valor de JSON; null onde o Python lançaria TypeError/ValueError. */
export function inteiroPy(v: unknown): number | null {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.trunc(v) : null;
  if (typeof v === 'string') {
    const t = v.trim();
    return /^[+-]?\d(?:_?\d)*$/.test(t) ? Number(t.replaceAll('_', '')) : null;
  }
  return null;
}

/** `float(v)` sobre um valor de JSON; null onde o Python lançaria TypeError/ValueError. */
export function realPy(v: unknown): number | null {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const t = v.trim();
    if (/^[+-]?(?:inf|infinity)$/i.test(t))
      return t.startsWith('-') ? -Infinity : Infinity;
    if (/^[+-]?nan$/i.test(t)) return NaN;
    const ok =
      /^[+-]?(?:\d(?:_?\d)*(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d(?:_?\d)*)?$/.test(
        t,
      );
    return ok ? Number(t.replaceAll('_', '')) : null;
  }
  return null;
}

/** Fim da string JSON que começa em `i` (posição depois das aspas de fechamento). */
function fimDaString(t: string, i: number): number {
  for (let j = i + 1; j < t.length; j++) {
    if (t[j] === '\\') j++;
    else if (t[j] === '"') return j + 1;
  }
  throw new SyntaxError(`texto sem fim a partir da posição ${i}`);
}

/** `json.JSONDecoder().raw_decode`: lê o primeiro valor JSON do texto e ignora o resto. */
export function primeiroJson(t: string): unknown {
  let fim = -1;
  if (t[0] === '[' || t[0] === '{') {
    let nivel = 0;
    for (let i = 0; i < t.length && fim < 0; i++) {
      const c = t[i];
      if (c === '"') i = fimDaString(t, i) - 1;
      else if (c === '[' || c === '{') nivel++;
      else if ((c === ']' || c === '}') && --nivel === 0) fim = i + 1;
    }
    if (fim < 0) throw new SyntaxError('fim inesperado da lista');
  } else if (t[0] === '"') {
    fim = fimDaString(t, 0);
  } else {
    const m =
      /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?|true|false|null)/.exec(
        t,
      );
    if (!m) throw new SyntaxError('Expecting value: line 1 column 1 (char 0)');
    fim = m[0].length;
  }
  return JSON.parse(t.slice(0, fim));
}

// ------------------------------------------------------------------ endereços

/** Partes de `urllib.parse.urlsplit` (sem normalizar como o `URL` do JS e sem as validações que lançam ValueError). */
export function partirUrl(url: string): {
  esquema: string;
  host: string;
  caminho: string;
} {
  // eslint-disable-next-line no-control-regex
  let u = url.replace(/^[\x00-\x20]+/, '').replace(/[\t\r\n]/g, '');
  let esquema = '';
  const m = /^([A-Za-z][A-Za-z0-9+\-.]*):/.exec(u);
  if (m) {
    esquema = m[1].toLowerCase();
    u = u.slice(m[0].length);
  }
  let host = '';
  if (u.startsWith('//')) {
    const fim = u.slice(2).search(/[/?#]/);
    host = fim < 0 ? u.slice(2) : u.slice(2, 2 + fim);
    u = fim < 0 ? '' : u.slice(2 + fim);
  }
  return { esquema, host, caminho: u.split('#')[0].split('?')[0] };
}

// ------------------------------------------------------------------ datas (hora local)

export function doisDigitos(n: number): string {
  return String(n).padStart(2, '0');
}

/** `strftime("%d/%m/%Y")`. */
export function dataBr(d: Date): string {
  return `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** `datetime.now().strftime("%d/%m/%Y")`. */
export function hojeBr(): string {
  return dataBr(new Date());
}

/** `datetime.now().strftime("%Y-%m-%dT%H:%M")`. */
export function agoraIso(): string {
  const d = new Date();
  return (
    `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}` +
    `T${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`
  );
}

/** `datetime.strptime(hoje, "%d/%m/%Y").strftime("%Y-%m-%dT00:00")`; data inválida: RangeError. */
export function inicioDoDia(hoje: string): string {
  const m =
    /^(3[01]|[12]\d|0[1-9]|[1-9]| [1-9])\/(1[0-2]|0[1-9]|[1-9])\/(\d{4})$/.exec(
      hoje,
    );
  const dia = m ? Number(m[1]) : 0;
  const mes = m ? Number(m[2]) : 0;
  const ano = m ? Number(m[3]) : 0;
  const bissexto = (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
  const dias = [31, bissexto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][
    mes - 1
  ];
  if (!m || ano < 1 || dia > dias)
    throw new RangeError(`data inválida (esperado DD/MM/AAAA): ${hoje}`);
  return `${String(ano).padStart(4, '0')}-${doisDigitos(mes)}-${doisDigitos(dia)}T00:00`;
}
