/**
 * Fonte: lista pública de imóveis da Caixa, um CSV por estado.
 *
 * O formato do arquivo pode mudar. Por isso o cabeçalho é localizado pelo nome das
 * colunas, e uma coluna obrigatória ausente gera erro claro em vez de dado errado.
 */
import type {
  CollectOptions,
  PropertySource,
} from '../../application/ports/property-source.port.js';
import type { WebFetcher } from '../../application/ports/web-fetcher.port.js';
import {
  capturedProperty,
  type CapturedProperty,
  type Collection,
  type SourceDocumentData,
} from '../../domain/captured-property.js';
import { SourceError, UnexpectedFormatError } from '../../domain/errors.js';
import {
  areaBr,
  chave,
  ehUf,
  numeroBr,
  UFS,
} from '../../../common/domain/normalize.js';
import { conferirParada, unescapeHtml } from './html-text.js';
import { utf8 } from './equivalentes-python.js';

const FONTE = 'caixa';
/** Identificação usada pelo sistema em Python no download da lista (sem robots, sem cópia local). */
const AGENTE = 'Mozilla/5.0 (captacao-imoveis)';

function urlLista(uf: string): string {
  return `https://venda-imoveis.caixa.gov.br/listaweb/Lista_imoveis_${uf}.csv`;
}

// nome interno -> trechos que identificam a coluna no cabeçalho (já normalizado)
const COLUNAS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['id_fonte', ['n do imovel', 'numero do imovel']],
  ['uf', ['uf']],
  ['cidade', ['cidade']],
  ['bairro', ['bairro']],
  ['endereco', ['endereco']],
  ['preco', ['preco']],
  ['valor_avaliacao', ['valor de avaliacao']],
  ['desconto_pct', ['desconto']],
  ['descricao', ['descricao']],
  ['modalidade', ['modalidade de venda', 'modalidade']],
  ['link', ['link de acesso', 'link']],
];
const OBRIGATORIAS = ['id_fonte', 'uf', 'cidade', 'endereco', 'preco'] as const;

/** Bytes indefinidos no cp1252 do Python: com algum deles o Python cai para latin-1. */
const FORA_DO_CP1252 = new Set([0x81, 0x8d, 0x8f, 0x90, 0x9d]);

/** Texto da lista: tenta utf-8-sig, cp1252 e latin-1, nesta ordem (como o Python). */
export function decodificarCsv(dados: Uint8Array): string {
  try {
    const texto = new TextDecoder('utf-8', {
      fatal: true,
      ignoreBOM: true,
    }).decode(dados);
    return texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
  } catch {
    // segue para cp1252
  }
  if (!dados.some((b) => FORA_DO_CP1252.has(b)))
    return new TextDecoder('windows-1252').decode(dados);
  return Buffer.from(dados).toString('latin1');
}

class ErroCsv extends Error {}

const LIMITE_CAMPO = 131072; // csv.field_size_limit() padrão do Python

/**
 * csv.reader do Python (dialeto excel, delimitador ";") sobre io.StringIO(texto, newline=""):
 * linhas terminam em \r, \n ou \r\n; linha vazia vira registro vazio; aspas abertas seguem até o fim.
 */
