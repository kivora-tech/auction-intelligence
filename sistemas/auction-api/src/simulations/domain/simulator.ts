/**
 * Simulador de custos e retorno de um imóvel de leilão. Regra fixa, sem IA.
 *
 * Todas as premissas são visíveis e editáveis. Os valores padrão são EXEMPLOS a
 * confirmar com quem opera (Ruan), não verdade: percentuais comuns de mercado onde
 * existe referência, e zero onde o valor depende do imóvel (débitos, reforma...).
 * O valor de venda não tem padrão: a avaliação da fonte não é valor de mercado.
 *
 * As contas seguem o Python passo a passo, na mesma ordem de operações, com `round2`
 * (o `round(x, 2)` do Python) e `somaPy` (o `sum()` compensado do Python 3.12+), para que
 * os números saiam iguais aos da versão antiga.
 */
import type {
  AssumptionDefinition,
  AssumptionGroup,
  AssumptionOptionDefinition,
  FinancingRow,
  SimulationAssumptions,
  SimulationResult,
  SimulationSale,
  SimulationTimelinePoint,
} from '@auction/shared';
import { DomainError } from '../../common/domain/errors.js';

export type ChaveOpcao = AssumptionOptionDefinition['chave'];
export type ChavePremissa = Exclude<keyof SimulationAssumptions, ChaveOpcao>;
/** Premissas já validadas: todas as chaves presentes (número ou null; opções com valor válido). */
export type Premissas = Required<SimulationAssumptions>;

export interface DefinicaoPremissa {
  rotulo: string;
  unidade: string;
  padrao: number | null;
  explicacao: string;
  grupo: AssumptionGroup;
}

export interface DefinicaoOpcao {
  rotulo: string;
  valores: readonly string[];
  padrao: string;
  explicacao: string;
}

