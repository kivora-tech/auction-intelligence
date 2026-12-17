/**
 * Condições de pagamento do imóvel: financiamento, FGTS, parcelamento e à vista
 *
 * Regra fixa, sem IA: só vale o que está escrito. Cada conclusão guarda o trecho original que a prova.
 * O mesmo extrator serve para qualquer fonte (anúncio, página do imóvel, edital do lote); a
 * consolidação escolhe a fonte mais específica e marca conflito quando fontes do mesmo nível se
 * contradizem. Frase condicional ("somente para os lotes que permitirem") não vira "permitido":
 * fica "não informado" e o trecho entra como restrição.
 */
import type {
  PaymentCondition,
  PaymentConditionSummary,
  PaymentEvidence,
  PaymentOrigin,
  PaymentValue,
} from '@auction/shared';
import { semAcento } from './normalize.js';

export const CONDICOES: Record<PaymentCondition, string> = {
  financiamento: 'Financiamento bancário',
  fgts: 'FGTS',
  parcelamento: 'Parcelamento',
  a_vista: 'À vista',
};
const PERMITIDO = 'permitido' satisfies PaymentValue;
const NAO_PERMITIDO = 'nao_permitido' satisfies PaymentValue;
const NAO_INFORMADO = 'nao_informado' satisfies PaymentValue;
const CONFLITO = 'conflito' satisfies PaymentValue;
export const VALORES: readonly PaymentValue[] = [
  PERMITIDO,
  NAO_PERMITIDO,
  NAO_INFORMADO,
  CONFLITO,
];

/** Quanto mais específica a origem, mais vale: a página do próprio imóvel descreve aquele imóvel. */
const ORIGENS: Record<PaymentOrigin, number> = {
  pagina_fonte: 3,
  anuncio: 2,
  edital: 1,
};
export const ROTULO_ORIGEM: Record<PaymentOrigin, string> = {
  pagina_fonte: 'página do imóvel na fonte',
  anuncio: 'anúncio',
  edital: 'edital',
};

export const TRECHO_MAX = 320;

// ---------------------------------------------------------------------------
// Regex com a semântica do `re` do Python para texto (str): `\w`, `\b` e `\d` reconhecem
// qualquer letra/dígito Unicode. Em JS, mesmo com a flag `u`, eles são só ASCII; por isso
// cada padrão é escrito como no Python e traduzido aqui.

const PALAVRA = '\\p{L}\\p{N}_';
const LIMITE_PALAVRA = `(?:(?<=[${PALAVRA}])(?![${PALAVRA}])|(?<![${PALAVRA}])(?=[${PALAVRA}]))`;

function py(fonte: string, flags = ''): RegExp {
  let saida = '';
  let classe = false;
  for (let i = 0; i < fonte.length; i++) {
    const ch = fonte[i];
    if (ch === '\\') {
      const esc = fonte[++i];
      if (esc === 'w') saida += classe ? PALAVRA : `[${PALAVRA}]`;
      else if (esc === 'b' && !classe) saida += LIMITE_PALAVRA;
      else if (esc === 'd') saida += '\\p{Nd}';
      else if (esc === 'D' && !classe) saida += '\\P{Nd}';
      else saida += '\\' + esc;
      continue;
    }
    if (ch === '[' && !classe) classe = true;
    else if (ch === ']' && classe) classe = false;
    saida += ch;
  }
  return new RegExp(saida, 'u' + flags);
}