function linhasCsv(texto: string, delimitador = ';'): string[][] {
  const INICIO_REGISTRO = 0,
    INICIO_CAMPO = 1,
    NO_CAMPO = 2,
    ENTRE_ASPAS = 3,
    ASPAS_DENTRO = 4,
    FIM_DE_LINHA = 5;
  const registros: string[][] = [];
  let campos: string[] = [];
  let campo = '';
  let tamanho = 0;
  let estado = INICIO_REGISTRO;

  const salvar = () => {
    campos.push(campo);
    campo = '';
    tamanho = 0;
  };
  const juntar = (c: string) => {
    if (tamanho >= LIMITE_CAMPO)
      throw new ErroCsv(`field larger than field limit (${LIMITE_CAMPO})`);
    campo += c;
    tamanho++;
  };
  /** c = null marca o fim de uma linha lida. */
  const processar = (c: string | null) => {
    const quebra = c === '\n' || c === '\r' || c === null;
    switch (estado) {
      case INICIO_REGISTRO:
        if (c === null) return; // linha vazia: registro []
        if (c === '\n' || c === '\r') {
          estado = FIM_DE_LINHA;
          return;
        }
        estado = INICIO_CAMPO;
      // fallthrough: caractere comum começa o primeiro campo
      case INICIO_CAMPO:
        if (quebra) {
          salvar();
          estado = c === null ? INICIO_REGISTRO : FIM_DE_LINHA;
        } else if (c === '"') estado = ENTRE_ASPAS;
        else if (c === delimitador) salvar();
        else {
          juntar(c);
          estado = NO_CAMPO;
        }
        return;
      case NO_CAMPO:
        if (quebra) {
          salvar();
          estado = c === null ? INICIO_REGISTRO : FIM_DE_LINHA;
        } else if (c === delimitador) {
          salvar();
          estado = INICIO_CAMPO;
        } else juntar(c);
        return;
      case ENTRE_ASPAS:
        if (c === null) return;
        if (c === '"') estado = ASPAS_DENTRO;
        else juntar(c);
        return;
      case ASPAS_DENTRO:
        if (c === '"') {
          juntar(c);
          estado = ENTRE_ASPAS;
        } else if (c === delimitador) {
          salvar();
          estado = INICIO_CAMPO;
        } else if (quebra) {
          salvar();
          estado = c === null ? INICIO_REGISTRO : FIM_DE_LINHA;
        } else {
          juntar(c);
          estado = NO_CAMPO;
        }
        return;
      case FIM_DE_LINHA:
        if (c === '\n' || c === '\r') return;
        if (c === null) {
          estado = INICIO_REGISTRO;
          return;
        }
        throw new ErroCsv(
          "new-line character seen in unquoted field - do you need to open the file with newline=''?",
        );
    }
  };

  for (const [linha] of texto.matchAll(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g)) {
    for (const c of linha) processar(c);
    processar(null);
    if (estado === INICIO_REGISTRO) {
      registros.push(campos);
      campos = [];
    }
  }
  if (tamanho !== 0 || estado === ENTRE_ASPAS) {
    // fim do arquivo com aspas abertas: o Python devolve o registro como está
    salvar();
    registros.push(campos);
  }
  return registros;
}

function mapearCabecalho(celulas: string[]): Map<string, number> {
  const norm = celulas.map((c) => chave(c));
  const mapa = new Map<string, number>();
  for (const [campo, trechos] of COLUNAS) {
    for (const [i, c] of norm.entries()) {
      if (
        trechos.some((t) => c === t || c.startsWith(t)) &&
        ![...mapa.values()].includes(i)
      ) {
        mapa.set(campo, i);
        break;
      }
    }
  }
  return mapa;
}

export interface TipoEAreas {
  tipo: string;
  areaPrivativa: number | null;
  areaTerreno: number | null;
  areaTotal: number | null;
}

/** Tipo, área privativa, área do terreno e área total a partir da descrição. */
export function tipoEAreas(descricao: string): TipoEAreas {
  const tipo = descricao ? chave(descricao.split(',')[0]) : '';
  const area = (rotulo: string): number | null => {
    const m = new RegExp(`([\\d.,]+)\\s*de\\s*[áa]rea\\s*${rotulo}`, 'iu').exec(
      descricao || '',
    );
    const v = m ? areaBr(m[1]) : null;
    return v ? v : null; // 0.00 na fonte significa "não informado"
  };
  return {
    tipo,
    areaPrivativa: area('privativa'),
    areaTerreno: area('do terreno'),
    areaTotal: area('total'),
  };
}