const PREMISSAS: Record<ChavePremissa, DefinicaoPremissa> = {
  lance: {
    rotulo: 'Lance / preço de compra',
    unidade: 'R$',
    padrao: null,
    explicacao:
      'Começa no preço pedido pela fonte; no leilão o lance final pode ser maior.',
    grupo: 'compra',
  },
  comissao_leiloeiro_pct: {
    rotulo: 'Comissão do leiloeiro',
    unidade: '%',
    padrao: 5.0,
    explicacao:
      'Comum em leilão com leiloeiro (5% sobre o lance). Em venda direta costuma não haver.',
    grupo: 'compra',
  },
  itbi_pct: {
    rotulo: 'ITBI',
    unidade: '%',
    padrao: 3.0,
    explicacao:
      '3% na cidade de São Paulo; cada cidade tem alíquota própria. Calculado sobre o lance ' +
      '(a prefeitura pode usar o valor venal, se maior).',
    grupo: 'compra',
  },
  registro_pct: {
    rotulo: 'Escritura e registro',
    unidade: '%',
    padrao: 1.5,
    explicacao:
      'Estimativa genérica; o custo real segue a tabela do cartório do estado.',
    grupo: 'compra',
  },
  debitos: {
    rotulo: 'Débitos que ficam com o comprador',
    unidade: 'R$',
    padrao: 0.0,
    explicacao:
      'IPTU e condomínio atrasados, conforme o edital. Preencher depois da investigação.',
    grupo: 'custos',
  },
  desocupacao: {
    rotulo: 'Desocupação',
    unidade: 'R$',
    padrao: 0.0,
    explicacao: 'Advogado ou acordo, se o imóvel estiver ocupado.',
    grupo: 'custos',
  },
  reforma_total: {
    rotulo: 'Reforma (total)',
    unidade: 'R$',
    padrao: 0.0,
    explicacao:
      'Quanto você acha que vai gastar com a reforma, no total. Quando informado, vale no lugar ' +
      'de reforma por m² × área.',
    grupo: 'custos',
  },
  reforma_m2: {
    rotulo: 'Reforma por m²',
    unidade: 'R$/m²',
    padrao: 0.0,
    explicacao: 'Preencher conforme o estado do imóvel.',
    grupo: 'custos',
  },
  area_reforma: {
    rotulo: 'Área a reformar',
    unidade: 'm²',
    padrao: null,
    explicacao: 'Começa na área privativa (ou total) informada pela fonte.',
    grupo: 'custos',
  },
  custo_mensal: {
    rotulo: 'Custo mensal até vender',
    unidade: 'R$/mês',
    padrao: 0.0,
    explicacao: 'IPTU, condomínio e contas enquanto o imóvel não é vendido.',
    grupo: 'custos',
  },
  prazo_meses: {
    rotulo: 'Prazo até a venda',
    unidade: 'meses',
    padrao: 12.0,
    explicacao: 'Da arrematação até receber o valor da venda.',
    grupo: 'venda',
  },
  valor_venda: {
    rotulo: 'Valor de venda estimado',
    unidade: 'R$',
    padrao: null,
    explicacao:
      'Sem padrão: a avaliação da fonte não é valor de mercado. Use pesquisa de mercado.',
    grupo: 'venda',
  },
  corretagem_pct: {
    rotulo: 'Corretagem na venda',
    unidade: '%',
    padrao: 6.0,
    explicacao: 'Referência comum de comissão de corretor; negociável.',
    grupo: 'venda',
  },
  ir_pct: {
    rotulo: 'Imposto sobre o ganho',
    unidade: '%',
    padrao: 15.0,
    explicacao:
      'Ganho de capital de pessoa física, simplificado (sem isenções nem deduções). ' +
      'Confirmar com contador.',
    grupo: 'venda',
  },
  meta_roi_pct: {
    rotulo: 'Retorno mínimo desejado',
    unidade: '%',
    padrao: null,
    explicacao:
      'Opcional. Com ele o simulador calcula o lance máximo que ainda atinge esse retorno.',
    grupo: 'venda',
  },
  entrada_pct: {
    rotulo: 'Entrada',
    unidade: '%',
    padrao: 20.0,
    explicacao:
      'Percentual do lance pago na arrematação; o restante é parcelado/financiado. ' +
      'Sem efeito na modalidade à vista (sempre 100%).',
    grupo: 'financiamento',
  },
  parcelas: {
    rotulo: 'Número de parcelas',
    unidade: 'meses',
    padrao: 12.0,
    explicacao:
      'Quantidade de parcelas mensais do parcelamento judicial ou financiamento. ' +
      'Sem efeito na modalidade à vista.',
    grupo: 'financiamento',
  },
  juros_mes_pct: {
    rotulo: 'Juros ao mês',
    unidade: '%',
    padrao: 0.0,
    explicacao:
      'Taxa de juros mensal do parcelamento/financiamento. Sem efeito na modalidade à vista.',
    grupo: 'financiamento',
  },
  correcao_pct: {
    rotulo: 'Correção monetária',
    unidade: '%',
    padrao: 0.0,
    explicacao:
      'Percentual de correção do saldo devedor por período (ver período da correção), além dos ' +
      'juros. Sem efeito na modalidade à vista.',
    grupo: 'financiamento',
  },
};

/** Escolha entre opções, não número. */
const OPCOES: Record<ChaveOpcao, DefinicaoOpcao> = {
  modalidade_compra: {
    rotulo: 'Modalidade de compra',
    valores: ['vista', 'parcelado', 'financiado'],
    padrao: 'vista',
    explicacao:
      'À vista: paga o lance todo na arrematação. Parcelado: parcelamento judicial do próprio ' +
      'processo (condições no edital). Financiado: financiamento bancário após a arrematação. ' +
      'Parcelado e financiado usam a mesma conta (entrada, parcelas, juros, sistema).',
  },
  sistema_amortizacao: {
    rotulo: 'Sistema de amortização',
    valores: ['SAC', 'PRICE'],
    padrao: 'SAC',
    explicacao:
      'SAC: amortização fixa, parcela cai com o tempo. PRICE: parcela fixa do início ao fim.',
  },
  periodo_correcao: {
    rotulo: 'Período da correção monetária',
    valores: ['mensal', 'anual'],
    padrao: 'mensal',
    explicacao:
      'Com que frequência a correção monetária é aplicada ao saldo devedor.',
  },
};