const PAGAMENTO = py(
  'pagamento|a vista|a prazo|parcela|lance|arremat|sinal|entrada|fgts|recursos proprios' +
    '|financiamento|credito imobiliario|forma|condic',
);
// o texto fala do financiamento antigo do devedor (matrícula, execução), não de como comprar
const HISTORICO = py(
  'garantia|fiduciari|contrato de financiamento|cedula|hipotec|credor|devedor|mutu' +
    '|executad|exequente|cedeu o credito|r\\.\\s?\\d|av\\.\\s?\\d',
);
const CONDICIONAL = py(
  'lotes? que (o )?permit|imove(l|is) que (o )?permit|quando (o imovel )?(permitid|aceit)' +
    '|caso o imovel (aceite|permita)|conforme (as )?condic\\w* (de pagamento )?de cada' +
    '|condicionad|de cada imovel|de cada lote|possibilidade de o imovel' +
    '|quando (essa|esta|tal) modalidade|estiver (expressamente )?previst',
);
// o trecho só menciona a forma de pagamento como exceção ou hipótese: não afirma nada
const MENCAO = py(
  '\\bexceto\\b|\\bsalvo\\b|\\bem caso de\\b|\\bno caso de\\b|\\bse houver\\b|\\bcaso haja\\b|\\bhipotese de\\b' +
    '|\\bquando houver\\b|inadimplemento',
);
// condição geral do leilão ou do vendedor (vale para vários imóveis), não a do lote
const GERAL = py(
  '\\bimoveis\\b|\\blotes\\b|a partir de r\\$|para arrematac|taxa vigente|\\bem ate \\d+ meses\\b' +
    '|condic\\w* (gerais|do leilao)|comitente|vendedor oferec',
);
// hipótese de regra geral ("caso seja admitido", "para os imóveis que podem"): não diz nada deste imóvel
const HIPOTESE = py(
  '\\bcaso\\b|\\bpoder(a|ao|em|iam)?\\b|\\bpodem\\b|desejarem|\\bquando\\b|para os imoveis que|previsao de' +
    '|declaro|lavagem|\\bnas vendas com\\b|\\bos interessados\\b|\\bpara os contratos\\b|ou nao de',
);
const RESTRICAO = py(
  'entrada minima|desde que|sinal de \\d|sujeit[oa] a (analise|aprovacao)|valid[oa] apenas|somente para' +
    '|acima de r\\$|minimo de \\d+ ?%|ate \\d+ (parcelas|meses|prestacoes)|em \\d+ (parcelas|prestacoes)',
);
const NEG =
  '(nao (e |sera )?(permitid[oa]|aceit[oa]|admitid[oa])|nao (permite|aceita|admite)|vedad[oa]|sem possibilidade de|proibid[oa])';

const EXCLUSIVO = py(
  '\\b(somente|exclusivamente|apenas|unicamente)\\b[^|;]{0,20}\\ba vista\\b' +
    '|\\ba vista\\b[^|;]{0,6}\\b(somente|exclusivamente|apenas)\\b' +
    '|\\b(somente|exclusivamente|apenas)\\b[^|;]{0,12}recursos proprios',
);
const A_VISTA = py('\\ba vista\\b|recursos proprios');
const FIN_NEG = py(
  NEG +
    '[^.|;]{0,40}\\b(financiamento|credito imobiliario|financiad)' +
    '|\\b(financiamento|credito imobiliario)\\b[^.|;]{0,25}\\b(nao (e )?(permitid|aceit|admitid)|vedad)',
);
const FIN_POS = py(
  '\\b(permite|aceita|admite|admitem|aceitam|permitem|admite-se|possibilidade de)\\b[^.|;]{0,40}\\bfinanciamento' +
    '|\\b(vista|pagamento|ou|aceita|permite|com)\\b[^.|;]{0,30}\\bcredito imobiliario\\b|\\bsaldo\\b[^.|;]{0,60}\\bfinanciad|\\bsbpe\\b' +
    '|\\bfinanciamento (bancario|imobiliario|habitacional)\\b|\\bcom financiamento\\b|\\bvia financiamento\\b' +
    '|\\b(ou|e) financiamento\\b|\\b(ou|e) financiad[oa]\\b|\\bfinanciamento em ate \\d+|\\baceita financiamento\\b',
);
const FGTS_NEG = py(
  NEG +
    '[^.|;]{0,40}\\bfgts\\b|\\bfgts\\b[^.|;]{0,25}\\b(nao (e )?(permitid|aceit|admitid)|vedad)' +
    '|(?<!ou )\\bsem fgts\\b',
);
const FGTS_POS = py(
  '\\b(permite|aceita|admite|admitem|aceitam|permitem|admite-se|possibilidade de|com|utilizacao de' +
    '|utilizacao dos recursos do|uso de|uso do|recursos do)\\b[^.|;]{0,30}\\bfgts\\b',
);
const PARC_NEG = py(NEG + '[^.|;]{0,30}\\bparcel|\\bsem parcelamento\\b');
const PARC_POS = py(
  '\\bparcelad[oa]s?\\b|\\bparcelamento\\b|\\b(em|ate) \\d+ (parcelas|prestacoes)\\b|\\ba prazo\\b' +
    '|\\bart(igo)?\\.? ?895\\b|\\bsaldo\\b[^.|;]{0,40}\\b\\d+ (parcelas|meses)\\b',
);
// edital: texto contratual cheio de menções processuais; só vale permissão expressa
const PERMISSAO =
  '((sera|e|sao) (tambem )?(permitid[oa]s?|admitid[oa]s?|aceit[oa]s?)|\\baceita\\b|\\badmite-se\\b)';