/** Imóveis e avisos da lista. Linhas com problema viram aviso, não imóvel. */
export function lerCsv(texto: string): {
  imoveis: CapturedProperty[];
  avisos: string[];
} {
  let linhas: string[][];
  try {
    linhas = linhasCsv(texto);
  } catch (e) {
    // arquivo corrompido ou que não é CSV
    if (e instanceof ErroCsv)
      throw new UnexpectedFormatError(
        `O arquivo não pôde ser lido como CSV (${e.message}).`,
      );
    throw e;
  }
  let dataFonte = '';
  let mapa: Map<string, number> | null = null;
  let inicio = 0;
  for (const [i, linha] of linhas.slice(0, 15).entries()) {
    const m = /(\d{2}\/\d{2}\/\d{4})/.exec(linha.join(' '));
    if (m && !dataFonte) dataFonte = m[1];
    const candidato = mapearCabecalho(linha);
    if (OBRIGATORIAS.every((c) => candidato.has(c))) {
      mapa = candidato;
      inicio = i + 1;
      break;
    }
  }
  if (mapa === null) {
    throw new UnexpectedFormatError(
      'Cabeçalho não encontrado. Colunas obrigatórias: ' +
        OBRIGATORIAS.join(', '),
    );
  }
  const cabecalho = mapa;

  const imoveis: CapturedProperty[] = [];
  const avisos: string[] = [];
  for (let k = inicio; k < linhas.length; k++) {
    const linha = linhas[k];
    const n = k + 1;
    if (!linha.some((c) => c.trim())) continue;
    const col = (campo: string): string => {
      const i = cabecalho.get(campo);
      return i !== undefined && i < linha.length ? linha[i].trim() : '';
    };
    const idFonte = col('id_fonte').replace(/\D/g, '');
    if (!idFonte) {
      avisos.push(`linha ${n}: sem número do imóvel, ignorada`);
      continue;
    }
    const preco = numeroBr(col('preco'));
    if (preco === null)
      avisos.push(`linha ${n}: imóvel ${idFonte} sem preço legível`);
    const t = tipoEAreas(col('descricao'));
    imoveis.push(
      capturedProperty({
        fonte: FONTE,
        id_fonte: idFonte,
        uf: col('uf').toUpperCase(),
        cidade: col('cidade'),
        bairro: col('bairro'),
        endereco: col('endereco'),
        preco,
        valor_avaliacao: numeroBr(col('valor_avaliacao')),
        desconto_pct: numeroBr(col('desconto_pct')),
        modalidade: col('modalidade'),
        tipo: t.tipo,
        area_privativa: t.areaPrivativa,
        area_terreno: t.areaTerreno,
        area_total: t.areaTotal,
        descricao: col('descricao'),
        link: col('link'),
        data_fonte: dataFonte,
      }),
    );
  }
  return { imoveis, avisos };
}

// ---- Página do imóvel (detalhe-imovel.asp) ----
// Lida um imóvel por vez, só para imóveis que a pessoa escolheu ("Para analisar"); liberado pelo
// Mateus em 30/11/2026. É a única fonte das formas de pagamento (financiamento, FGTS) e da situação
// atual: a lista CSV não traz financiamento e tira da lista o imóvel que está "em disputa".

/** O que interessa de um imóvel (linha da base) para achar a página e os documentos. */
export interface ImovelDaCaixa {
  id_fonte?: string | null;
  uf?: string | null;
}

export interface PaginaDoImovel {
  situacao_site: string;
  formas: string[];
  despesas: string[];
}

export function urlDetalhe(imovel: ImovelDaCaixa): string | null {
  const numero = (imovel.id_fonte || '').replace(/\D/g, '');
  return numero
    ? `https://venda-imoveis.caixa.gov.br/sistema/detalhe-imovel.asp?hdnimovel=${numero}`
    : null;
}

/** str.splitlines() do Python. */
function linhasDoTexto(texto: string): string[] {
  // eslint-disable-next-line no-control-regex
  return texto.split(/\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/);
}

function textoHtml(trecho: string): string {
  let t = trecho.replace(/<script.*?<\/script>|<style.*?<\/style>/gis, ' ');
  t = t.replace(/<br\s*\/?>|<\/p>|<\/li>|<\/div>|<\/h\d>/gi, '\n');
  t = unescapeHtml(t.replace(/<[^>]+>/g, ' ')).replaceAll('\xa0', ' ');
  return linhasDoTexto(t)
    .filter((l) => l.trim())
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .join('\n');
}

/**
 * Texto das formas de pagamento aceitas, regras de despesas e situação da página do imóvel.
 * A interpretação (financiamento, FGTS...) é do domínio.
 */