const CHAVES_PREMISSAS = Object.keys(PREMISSAS) as ChavePremissa[];
const CHAVES_OPCOES = Object.keys(OPCOES) as ChaveOpcao[];

const PERCENTUAIS: ReadonlySet<ChavePremissa> = new Set(
  CHAVES_PREMISSAS.filter(
    (k) => PREMISSAS[k].unidade === '%' && k !== 'meta_roi_pct',
  ),
);
const LIMITE = 1e10;

export class PremissaInvalida extends DomainError {
  readonly tipo = 'entrada_invalida' as const;

  constructor(message: string) {
    super(message);
    this.name = 'PremissaInvalida';
  }
}

// ---------------------------------------------------------------------------
// Aritmética igual à do Python

/**
 * `round(x, 2)` do Python: arredonda o valor binário exato (2.675 -> 2.67, porque o double é
 * 2.67499…) e, no empate exato, vai para o par (0.125 -> 0.12; -0.125 -> -0.12).
 * `toFixed` já arredonda o valor exato, mas no empate vai para longe do zero; empate exato só
 * existe quando 8·|x| é inteiro ímpar (frações .125, .375, .625, .875).
 */
export function round2(x: number): number {
  if (!Number.isFinite(x) || x === 0) return x;
  let s = x.toFixed(2);
  const oitavos = Math.abs(x) * 8;
  if (Number.isInteger(oitavos) && oitavos % 2 === 1) {
    const ultimo = Number(s.at(-1));
    if (ultimo % 2 === 1) s = s.slice(0, -1) + String(ultimo - 1);
  }
  return Number(s);
}

/** `sum()` do Python 3.12+ para floats: soma compensada de Neumaier (soma vazia = 0). */
export function somaPy(valores: readonly number[]): number {
  if (!valores.length) return 0;
  let total = 0 + valores[0];
  let comp = 0;
  for (let i = 1; i < valores.length; i++) {
    const x = valores[i];
    const t = total + x;
    if (Math.abs(total) >= Math.abs(x)) comp += total - t + x;
    else comp += x - t + total;
    total = t;
  }
  if (comp && Number.isFinite(comp)) total += comp;
  return total;
}

// ---------------------------------------------------------------------------

export interface ImovelParaPadrao {
  preco: number | null;
  area_privativa: number | null;
  area_total: number | null;
  leilao?: { comissao_pct: number | null } | null;
}

/** Premissas padrão preenchidas com o que a fonte informa sobre o imóvel. */
export function padraoPara(imovel: ImovelParaPadrao): Premissas {
  const p: Record<string, unknown> = {};
  for (const k of CHAVES_PREMISSAS) p[k] = PREMISSAS[k].padrao;
  for (const k of CHAVES_OPCOES) p[k] = OPCOES[k].padrao;
  p.lance = imovel.preco ?? null;
  p.area_reforma = (imovel.area_privativa || imovel.area_total) ?? null;
  const comissao = imovel.leilao?.comissao_pct;
  // comissão informada pela fonte vale mais que o exemplo
  if (comissao !== null && comissao !== undefined)
    p.comissao_leiloeiro_pct = comissao;
  return p as Premissas;
}

