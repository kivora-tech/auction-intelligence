/**
 * Riscos citados no texto do anúncio, por regras fixas (não é IA). Cada risco traz a frase da
 * descrição que o prova; o único que não vem de frase é o preço suspeito, que é cálculo do sistema
 * e vai marcado como hipótese. Quem paga cada débito depende do edital: a regra só aponta.
 */
import type { RiskFlag, RiskKind } from '@auction/shared';
import { chave } from '../common/domain/normalize.js';
import { frases, recortar } from './descricao.js';

export interface ImovelParaRiscos {
  descricao: string | null | undefined;
  preco: number | null;
  /** Área principal (privativa; sem ela, total; sem ela, terreno). */
  area: number | null;
  /** `PropertyCategory`, como vem do banco (texto). */
  categoria: string | null;
}

const ROTULO: Record<RiskKind, string> = {
  debito_imovel: 'Débitos do imóvel citados',
  debito_acao: 'Débito da ação citado',
  debitos_vendedor: 'Vendedor quita débitos',
  penhora: 'Penhora citada',
  indisponibilidade: 'Indisponibilidade',
  hipoteca: 'Hipoteca citada',
  falencia: 'Falência',
  valor_alvo: 'Valor alvo do banco',
  fracao_direitos: 'Fração ou direitos',
  preco_suspeito: 'Preço suspeito',
};

/** Ordem na tela: o que pesa no bolso primeiro, o favorável no fim. */
const ORDEM: RiskKind[] = [
  'debito_imovel',
  'debito_acao',
  'valor_alvo',
  'fracao_direitos',
  'penhora',
  'indisponibilidade',
  'hipoteca',
  'falencia',
  'preco_suspeito',
  'debitos_vendedor',
];

/** Texto genérico das fontes (leis, avisos-padrão): não é risco deste imóvel. */
const PADRAO =
  /\bartigo \d|\bart \d|\bcpc\b|\bstj\b|superior tribunal|nao se tem noticia|devera diligenciar|isso inclui eventuais|declara se ciente de que|cancelamento das restricoes/;
const FALA_DE_DEBITO =
  /\bdebit|\bdivida|\bem atraso\b|\bem aberto\b|\bcondominio[s]? atrasad/;
const VENDEDOR_PAGA =
  /(?:quitad|pag|arcad)\w*\b.{0,60}\bpel[oa] (?:vendedor|vendedora|banco|comitente|credor|credora|fiduciario|instituicao)|de responsabilidade d[oa] (?:vendedor|vendedora|banco|comitente)|(?:vendedor|vendedora|banco|comitente)\w* (?:quitara|pagara|arcara|se responsabiliza)/;
/** A fonte diz que o débito fica com quem compra. */
const ARREMATANTE_PAGA =
  /(?:pag|arcad|quitad|apurad)\w*\b.{0,40}\bpel[oa]s? (?:arrematante|comprador|adquirente)|(?:por conta|a cargo|de responsabilidade|sob responsabilidade) d[oa]s? (?:arrematante|comprador|adquirente)|(?:arrematante|comprador|adquirente)\w* (?:arcara|pagara|devera pagar|se responsabiliza|assume)/;
const SEM_DEBITO =
  /\bnao (?:ha|constam?|existem?|possui|possuem) (?:\w+ ){0,2}debit|\bsem debit|\binexistencia de debit/;
const DEBITO_AFIRMADO =
  /\b(?:ha|constam?|existem?|possui|recaem|incidem) (?:\w+ ){0,3}(?:debit|divida)|informacao pendente|\bpendente\b|em atraso/;
const DA_ACAO =
  /desta acao|da presente acao|\bexequend|credito exequendo|debitos? fiduciari|saldo devedor|debito exequ/;
/** Venda de parte do imóvel ou só de direitos ("parte ideal de 50%", "nua-propriedade", "50% do imóvel"). */
const FRACAO =
  /parte ideal|nua[- ]propriedade|\busufruto\b|direitos (?:aquisitivos|possess[óo]rios|do compromisso|e a[çc][õo]es)|\b\d{1,3}(?:[.,]\d+)?\s?%\s*(?:\([^)]{0,30}\)\s*)?d[oa]s?\s+(?:im[óo]vel|bem|propriedade)\b/i;