export function interpretarDetalhe(pagina: string): PaginaDoImovel {
  let texto = textoHtml(pagina);
  const m = /<p[^>]*>(?:(?!<\/p>).)*FORMAS DE PAGAMENTO.*?<\/p>/is.exec(pagina);
  if (m) {
    texto = textoHtml(m[0]); // só o parágrafo das formas de pagamento e despesas
  } else if (!texto.includes('Valor de avalia')) {
    throw new UnexpectedFormatError(
      'A página do imóvel na Caixa veio sem os dados esperados (imóvel retirado do site ou página mudou).',
    );
  }
  const linhas = linhasDoTexto(texto);
  const bloco = (titulo: string, fim: readonly string[]): string[] => {
    let dentro = false;
    const saida: string[] = [];
    for (const l of linhas) {
      const alta = l.toUpperCase();
      if (alta.includes(titulo)) {
        dentro = true;
        continue;
      }
      if (dentro && fim.some((f) => alta.includes(f))) break;
      if (dentro) saida.push(l);
    }
    return saida;
  };
  const formas = bloco('FORMAS DE PAGAMENTO', [
    'REGRAS PARA PAGAMENTO',
    'CORRETORES',
  ]);
  const despesas = bloco('REGRAS PARA PAGAMENTO DAS DESPESAS', [
    'CORRETORES',
    'REGRAS DA VENDA',
    'FAZER UMA PROPOSTA',
    'BAIXAR EDITAL',
    'LANCE',
    'GALERIA',
  ]);

  const disputa = /<span[^>]*id=['"]disputa['"][^>]*>(.*?)<\/span>/is.exec(
    pagina,
  );
  return {
    situacao_site: disputa ? textoHtml(disputa[1]) : '',
    formas,
    despesas,
  };
}

/** Adaptador da porta PropertySource para a lista pública da Caixa. */
export class CaixaSource implements PropertySource {
  readonly nome = FONTE;
  readonly rotulo = 'Caixa';
  readonly descricao =
    'Lista pública de imóveis da Caixa, um arquivo CSV por estado';
  readonly aceitaArquivo = true;

  constructor(private readonly web: WebFetcher) {}

  recortes(): string[] {
    return [...UFS];
  }

  async coletar(
    recorte: string,
    opcoes: CollectOptions = {},
  ): Promise<Collection> {
    const uf = recorte.toUpperCase();
    let dados: Uint8Array;
    let origem: string;
    if (opcoes.arquivo === undefined) {
      dados = await this.baixarLista(uf, opcoes.sinal);
      origem = urlLista(uf);
    } else {
      dados = opcoes.arquivo;
      origem = opcoes.nomeArquivo || 'arquivo enviado';
    }
    const { imoveis, avisos } = lerCsv(decodificarCsv(dados));
    const limite = opcoes.limite;
    return {
      imoveis: limite ? imoveis.slice(0, limite) : imoveis,
      recorte: uf,
      origem,
      avisos,
      completa: true,
    };
  }

  /** Download direto, como o Python fazia: sem robots.txt e sem cópia local. */
  private async baixarLista(uf: string, sinal?: AbortSignal): Promise<Buffer> {
    conferirParada(sinal);
    let dados: Buffer;
    try {
      dados = await this.web.baixar(urlLista(uf), {
        usarCache: false,
        respeitarRobots: false,
        agente: AGENTE,
        sinal,
      });
    } catch (e) {
      if (e instanceof SourceError) {
        throw new SourceError(
          `não foi possível baixar a lista da Caixa (${e.message}). Envie o arquivo baixado pelo navegador.`,
        );
      }
      throw e;
    }
    // bytes.lstrip() do Python: só espaços ASCII
    const primeiro = dados.find(
      (b) => ![0x20, 0x09, 0x0a, 0x0d, 0x0b, 0x0c].includes(b),
    );
    if (primeiro === 0x3c) {
      throw new UnexpectedFormatError(
        'A Caixa devolveu uma página em vez do CSV (provável bloqueio de acesso automático). ' +
          'Envie o arquivo baixado pelo navegador.',
      );
    }
    return dados;
  }

  /**
   * Documentos que a Caixa publica em endereço previsível pelo número do imóvel.
   * A matrícula fica em /editais/matricula/<UF>/<número>.pdf (conferido em 15/11/2026: o
   * arquivo é entregue a um pedido simples; o site não tem robots.txt). Costuma ser escaneada.
   */
  documentosConhecidos(imovel: ImovelDaCaixa): SourceDocumentData[] {
    const numero = (imovel.id_fonte || '').replace(/\D/g, '');
    const uf = (imovel.uf || '').toUpperCase();
    if (!numero || !ehUf(uf)) return [];
    return [
      {
        tipo: 'matricula',
        rotulo: 'Matrícula (Caixa)',
        url: `https://venda-imoveis.caixa.gov.br/editais/matricula/${uf}/${numero}.pdf`,
      },
    ];
  }

  urlPagina(imovel: ImovelDaCaixa): string | null {
    return urlDetalhe(imovel);
  }

  interpretarPagina(dados: Uint8Array): PaginaDoImovel {
    return interpretarDetalhe(utf8(dados));
  }