export function validar(premissas: unknown): Premissas {
  if (
    typeof premissas !== 'object' ||
    premissas === null ||
    Array.isArray(premissas)
  ) {
    throw new PremissaInvalida('premissas devem ser um objeto');
  }
  const entrada = premissas as Record<string, unknown>;
  const extras = Object.keys(entrada).filter(
    (k) => !Object.hasOwn(PREMISSAS, k) && !Object.hasOwn(OPCOES, k),
  );
  if (extras.length)
    throw new PremissaInvalida(
      'premissa desconhecida: ' + extras.sort().join(', '),
    );
  // chave ausente (ou undefined) usa o padrão, como `dict.get(k, padrao)`
  const obter = (k: string, padrao: unknown): unknown =>
    Object.hasOwn(entrada, k) && entrada[k] !== undefined ? entrada[k] : padrao;
  const p: Record<string, unknown> = {};
  for (const k of CHAVES_OPCOES) {
    const { rotulo, valores, padrao } = OPCOES[k];
    const v = obter(k, padrao);
    if (typeof v !== 'string' || !valores.includes(v)) {
      throw new PremissaInvalida(`${rotulo}: use um de: ` + valores.join(', '));
    }
    p[k] = v;
  }
  for (const k of CHAVES_PREMISSAS) {
    const { rotulo, padrao } = PREMISSAS[k];
    const v = obter(k, padrao);
    if (v === null || v === undefined || v === '') {
      p[k] = null;
      continue;
    }
    if (typeof v !== 'number')
      throw new PremissaInvalida(`${rotulo}: deve ser um número`);
    if (!Number.isFinite(v) || v < 0 || v > LIMITE) {
      throw new PremissaInvalida(`${rotulo}: fora do intervalo aceito`);
    }
    if (PERCENTUAIS.has(k) && v > 100)
      throw new PremissaInvalida(`${rotulo}: percentual acima de 100`);
    if (k === 'meta_roi_pct' && v > 1000)
      throw new PremissaInvalida(`${rotulo}: acima de 1000%`);
    p[k] = v;
  }
  const prazo = p.prazo_meses as number | null;
  if (prazo === null || !(1 <= prazo && prazo <= 120)) {
    throw new PremissaInvalida('Prazo até a venda: entre 1 e 120 meses');
  }
  const parcelas = p.parcelas as number | null;
  if (
    p.modalidade_compra !== 'vista' &&
    (parcelas === null || !(1 <= parcelas && parcelas <= 600))
  ) {
    throw new PremissaInvalida(
      'Número de parcelas: entre 1 e 600 para parcelado ou financiado',
    );
  }
  for (const k of CHAVES_PREMISSAS) {
    if (PREMISSAS[k].padrao !== null && p[k] === null) {
      throw new PremissaInvalida(`${PREMISSAS[k].rotulo}: informe um valor`);
    }
  }
  return p as Premissas;
}

function parcelaPrice(principal: number, n: number, juros: number): number {
  if (n <= 0) return 0.0;
  if (juros === 0) return principal / n;
  const fator = (1 + juros) ** n;
  return (principal * juros * fator) / (fator - 1);
}

/**
 * Uma linha por mês (1..n): parcela, juros, amortização, correção aplicada e saldo após o mês.
 * SAC: amortização constante, parcela cai. PRICE: parcela constante. A correção monetária incide
 * sobre o saldo devedor no início do período (mensal: todo mês; anual: só nos múltiplos de 12),
 * antes do cálculo dos juros do mês — a mesma ordem usada no SFH/SFI.
 */
export function tabelaAmortizacao(
  principal: number,
  n: number,
  juros: number,
  sistema: string,
  correcao: number,
  periodoCorrecao: string,
): FinancingRow[] {
  const linhas: FinancingRow[] = [];
  let saldo = principal;
  const amortFixa = n > 0 ? principal / n : 0.0;
  const parcelaFixa =
    sistema === 'PRICE' ? parcelaPrice(principal, n, juros) : 0;
  for (let mes = 1; mes <= n; mes++) {
    let correcaoMes = 0.0;
    if (correcao > 0 && (periodoCorrecao === 'mensal' || mes % 12 === 0)) {
      correcaoMes = saldo * correcao;
      saldo += correcaoMes;
    }
    const jurosMes = saldo * juros;
    let parcela: number;
    let amort: number;
    if (sistema === 'PRICE') {
      parcela = parcelaFixa;
      amort = parcelaFixa - jurosMes;
    } else {
      amort = amortFixa;
      parcela = amortFixa + jurosMes;
    }
    saldo = Math.max(0.0, saldo - amort);
    linhas.push({
      mes,
      parcela: round2(parcela),
      juros: round2(jurosMes),
      amortizacao: round2(amort),
      correcao: round2(correcaoMes),
      saldo: round2(saldo),
    });
  }
  return linhas;
}