const COTA_DO_TERRENO =
  /(?:parte|fra[çc][ãa]o) ideal[^|;]{0,60}?\b(?:no|do|de|ao) terreno/gi;
const VALOR = /R\$\s?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/g;

/** "R$ 69.512,05" → 69512.05 */
function lerValor(t: string): number {
  return Number(t.replace(/\./g, '').replace(',', '.'));
}

/** Valores em reais de uma frase; com "totalizando", só o total. */
function valoresDe(frase: string): number[] {
  const tot = /totaliza\w*/i.exec(frase);
  const alvo = tot ? frase.slice(tot.index) : frase;
  const achados = [...alvo.matchAll(VALOR)].map((m) => lerValor(m[1]));
  const validos = achados.filter((v) => Number.isFinite(v) && v > 0);
  return tot ? validos.slice(0, 1) : [...new Set(validos)];
}

const reais = (v: number) =>
  `R$ ${Math.round(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;

interface Achado {
  trechos: string[];
  valores: number[];
  /** Algum trecho diz que fica com o arrematante. */
  arrematante: boolean;
}

/** Riscos citados na descrição (e o preço suspeito, como hipótese). */
export function lerRiscos(im: ImovelParaRiscos): RiskFlag[] {
  const achados = new Map<RiskKind, Achado>();
  const anotar = (
    tipo: RiskKind,
    frase: string,
    re: RegExp | null,
    valores: number[] = [],
    arrematante = false,
  ) => {
    const a = achados.get(tipo) ?? {
      trechos: [],
      valores: [],
      arrematante: false,
    };
    a.arrematante ||= arrematante;
    const m = re ? re.exec(frase) : null;
    const trecho = recortar(
      frase,
      m?.index ?? 0,
      (m?.index ?? 0) + (m?.[0].length ?? 0),
    );
    if (a.trechos.length < 3 && !a.trechos.includes(trecho))
      a.trechos.push(trecho);
    a.valores.push(...valores);
    achados.set(tipo, a);
  };

  const penhoras: { frase: string; exequenda: boolean }[] = [];
  for (const f of frases(im.descricao ?? '')) {
    const k = chave(f);
    if (PADRAO.test(k)) continue;

    if (FALA_DE_DEBITO.test(k)) {
      const valores = valoresDe(f);
      if (VENDEDOR_PAGA.test(k)) {
        anotar('debitos_vendedor', f, /d[ée]bit|quitad|pag/i);
      } else if (valores.length || DEBITO_AFIRMADO.test(k)) {
        const soNega = SEM_DEBITO.test(k) && !valores.length;
        if (!soNega)
          anotar(
            DA_ACAO.test(k) ? 'debito_acao' : 'debito_imovel',
            f,
            /d[ée]bit|d[íi]vida/i,
            valores,
            ARREMATANTE_PAGA.test(k),
          );
      }
    }
    if (/penhor/.test(k))
      penhoras.push({ frase: f, exequenda: /exequend/.test(k) });
    if (/indisponib/.test(k)) anotar('indisponibilidade', f, /indisponib/i);
    if (/hipotec/.test(k)) anotar('hipoteca', f, /hipotec/i);
    if (/falenci|massa falida|recuperac\w* judicia/.test(k))
      anotar('falencia', f, /fal[êe]nci|massa falida|recupera/i);
    const alvo = /valor alvo/i.exec(f);
    if (alvo) {
      const v = valoresDe(f.slice(alvo.index));
      anotar('valor_alvo', f, /valor alvo/i, v.slice(0, 1));
    }
    // "parte ideal de 2,7% no terreno" é a cota normal de um apartamento: não conta
    if (FRACAO.test(f.replace(COTA_DO_TERRENO, '')))
      anotar('fracao_direitos', f, FRACAO);
  }
  // Penhora "exequenda" é a da própria ação (a arrematação existe por causa dela): só as outras pesam.
  for (const p of penhoras.filter((x) => !x.exequenda))
    anotar('penhora', p.frase, /penhor/i);

  const saida: RiskFlag[] = [];
  for (const [tipo, a] of achados) {
    saida.push(montar(tipo, a, im.preco));
  }

  const suspeito = precoSuspeito(im);
  if (suspeito) saida.push(suspeito);
  return saida.sort((a, b) => ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo));
}

function montar(tipo: RiskKind, a: Achado, preco: number | null): RiskFlag {
  const soma = a.valores.length ? a.valores.reduce((s, v) => s + v, 0) : null;
  let resumo: string;
  let natureza: RiskFlag['natureza'] = 'risco';
  switch (tipo) {
    case 'debito_imovel':
    case 'debito_acao':
      resumo = a.valores.length
        ? `${a.valores.map(reais).join(' + ')} citados. ${
            a.arrematante
              ? 'A fonte diz que ficam com o arrematante: some ao custo.'
              : 'Quem paga depende do edital.'
          }`
        : a.arrematante
          ? 'Citado sem valor; a fonte diz que fica com o arrematante. Peça o valor antes do lance.'
          : 'Citado sem valor (ou "informação pendente"). Confira no edital quem paga.';
      break;
    case 'debitos_vendedor':
      natureza = 'favoravel';
      resumo =
        'A fonte diz que débitos são pagos pelo vendedor. Confira o que entra e até quando.';
      break;
    case 'valor_alvo':
      resumo =
        soma !== null && preco !== null && soma > preco
          ? `O banco quer ${reais(soma)}, ${Math.round(((soma - preco) / preco) * 100)}% acima do lance mínimo. Abaixo disso depende da aprovação do vendedor.`
          : soma !== null
            ? `Valor alvo de ${reais(soma)}. Lance abaixo dele depende da aprovação do vendedor.`
            : 'Há valor alvo do vendedor: lance abaixo dele depende de aprovação.';
      break;
    case 'penhora':
      resumo =
        'Confira na matrícula de qual ação é e se cai com a arrematação.';
      break;
    case 'indisponibilidade':
      resumo =
        'Bloqueio judicial citado. Confira no edital quem cuida do cancelamento.';
      break;
    case 'hipoteca':
      resumo = 'Confira na matrícula se é cancelada com a venda.';
      break;
    case 'falencia':
      resumo =
        'Venda ligada a falência ou recuperação judicial. Leia o edital com atenção.';
      break;
    case 'fracao_direitos':
      resumo =
        'Pode ser venda de parte do imóvel ou só de direitos, não da propriedade inteira.';
      break;
    default:
      resumo = ROTULO[tipo];
  }
  return {
    tipo,
    rotulo: ROTULO[tipo],
    natureza,
    valor: tipo === 'debitos_vendedor' ? null : soma,
    resumo,
    trechos: a.trechos,
    origem: 'anuncio',
    do_arrematante:
      (tipo === 'debito_imovel' || tipo === 'debito_acao') && a.arrematante,
  };
}

/** Preço abaixo de R$ 250/m² para casa, apartamento ou comercial: hipótese, não fato. */
function precoSuspeito(im: ImovelParaRiscos): RiskFlag | null {
  if (!im.preco || im.preco <= 0) return null;
  if (!['apartamento', 'casa', 'comercial'].includes(String(im.categoria)))
    return null;
  const porM2 = im.area && im.area >= 15 ? im.preco / im.area : null;
  const suspeito = porM2 !== null ? porM2 < 250 : im.preco < 15_000;
  if (!suspeito) return null;
  return {
    tipo: 'preco_suspeito',
    rotulo: ROTULO.preco_suspeito,
    natureza: 'hipotese',
    valor: null,
    resumo:
      porM2 !== null
        ? `${reais(porM2)}/m² é muito pouco para ${im.categoria}: pode ser fração, direito ou erro da fonte. Confira no edital.`
        : `${reais(im.preco)} é muito pouco para ${im.categoria}: pode ser fração, direito ou erro da fonte. Confira no edital.`,
    trechos: [],
    origem: 'calculo',
    do_arrematante: false,
  };
}
