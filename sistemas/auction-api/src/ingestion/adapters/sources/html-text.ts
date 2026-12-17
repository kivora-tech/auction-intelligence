/**
 * Ferramentas de texto para as fontes que leem HTML (equivalentes ao `html.unescape` do Python
 * e à decodificação de bytes). Sem dependências: as fontes interpretam as páginas por expressões
 * regulares, como no sistema em Python.
 */

/** Entidades nomeadas usadas nas páginas (HTML 4 / Latin-1 + as tipográficas comuns). */
const NOMEADAS: Record<string, string> = {
  quot: '"',
  amp: '&',
  apos: "'",
  lt: '<',
  gt: '>',
  nbsp: ' ',
  iexcl: '¡',
  cent: '¢',
  pound: '£',
  curren: '¤',
  yen: '¥',
  brvbar: '¦',
  sect: '§',
  uml: '¨',
  copy: '©',
  ordf: 'ª',
  laquo: '«',
  not: '¬',
  shy: '­',
  reg: '®',
  macr: '¯',
  deg: '°',
  plusmn: '±',
  sup2: '²',
  sup3: '³',
  acute: '´',
  micro: 'µ',
  para: '¶',
  middot: '·',
  cedil: '¸',
  sup1: '¹',
  ordm: 'º',
  raquo: '»',
  frac14: '¼',
  frac12: '½',
  frac34: '¾',
  iquest: '¿',
  Agrave: 'À',
  Aacute: 'Á',
  Acirc: 'Â',
  Atilde: 'Ã',
  Auml: 'Ä',
  Aring: 'Å',
  AElig: 'Æ',
  Ccedil: 'Ç',
  Egrave: 'È',
  Eacute: 'É',
  Ecirc: 'Ê',
  Euml: 'Ë',
  Igrave: 'Ì',
  Iacute: 'Í',
  Icirc: 'Î',
  Iuml: 'Ï',
  ETH: 'Ð',
  Ntilde: 'Ñ',
  Ograve: 'Ò',
  Oacute: 'Ó',
  Ocirc: 'Ô',
  Otilde: 'Õ',
  Ouml: 'Ö',
  times: '×',
  Oslash: 'Ø',
  Ugrave: 'Ù',
  Uacute: 'Ú',
  Ucirc: 'Û',
  Uuml: 'Ü',
  Yacute: 'Ý',
  THORN: 'Þ',
  szlig: 'ß',
  agrave: 'à',
  aacute: 'á',
  acirc: 'â',
  atilde: 'ã',
  auml: 'ä',
  aring: 'å',
  aelig: 'æ',
  ccedil: 'ç',
  egrave: 'è',
  eacute: 'é',
  ecirc: 'ê',
  euml: 'ë',
  igrave: 'ì',
  iacute: 'í',
  icirc: 'î',
  iuml: 'ï',
  eth: 'ð',
  ntilde: 'ñ',
  ograve: 'ò',
  oacute: 'ó',
  ocirc: 'ô',
  otilde: 'õ',
  ouml: 'ö',
  divide: '÷',
  oslash: 'ø',
  ugrave: 'ù',
  uacute: 'ú',
  ucirc: 'û',
  uuml: 'ü',
  yacute: 'ý',
  thorn: 'þ',
  yuml: 'ÿ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  bull: '•',
  hellip: '…',
  euro: '€',
  trade: '™',
  prime: '′',
  Prime: '″',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  zwnj: '‌',
  zwj: '‍',
  lrm: '‎',
  rlm: '‏',
  dagger: '†',
  Dagger: '‡',
  permil: '‰',
  lsaquo: '‹',
  rsaquo: '›',
  OElig: 'Œ',
  oelig: 'œ',
  Scaron: 'Š',
  scaron: 'š',
  Yuml: 'Ÿ',
  fnof: 'ƒ',
  circ: 'ˆ',
  tilde: '˜',
  minus: '−',
  larr: '←',
  rarr: '→',
  uarr: '↑',
  darr: '↓',
  check: '✓',
  commat: '@',
  num: '#',
  dollar: '$',
  percnt: '%',
  lpar: '(',
  rpar: ')',
  ast: '*',
  plus: '+',
  comma: ',',
  period: '.',
  sol: '/',
  colon: ':',
  semi: ';',
  equals: '=',
  quest: '?',
  lsqb: '[',
  rsqb: ']',
  lowbar: '_',
  lcub: '{',
  rcub: '}',
  verbar: '|',
  excl: '!',
  NewLine: '\n',
  Tab: '\t',
};