/**
 * Taxa mensal que zera o valor presente do fluxo (fluxos[0] é o mês da compra, geralmente
 * negativo). null quando não há troca de sinal no intervalo testado (ex.: nunca há retorno).
 */
function tirMensal(fluxos: readonly number[]): number | null {
  const vpl = (r: number): number =>
    somaPy(fluxos.map((cf, t) => cf / (1 + r) ** t));
  let lo = -0.99;
  let hi = 10.0;
  let vLo = vpl(lo);
  const vHi = vpl(hi);
  if (vLo > 0 === vHi > 0) return null;
  for (let i = 0; i < 100; i++) {
    const meio = (lo + hi) / 2;
    const vMeio = vpl(meio);
    if (vMeio > 0 === vLo > 0) {
      lo = meio;
      vLo = vMeio;
    } else {
      hi = meio;
    }
  }
  return (lo + hi) / 2;
}

interface ContaVenda {
  corretagem: number;
  lucro_antes_ir: number;
  ir: number;
  lucro: number;
  recebe: number;
  roi: number | null;
  tir_mes: number | null;
  tir_aa: number | null;
  fluxo_caixa: number[];
}

interface Conta {
  leiloeiro: number;
  itbi: number;
  registro: number;
  reforma: number;
  manutencao: number;
  valor_entrada: number;
  valor_financiado: number;
  desembolso_inicial: number;
  soma_parcelas: number;
  saldo_devedor_na_venda: number;
  tabela_financiamento: FinancingRow[];
  investimento: number;
  /** Só com valor de venda informado. */
  venda: ContaVenda | null;
}

function conta(p: Premissas, lance: number): Conta {
  const pct = (k: ChavePremissa): number => (p[k] || 0) / 100;
  const leiloeiro = lance * pct('comissao_leiloeiro_pct');
  const itbi = lance * pct('itbi_pct');
  const registro = lance * pct('registro_pct');
  // o total informado vale mais que a conta por m² (achado 04/12: R$/m² × área confundia quem simula)
  const reforma = p.reforma_total
    ? p.reforma_total
    : (p.reforma_m2 || 0) * (p.area_reforma || 0);
  const custoMensal = p.custo_mensal || 0.0;
  const prazo = Math.trunc(p.prazo_meses as number);

  const financiado = p.modalidade_compra !== 'vista';
  let valorEntrada: number;
  let valorFinanciado: number;
  let nParcelas: number;
  let tabela: FinancingRow[];
  if (financiado) {
    valorEntrada = lance * pct('entrada_pct');
    valorFinanciado = lance - valorEntrada;
    nParcelas = Math.trunc(p.parcelas as number);
    tabela = tabelaAmortizacao(
      valorFinanciado,
      nParcelas,
      pct('juros_mes_pct'),
      p.sistema_amortizacao,
      pct('correcao_pct'),
      p.periodo_correcao,
    );
  } else {
    [valorEntrada, valorFinanciado, nParcelas, tabela] = [lance, 0.0, 0, []];
  }

  const desembolsoInicial =
    valorEntrada +
    leiloeiro +
    itbi +
    registro +
    (p.debitos as number) +
    (p.desocupacao as number) +
    reforma;
  const mesesFinanc = Math.min(nParcelas, prazo);
  const somaParcelas = somaPy(
    tabela.slice(0, mesesFinanc).map((t) => t.parcela),
  );
  const manutencao = custoMensal * prazo;
  const investimento = desembolsoInicial + somaParcelas + manutencao;
  const saldoDevedorNaVenda = nParcelas > prazo ? tabela[prazo - 1].saldo : 0.0;

  const r: Conta = {
    leiloeiro,
    itbi,
    registro,
    reforma,
    manutencao,
    valor_entrada: valorEntrada,
    valor_financiado: valorFinanciado,
    desembolso_inicial: desembolsoInicial,
    soma_parcelas: somaParcelas,
    saldo_devedor_na_venda: saldoDevedorNaVenda,
    tabela_financiamento: tabela,
    investimento,
    venda: null,
  };
  if (p.valor_venda !== null) {
    const corretagem = p.valor_venda * pct('corretagem_pct');
    const lucroAntesIr =
      p.valor_venda - corretagem - saldoDevedorNaVenda - investimento;
    const ir = Math.max(0.0, lucroAntesIr) * pct('ir_pct');
    const lucro = lucroAntesIr - ir;
    const recebe = p.valor_venda - corretagem - ir - saldoDevedorNaVenda;
    const roi = investimento > 0 ? lucro / investimento : null;
    const fluxos = [-desembolsoInicial];
    for (let mes = 1; mes <= prazo; mes++) {
      const saida =
        custoMensal + (mes <= nParcelas ? tabela[mes - 1].parcela : 0.0);
      fluxos.push((mes === prazo ? recebe : 0.0) - saida);
    }
    const tirMes = tirMensal(fluxos);
    const tirAa = tirMes !== null ? (1 + tirMes) ** 12 - 1 : null;
    r.venda = {
      corretagem,
      lucro_antes_ir: lucroAntesIr,
      ir,
      lucro,
      recebe,
      roi,
      tir_mes: tirMes,
      tir_aa: tirAa,
      fluxo_caixa: fluxos,
    };
  }
  return r;
}