const FIN_ESTRITO = py(
  PERMISSAO +
    '[^.|;]{0,60}\\b(financiamento|credito imobiliario)' +
    '|condic\\w* de pagamento\\s*:[^|;]{0,60}\\bfinanc',
);
const FGTS_ESTRITO = py(
  PERMISSAO +
    '[^.|;]{0,40}\\bfgts\\b|condic\\w* de pagamento\\s*:[^|;]{0,60}\\bfgts\\b',
);
const PARC_ESTRITO = py(
  PERMISSAO +
    '[^.|;]{0,40}\\bparcel|condic\\w* de pagamento\\s*:[^|;]{0,60}(a prazo|parcelad)',
);
const PARC_FALSO = py(
  'parcelamento (do|de) solo|iptu|debito|tribut|condomin|6\\.?766|incra|fracao minima|modulo',
);

const TITULO_ANTERIOR = py('forma|condic\\w* de pagamento');
const QUEBRA_PARAGRAFO = py('(?<![.:;])[ \\t]*\\n(?!\\s*\\n)[ \\t]*', 'g');
const SEPARADOR = py('\\s*(?:\\||\\n|;|(?<=[\\w\\)])\\.\\s+(?=[A-ZÀ-Ú]))\\s*');
const ESPACOS = py('\\s+', 'g');
const APARAR = new Set([' ', '-', '–', '•', '\t']);

/** Tamanho em caracteres como o Python conta (pontos de código, não unidades UTF-16). */
function tamanho(s: string): number {
  let n = 0;
  for (const _ of s) n++;
  return n;
}

/** `str.strip(chars)` do Python. */
function aparar(s: string, chars: ReadonlySet<string>): string {
  const cps = Array.from(s);
  let ini = 0;
  let fim = cps.length;
  while (ini < fim && chars.has(cps[ini])) ini++;
  while (fim > ini && chars.has(cps[fim - 1])) fim--;
  return cps.slice(ini, fim).join('');
}

function norm(s: string): string {
  return semAcento(s).toLowerCase().replace(ESPACOS, ' ').trim();
}

/** Frases curtas: o anúncio usa '|' como quebra de linha; o resto, ponto final e ';'. */
function segmentos(texto: string): string[] {
  return (texto || '')
    .split(SEPARADOR)
    .filter((p) => p && aparar(p, APARAR))
    .map((p) => aparar(p, APARAR));
}

function evid(
  condicao: PaymentEvidence['condicao'],
  valor: PaymentValue,
  trecho: string,
  origem: PaymentOrigin,
  referencia: string | null,
  geral: boolean,
): PaymentEvidence {
  const cps = Array.from(trecho);
  const t =
    cps.length <= TRECHO_MAX
      ? trecho
      : cps.slice(0, TRECHO_MAX - 1).join('') + '…';
  return { condicao, valor, trecho: t, origem, referencia, geral };
}

export interface OpcoesExtracao {
  /** O texto é a lista das formas ACEITAS (página da Caixa): forma ausente = não permitida. */
  listaFechada?: boolean;
  /** Texto de PDF, em que a quebra de linha corta a frase no meio (edital). */
  paragrafos?: boolean;
  /** Só permissão expressa vira "permitido" (edital: menção a FGTS/financiamento é comum e não afirma nada). */
  estrito?: boolean;
}