  /** Hipótese a partir da modalidade da lista. Precisa ser confirmada no edital. */
  descreverModalidade(modalidade: string): string | null {
    const m = (modalidade || '').toLowerCase();
    if (m.includes('sfi')) {
      return (
        'Leilão SFI: em geral é o leilão extrajudicial da Lei 9.514 (alienação fiduciária). ' +
        'Hipótese; confirme no edital.'
      );
    }
    if (m.includes('licita')) {
      return 'Licitação aberta da Caixa: venda por propostas, não é leilão judicial. Confirme no edital.';
    }
    if (m.includes('venda direta') || m.includes('venda online')) {
      return 'Venda direta da Caixa: compra sem disputa de leilão. Confirme as condições na página do imóvel.';
    }
    return null;
  }
}

// ---- Página do imóvel lida sob demanda pela tela (botão "Ler página da Caixa") ----
// Além das formas de pagamento (interpretarDetalhe), a ocupação escrita na descrição, as datas
// dos leilões, os valores e a modalidade. Um imóvel por clique; nunca em massa.

export interface DataDaPagina {
  /** "1º Leilão", "2º Leilão", "Licitação Aberta". */
  rotulo: string;
  /** AAAA-MM-DDTHH:MM (hora 00:00 quando a página não diz). */
  data: string;
}

export interface PaginaCaixaLida extends PaginaDoImovel {
  ocupacao: 'ocupado' | 'desocupado' | 'nao_informado';
  /** Frase da página que diz a ocupação. */
  ocupacao_trecho: string | null;
  datas: DataDaPagina[];
  valor_avaliacao: number | null;
  /** "Valor mínimo de venda 1º Leilão" → valor. */
  valores: { rotulo: string; valor: number }[];
  modalidade: string | null;
  edital: string | null;
}

const reaisDaPagina = (t: string) =>
  Number(t.replace(/\./g, '').replace(',', '.'));

export function interpretarDetalheCompleto(pagina: string): PaginaCaixaLida {
  const base = interpretarDetalhe(pagina);
  const linhas = linhasDoTexto(textoHtml(pagina));
  const texto = linhas.join('\n');

  const datas: DataDaPagina[] = [];
  for (const m of texto.matchAll(
    /Data d[aeo]s?\s+([^\n]{2,40}?)\s*[-–:]\s*(\d{2})\/(\d{2})\/(\d{4})(?:\s*[-–]?\s*(\d{1,2})h(\d{2})?)?/gi,
  )) {
    const hora = m[5] ? `${m[5].padStart(2, '0')}:${m[6] ?? '00'}` : '00:00';
    datas.push({
      rotulo: m[1].trim(),
      data: `${m[4]}-${m[3]}-${m[2]}T${hora}`,
    });
  }

  const avaliacao = /Valor de avalia[çc][ãa]o:\s*R\$\s*([\d.,]+)/i.exec(texto);
  const valores = [
    ...texto.matchAll(/(Valor m[íi]nimo de venda[^:\n]*):\s*R\$\s*([\d.,]+)/gi),
  ].map((m) => ({ rotulo: m[1].trim(), valor: reaisDaPagina(m[2]) }));

  const modalidade =
    linhas.find((l) =>
      /^(?:Leil[ãa]o SFI|Licita[çc][ãa]o Aberta|Venda Online|Venda Direta Online|Venda Direta|Leil[ãa]o)(?:\s*[-–].*)?$/i.test(
        l,
      ),
    ) ?? null;
  const edital = /Edital:\s*([^\n]+)/i.exec(texto)?.[1].trim() ?? null;

  // a ocupação vem escrita na descrição ("Imóvel ocupado.")
  const descricao =
    /Descri[çc][ãa]o:\s*([\s\S]*?)(?:FORMAS DE PAGAMENTO|$)/i.exec(texto)?.[1];
  const frase = (descricao ?? '')
    .split(/(?<=[.;])\s+|\n/)
    .find((f) => /\b(?:des)?ocupad[oa]\b/i.test(f));
  const ocupacao = !frase
    ? 'nao_informado'
    : /\bdesocupad/i.test(frase)
      ? 'desocupado'
      : 'ocupado';

  return {
    ...base,
    ocupacao,
    ocupacao_trecho: frase?.trim() ?? null,
    datas,
    valor_avaliacao: avaliacao ? reaisDaPagina(avaliacao[1]) : null,
    valores,
    modalidade,
    edital,
  };
}