/** Nomes que o HTML aceita sem ";" (como o Python). */
const SEM_PONTO_E_VIRGULA = new Set([
  'quot',
  'amp',
  'lt',
  'gt',
  'nbsp',
  'copy',
  'reg',
  'deg',
  'ordf',
  'ordm',
  'sect',
  'para',
  'middot',
  'Agrave',
  'Aacute',
  'Acirc',
  'Atilde',
  'Auml',
  'Ccedil',
  'Eacute',
  'Ecirc',
  'Iacute',
  'Oacute',
  'Ocirc',
  'Otilde',
  'Uacute',
  'Uuml',
  'agrave',
  'aacute',
  'acirc',
  'atilde',
  'auml',
  'ccedil',
  'eacute',
  'ecirc',
  'iacute',
  'oacute',
  'ocirc',
  'otilde',
  'uacute',
  'uuml',
  'frac12',
  'frac14',
  'frac34',
  'sup2',
  'sup3',
]);

/** Referências numéricas fora do Unicode válido que os navegadores leem como cp1252. */
const CP1252: Record<number, string> = {
  0x80: '€',
  0x82: '‚',
  0x83: 'ƒ',
  0x84: '„',
  0x85: '…',
  0x86: '†',
  0x87: '‡',
  0x88: 'ˆ',
  0x89: '‰',
  0x8a: 'Š',
  0x8b: '‹',
  0x8c: 'Œ',
  0x8e: 'Ž',
  0x91: '‘',
  0x92: '’',
  0x93: '“',
  0x94: '”',
  0x95: '•',
  0x96: '–',
  0x97: '—',
  0x98: '˜',
  0x99: '™',
  0x9a: 'š',
  0x9b: '›',
  0x9c: 'œ',
  0x9e: 'ž',
  0x9f: 'Ÿ',
};

/** Igual ao `html.unescape` do Python para o que as fontes usam: nomeadas e numéricas. */
export function unescapeHtml(texto: string): string {
  if (!texto.includes('&')) return texto;
  return texto.replace(
    /&(#[0-9]+;?|#[xX][0-9a-fA-F]+;?|[A-Za-z][A-Za-z0-9]*;?)/g,
    (todo, ref: string) => {
      if (ref.startsWith('#')) {
        const hex = ref[1] === 'x' || ref[1] === 'X';
        const n = parseInt(
          ref.slice(hex ? 2 : 1).replace(';', ''),
          hex ? 16 : 10,
        );
        if (CP1252[n]) return CP1252[n];
        if (
          !Number.isFinite(n) ||
          n === 0 ||
          n > 0x10ffff ||
          (n >= 0xd800 && n <= 0xdfff)
        )
          return '�';
        return String.fromCodePoint(n);
      }
      const temPv = ref.endsWith(';');
      const nome = temPv ? ref.slice(0, -1) : ref;
      if (
        Object.hasOwn(NOMEADAS, nome) &&
        (temPv || SEM_PONTO_E_VIRGULA.has(nome))
      )
        return NOMEADAS[nome];
      if (!temPv) {
        // "&eacutex": o Python aceita o maior prefixo conhecido sem ";"
        for (let i = nome.length - 1; i > 1; i--) {
          const prefixo = nome.slice(0, i);
          if (SEM_PONTO_E_VIRGULA.has(prefixo))
            return NOMEADAS[prefixo] + nome.slice(i);
        }
      }
      return todo;
    },
  );
}

/** Confere o pedido de parada entre uma página e outra. */
export function conferirParada(sinal?: AbortSignal): void {
  if (sinal?.aborted) {
    const motivo: unknown = sinal.reason;
    throw motivo instanceof Error
      ? motivo
      : new Error('execução interrompida a pedido');
  }
}