/**
 * Evidências encontradas no texto: [{condicao, valor, trecho, origem, referencia, geral}].
 * condicao 'restricao' guarda trechos de exigência (entrada mínima, aprovação de crédito...).
 */
export function extrair(
  texto: string | null | undefined,
  origem: PaymentOrigin,
  referencia: string | null = null,
  opcoes: OpcoesExtracao = {},
): PaymentEvidence[] {
  const { listaFechada = false, paragrafos = false, estrito = false } = opcoes;
  const [finPos, fgtsPos, parcPos] = estrito
    ? [FIN_ESTRITO, FGTS_ESTRITO, PARC_ESTRITO]
    : [FIN_POS, FGTS_POS, PARC_POS];
  let t = texto ?? '';
  if (paragrafos) t = t.replace(QUEBRA_PARAGRAFO, ' ');
  const segs = segmentos(t);
  const saida: PaymentEvidence[] = [];
  const vistos = new Set<string>();
  // como no Python, `add` lê o `geral` do último segmento analisado (inclusive na lista fechada)
  let geral = false;
  const add = (
    c: PaymentEvidence['condicao'],
    v: PaymentValue,
    trecho: string,
  ): void => {
    const k = `${c}\u0000${v}\u0000${trecho}`;
    if (!vistos.has(k)) {
      vistos.add(k);
      saida.push(evid(c, v, trecho, origem, referencia, geral));
    }
  };
  segs.forEach((seg, i) => {
    const n = norm(seg);
    if (n.endsWith(':') && tamanho(n) < 40) return; // só um título ("PARCELAMENTO:"): o conteúdo vem nas linhas seguintes
    const anterior = i ? norm(segs[i - 1]) : '';
    if (!(PAGAMENTO.test(n) || TITULO_ANTERIOR.test(anterior))) return;
    const historico = HISTORICO.test(n);
    const condicional = CONDICIONAL.test(n);
    const mencao = MENCAO.test(n) || HIPOTESE.test(n);
    geral = GERAL.test(n);
    if (condicional) add('restricao', NAO_INFORMADO, seg);
    else if (RESTRICAO.test(n)) add('restricao', NAO_INFORMADO, seg);
    // exclusividade explícita: só à vista / só recursos próprios
    if (EXCLUSIVO.test(n) && !condicional) {
      add('a_vista', PERMITIDO, seg);
      add('financiamento', NAO_PERMITIDO, seg);
      add('parcelamento', NAO_PERMITIDO, seg);
      if (
        n.includes('recursos proprios') &&
        !FGTS_POS.test(n.replaceAll('recursos proprios', ''))
      ) {
        add('fgts', NAO_PERMITIDO, seg);
      }
    } else if (A_VISTA.test(n) && !historico) {
      add('a_vista', PERMITIDO, seg);
    }
    // financiamento
    if (FIN_NEG.test(n)) add('financiamento', NAO_PERMITIDO, seg);
    else if (finPos.test(n) && !(historico || condicional || mencao))
      add('financiamento', PERMITIDO, seg);
    // FGTS
    if (FGTS_NEG.test(n)) add('fgts', NAO_PERMITIDO, seg);
    else if (fgtsPos.test(n) && !(condicional || mencao))
      add('fgts', PERMITIDO, seg);
    // parcelamento
    if (PARC_NEG.test(n)) add('parcelamento', NAO_PERMITIDO, seg);
    else if (
      parcPos.test(n) &&
      !PARC_FALSO.test(n) &&
      !(historico || condicional || mencao)
    ) {
      add('parcelamento', PERMITIDO, seg);
    }
  });
  if (listaFechada && segs.length) {
    const resumo = segs.join(' · ');
    const achadas = new Set(saida.map((e) => e.condicao));
    for (const c of ['financiamento', 'fgts', 'parcelamento'] as const) {
      if (!achadas.has(c)) add(c, NAO_PERMITIDO, `Formas aceitas: ${resumo}`);
    }
  }
  return saida;
}