/** Maior lance cujo retorno ainda atinge a meta (o retorno cai quando o lance sobe). */
function lanceMaximo(p: Premissas): number | null {
  const meta = (p.meta_roi_pct as number) / 100;
  const atinge = (lance: number): boolean => {
    const roi = conta(p, lance).venda?.roi;
    return roi !== null && roi !== undefined && roi >= meta;
  };
  // parte de R$ 1, não de zero: com lance zero e sem outros custos o investimento
  // seria zero e o retorno ficaria indefinido
  if (!atinge(1.0)) return null;
  let lo = 1.0;
  let hi = p.valor_venda as number;
  for (let i = 0; i < 80; i++) {
    const meio = (lo + hi) / 2;
    if (atinge(meio)) lo = meio;
    else hi = meio;
  }
  return Math.floor(lo);
}

/**
 * Lucro e retorno conforme o mês da venda (1..max(ate, prazo)), com as mesmas premissas:
 * mostra até quando a venda ainda dá lucro. Só com lance e valor de venda informados.
 */
function curvaPrazo(p: Premissas, ate = 24): SimulationTimelinePoint[] {
  if (p.lance === null || p.valor_venda === null) {
    throw new Error('curvaPrazo: precisa de lance e valor de venda');
  }
  const fim = Math.max(ate, Math.trunc(p.prazo_meses as number));
  const saida: SimulationTimelinePoint[] = [];
  for (let mes = 1; mes <= fim; mes++) {
    const c = conta({ ...p, prazo_meses: mes }, p.lance);
    const v = c.venda as ContaVenda;
    saida.push({
      mes,
      lucro: round2(v.lucro),
      recebe: round2(v.recebe),
      investimento: round2(c.investimento),
      roi_pct: v.roi === null ? null : round2(v.roi * 100),
      tir_aa_pct: v.tir_aa === null ? null : round2(v.tir_aa * 100),
    });
  }
  return saida;
}