/** Resultado de `consolidar` para uma condição (o resumo da ficha sem `condicao` e `rotulo`). */
export type CondicaoConsolidada = Omit<
  PaymentConditionSummary,
  'condicao' | 'rotulo'
>;

function peso(origem: string): number {
  return Object.hasOwn(ORIGENS, origem) ? ORIGENS[origem as PaymentOrigin] : 0;
}

/**
 * {condicao: {valor, origem, evidencias, divergencias}} para as 4 condições. Vale a origem mais
 * específica que falou do assunto; dentro dela, permitido e não permitido ao mesmo tempo é conflito.
 */
export function consolidar(
  evidencias: readonly PaymentEvidence[],
): Record<PaymentCondition, CondicaoConsolidada> {
  const saida = {} as Record<PaymentCondition, CondicaoConsolidada>;
  for (const c of Object.keys(CONDICOES) as PaymentCondition[]) {
    const doc = evidencias.filter(
      (e) =>
        e.condicao === c &&
        (e.valor === PERMITIDO || e.valor === NAO_PERMITIDO),
    );
    if (!doc.length) {
      saida[c] = { valor: NAO_INFORMADO, origem: null, evidencias: [] };
      continue;
    }
    const melhor = doc.reduce((m, e) => Math.max(m, peso(e.origem)), -Infinity);
    let topo = doc.filter((e) => peso(e.origem) === melhor);
    // o que é dito do próprio imóvel vale mais que a condição geral
    if (topo.some((e) => !e.geral)) topo = topo.filter((e) => !e.geral);
    const valores = new Set(topo.map((e) => e.valor));
    const valor = (
      valores.size === 1 ? [...valores][0] : CONFLITO
    ) as PaymentValue;
    // inclui a condição geral divergente; fonte menos específica dizendo outra coisa: mostrar, não decidir
    const outras = doc.filter((e) => !topo.includes(e) && e.valor !== valor);
    saida[c] = {
      valor,
      origem: topo[0].origem,
      evidencias: topo,
      divergencias: outras,
    };
  }
  return saida;
}

/**
 * Exige pagamento à vista: à vista permitido e financiamento e parcelamento expressamente não
 * permitidos. Se a fonte aceita FGTS ("Recursos próprios" e "Permite FGTS" na página da Caixa),
 * não é "só à vista": é à vista ou FGTS, sem financiamento (a tela não mostra as duas coisas
 * juntas).
 */
export function somenteAVista(
  consolidado: Record<PaymentCondition, { valor: PaymentValue }>,
): boolean {
  return (
    consolidado.a_vista.valor === PERMITIDO &&
    consolidado.financiamento.valor === NAO_PERMITIDO &&
    consolidado.parcelamento.valor === NAO_PERMITIDO &&
    consolidado.fgts.valor !== PERMITIDO
  );
}

/**
 * O mesmo, em SQL, sobre `pagamento_imovel` (apelido `pg`): a coluna gravada pode vir de antes
 * desta regra (ou do Python), então a leitura confere o FGTS de novo.
 */
export const SOMENTE_A_VISTA_SQL =
  "(pg.somente_a_vista = 1 AND COALESCE(pg.fgts, '') <> 'permitido')";

// ---------------------------------------------------------------------------
// Edital coletivo

const NUMERO_IMOVEL = py('(?<!\\d)\\d{12}-?\\d(?!\\d)', 'g');
const NAO_DIGITO = py('\\D', 'g');

function numeros(p: string): Set<string> {
  return new Set(
    Array.from(p.matchAll(NUMERO_IMOVEL), (m) => m[0].replace(NAO_DIGITO, '')),
  );
}

/**
 * Páginas que listam vários imóveis (2+ números de imóvel): a tabela de um edital coletivo.
 * Índices a partir de 0, na ordem recebida.
 */
export function paginasDeTabela(paginas: readonly string[]): Set<number> {
  const saida = new Set<number>();
  paginas.forEach((p, i) => {
    if (numeros(p).size >= 2) saida.add(i);
  });
  return saida;
}