export function simular(premissas: unknown): SimulationResult {
  const p = validar(premissas);
  const avisos: string[] = [];
  if (p.lance === null)
    throw new PremissaInvalida('Lance / preço de compra: informe um valor');
  const c = conta(p, p.lance);
  const debitos = p.debitos as number;
  const desocupacao = p.desocupacao as number;
  const linhas: [string, number][] = [
    ['Lance / preço de compra', p.lance],
    ['Comissão do leiloeiro', c.leiloeiro],
    ['ITBI', c.itbi],
    ['Escritura e registro', c.registro],
    ['Débitos que ficam com o comprador', debitos],
    ['Desocupação', desocupacao],
    ['Reforma', c.reforma],
    ['Custo mensal × prazo', c.manutencao],
  ];
  const financiado = p.modalidade_compra !== 'vista';
  if (financiado) {
    linhas.push(['Parcelas pagas até a venda', c.soma_parcelas]);
    if (c.saldo_devedor_na_venda)
      linhas.push(['Saldo devedor pago na venda', c.saldo_devedor_na_venda]);
  }
  const tabela = c.tabela_financiamento;
  // a ordem das chaves é a do Python (a resposta JSON sai igual); `avisos` entra por último
  const r: Omit<SimulationResult, 'avisos'> & { avisos?: string[] } = {
    premissas: p,
    custos: linhas.map(([rotulo, valor]) => ({ rotulo, valor: round2(valor) })),
    investimento: round2(c.investimento),
    venda: null,
    lance_maximo: null,
    financiamento: !financiado
      ? null
      : {
          valor_entrada: round2(c.valor_entrada),
          valor_financiado: round2(c.valor_financiado),
          parcela_1: tabela.length ? tabela[0].parcela : null,
          parcela_ultima: tabela.length
            ? tabela[tabela.length - 1].parcela
            : null,
          tabela,
        },
    etapas: {
      // subtotais na ordem em que a tela mostra a conta
      compra: round2(c.valor_entrada + c.leiloeiro + c.itbi + c.registro),
      taxas_compra: round2(c.leiloeiro + c.itbi + c.registro),
      ate_vender: round2(
        debitos + desocupacao + c.reforma + c.manutencao + c.soma_parcelas,
      ),
    },
  };
  if (p.valor_venda === null || c.venda === null) {
    avisos.push(
      'Informe o valor de venda estimado para calcular lucro e retorno.',
    );
  } else {
    const v = c.venda;
    const venda: SimulationSale = {
      valor_venda: p.valor_venda,
      corretagem: round2(v.corretagem),
      lucro_antes_ir: round2(v.lucro_antes_ir),
      ir: round2(v.ir),
      saldo_devedor_na_venda: round2(c.saldo_devedor_na_venda),
      recebe: round2(v.recebe),
      lucro: round2(v.lucro),
      roi_pct: v.roi === null ? null : round2(v.roi * 100),
      tir_mes_pct: v.tir_mes === null ? null : round2(v.tir_mes * 100),
      tir_aa_pct: v.tir_aa === null ? null : round2(v.tir_aa * 100),
      fluxo_caixa: v.fluxo_caixa.map(round2),
    };
    r.venda = venda;
    r.curva_prazo = curvaPrazo(p);
    if (p.meta_roi_pct !== null) {
      r.lance_maximo = lanceMaximo(p);
      if (r.lance_maximo !== null) {
        // quanto sai do bolso, no total, dando o lance máximo
        r.investimento_no_lance_maximo = round2(
          conta(p, r.lance_maximo).investimento,
        );
      }
      if (r.lance_maximo === null) {
        avisos.push(
          'Nem com lance zero a meta de retorno é atingida com essas premissas.',
        );
      }
    }
  }
  if ((p.reforma_m2 || 0) > 0 && !p.area_reforma) {
    avisos.push('Reforma por m² informada, mas a área a reformar está vazia.');
  }
  if (
    financiado &&
    p.parcelas &&
    p.parcelas > (p.prazo_meses as number) &&
    r.venda !== null
  ) {
    avisos.push(
      'As parcelas não acabam até o prazo de venda: o saldo devedor restante é ' +
        'pago com o dinheiro da venda.',
    );
  }
  r.avisos = avisos;
  return r as SimulationResult;
}

export function descricaoPremissas(): AssumptionDefinition[] {
  return CHAVES_PREMISSAS.map((k) => {
    const v = PREMISSAS[k];
    return {
      chave: k,
      rotulo: v.rotulo,
      unidade: v.unidade,
      padrao: v.padrao,
      explicacao: v.explicacao,
      grupo: v.grupo,
    };
  });
}

export function descricaoOpcoes(): AssumptionOptionDefinition[] {
  return CHAVES_OPCOES.map((k) => {
    const v = OPCOES[k];
    return {
      chave: k,
      rotulo: v.rotulo,
      valores: [...v.valores],
      padrao: v.padrao,
      explicacao: v.explicacao,
    };
  });
}
