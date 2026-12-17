/**
 * Dados pessoais no texto das fontes (PRODUCT.md: CPF e RG ficam mascarados).
 *
 * - `mascararDadosPessoais`: CPF e RG viram "[CPF]" e "[RG]" em todo texto que a API devolve. Nomes ficam: o consultor precisa deles para
 *   entender partes e penhoras.
 * - `ocultarNomes`: para o que vai ao cliente do consultor (ficha e texto do WhatsApp), o nome de
 *   pessoa vira "[nome omitido]". Cada trecho com palavras em maiúscula é julgado assim:
 *   - é pessoa se vem depois de uma palavra-gatilho ("contra", "bens de", "hipotecado a",
 *     "em nome de", "executado", "proprietário", "ex-mutuário"…), de um título ("Sr.", "Dra."),
 *     antes de uma qualificação (", brasileiro", ", casada", ", CPF") ou se começa por um prenome
 *     comum ("MARIA", "José"…);
 *   - não é pessoa se tem palavra de empresa, banco, órgão ou tribunal (BANCO, LTDA, S/A,
 *     CONDOMÍNIO, VARA, COMARCA, PREFEITURA…) ou se é lugar ("Rua José Bonifácio",
 *     "Jardim Maria Helena", "Francisco Morato/SP").
 *   Na dúvida entre ocultar um nome de rua e mostrar o nome de uma pessoa, oculta.
 */

const CPF = /(?<!\d)\d{3}\.?\d{3}\.?\d{3}\s?-?\s?\d{2}(?!\d)/g;
const RG =
  /(\b(?:RG|R\.G\.|C[ée]dula de Identidade)\s*(?:n[º°o.]*\s*)?:?\s*)([\dXx][\d.\-Xx/ ]{4,16}[\dXx])/gi;

/** Troca CPF e número de RG por marcadores. */
export function mascararDadosPessoais(texto: string): string;
export function mascararDadosPessoais(
  texto: string | null | undefined,
): string | null;
export function mascararDadosPessoais(
  texto: string | null | undefined,
): string | null {
  if (texto === null || texto === undefined) return null;
  return texto
    .replace(RG, (_m, rotulo: string) => `${rotulo}[RG]`)
    .replace(CPF, '[CPF]');
}

/** Sem acento e em maiúscula, para comparar palavras. */
const chave = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}]/gu, '')
    .toUpperCase();

const conjunto = (t: string) => new Set(t.split(/\s+/).filter(Boolean));

/** Prenomes comuns no Brasil (sem acento). Os que também são lugar ou santo ficam de fora. */
const PRENOMES = conjunto(`
ABEL ABILIO ACACIO ADAO ADELAIDE ADELIA ADELINO ADEMAR ADEMIR ADILSON ADRIANA ADRIANO AFONSO AGNALDO AGOSTINHO AILTON ALAN ALBERTINA
ALBERTO ALCIDES ALDO ALESSANDRA ALESSANDRO ALEX ALEXANDRA ALEXANDRE ALFREDO ALICE ALINE ALISSON ALVARO AMANDA AMELIA AMILTON ANA ANDERSON
ANDRE ANDREA ANDREIA ANDRESSA ANGELA ANGELICA ANGELO ANISIO ANITA ANTONIA ANTONIO APARECIDO ARIANE ARIEL ARLINDO ARMANDO ARNALDO ARTHUR ARTUR
AUGUSTO AURELIO BARBARA BEATRIZ BENEDITA BENEDITO BENJAMIN BERNARDO BETINA BIANCA BRENDA BRUNA BRUNO CAETANO CAIO CAMILA CAMILO CARLA CARLOS
CARMEM CARMEN CAROLINA CAROLINE CASSIA CASSIO CATARINA CECILIA CELIA CELIO CELSO CESAR CICERO CINTIA CLARA CLARICE CLAUDIA CLAUDIO CLEBER
CLEIDE CLEITON CLEONICE CLOVIS CONCEICAO CRISTIANE CRISTIANO CRISTINA DAIANE DALVA DAMIAO DANIEL DANIELA DANIELE DANIELLE DANILO DARCI DAVI
DAVID DAYANE DEBORA DECIO DENISE DENIS DIANA DIEGO DILMA DIOGO DIONISIO DIRCE DIRCEU DOMINGOS DORA DORIVAL DOUGLAS DULCE EDER EDGAR EDILSON
EDIMAR EDINALDO EDITE EDIVALDO EDMILSON EDNA EDSON EDUARDA EDUARDO ELAINE ELIANA ELIANE ELIAS ELIENE ELIETE ELISA ELISABETE ELISANGELA ELIZABETH
ELIZETE ELOISA ELZA EMERSON EMILIA EMILIO ENEIDA ENZO ERICA ERICK ERIKA ERNESTO ESTELA ESTER ESTHER EUCLIDES EUGENIO EUNICE EURIDES EUSTAQUIO
EVA EVANDRO EVERALDO EVERTON EZEQUIEL FABIANA FABIANO FABIO FABRICIO FATIMA FELIPE FELIX FERNANDA FERNANDO FILIPE FLAVIA FLAVIO FLORISVALDO
FRANCIELE FRANCINE FRANCISCA FRANCISCO FREDERICO GABRIEL GABRIELA GABRIELE GENI GERALDA GERALDO GERSON GILBERTO GILMAR GILSON GIOVANA GIOVANNA
GISELE GIUSEPPE GLAUCIA GRACIELA GRAZIELA GUILHERME GUSTAVO HEITOR HELENA HELIO HELOISA HENRIQUE HERMES HILDA HUGO HUMBERTO IARA IGOR IOLANDA
IRACEMA IRENE IRINEU ISABEL ISABELA ISABELLA ISAC ISAQUE ISMAEL IVAN IVANI IVETE IVO IVONE JACIRA JACKSON JAIME JAIR JAIRO JANAINA JANETE
JAQUELINE JEAN JEFERSON JEFFERSON JESSICA JOANA JOAO JOAQUIM JOEL JONAS JONATAS JORGE JOSE JOSEFA JOSEFINA JOSIANE JOSUE JOVELINA JUAN JULIA
JULIANA JULIANO JULIO JUNIOR JURANDIR JUSSARA KARINA KARLA KATIA KELLY KLEBER LARA LARISSA LAURA LAURO LEANDRO LEDA LEILA LENITA LEO LEONARDO
LEONEL LEONICE LETICIA LIANE LIDIA LIGIA LILIAN LILIANE LINDALVA LIVIA LORENA LOURDES LUANA LUCAS LUCI LUCIA LUCIANA LUCIANO LUCILENE LUCIO
LUIS LUISA LUIZ LUIZA LUZIA MAGALI MANOEL MANUEL MARA MARCELA MARCELO MARCIA MARCIO MARCO MARCOS MARCOS MARGARETE MARGARIDA MARIA MARIANA
MARIANO MARILDA MARILENE MARILIA MARINA MARINALVA MARINEIDE MARINES MARIO MARISA MARISTELA MARLENE MARLI MARLON MARTA MATEUS MATHEUS MAURICIO
MAURO MAX MAYARA MELISSA MICHEL MICHELE MIGUEL MILENA MILTON MIRIAM MOACIR MOISES MONICA MURILO NADIA NAIR NATALIA NATHALIA NAZARE NEIDE NELSON
NEUSA NEUZA NICOLAS NILSON NILTON NILZA NOEMI NORBERTO ODAIR ODETE OLGA OLIVIA OSMAR OSVALDO OSWALDO OTAVIO PALOMA PAMELA PATRICIA PAULA PAULINA
PAULINO PAULO PEDRO PRISCILA PRISCILLA RAFAEL RAFAELA RAIMUNDA RAIMUNDO RAQUEL REGINA REGINALDO REINALDO RENAN RENATA RENATO REYNALDO RICARDO
RITA ROBERTA ROBERTO ROBSON RODOLFO RODRIGO ROGERIO ROMEU RONALDO ROSA ROSANA ROSANE ROSANGELA ROSELI ROSELY ROSEMARY ROSIMEIRE RUBENS RUI RUTE
RUTH SABRINA SALVADOR SAMANTA SAMANTHA SAMUEL SANDRA SANDRO SARA SARAH SEBASTIANA SEBASTIAO SERGIO SEVERINO SHEILA SIDNEI SILAS SILVANA SILVANO
SILVIA SILVIO SIMONE SOLANGE SONIA SUELI SUELY SUSANA TAINA TAIS TAMARA TANIA TATIANA TATIANE TEREZA TERESA TERESINHA THAIS THIAGO TIAGO TIAGO
VAGNER VALDECI VALDEMAR VALDIR VALERIA VALMIR VALTER VANDA VANDERLEI VANESSA VERA VERONICA VICENTE VICTOR VILMA VINICIUS VITOR VIVIANE WAGNER
WALDEMAR WALDIR WALTER WANDA WANDERLEY WASHINGTON WELLINGTON WESLEY WILLIAM WILSON YARA YASMIN ZELIA ZILDA ZULMIRA
`);

/** Palavras de empresa, banco, órgão público, tribunal ou cartório: o trecho não é de pessoa. */
const ORGANIZACAO = conjunto(`
ADMINISTRACAO ADMINISTRADORA AGENCIA AGROPECUARIA AGRICOLA AGRICULTURA ASSOCIACAO ASSESSORIA ASSET ATACADO AUTARQUIA BANCO BANK BRADESCO
BRASIL BNDES CAIXA CAPITAL CARTORIO CDHU CELULOSE CENTER CIA CLINICA CLUBE COHAB COLEGIO COMARCA COMERCIAL COMERCIO COMPANHIA CONDOMINIO
CONSORCIO CONSTRUCOES CONSTRUTORA CONSULTORIA COOPERATIVA CORP CREDITO DEFENSORIA DISTRIBUIDORA ECONOMICA EDIFICIO EMGEA EMPREENDIMENTO
EMPREENDIMENTOS EMPRESA EMPRESARIAL ENGENHARIA ESCOLA ESTADO FACULDADE FALIDA FAZENDA FEDERAL FIDC FINANCEIRA FINANCIAMENTO FORO FORUM FUNDACAO
FUNDO GESTAO GOVERNO GROUP GRUPO HOLDING HOSPITAL HOTEL IGREJA IMOBILIARIA IMOVEIS INCORPORADORA INCORPORACAO INCORPORACOES INDUSTRIA INDUSTRIAL
INSS INSTITUTO INVESTIMENTOS ITAU JUIZ JUIZA JUIZO JUNTA JUSTICA LEASING LEILOES LOTEAMENTO LTDA MASSA MERCADO METALURGICA MINISTERIO MITRA
MUNICIPAL MUNICIPIO NACIONAL OFICIAL OFICIO PARTICIPACOES PATRIMONIAL PREFEITURA PREVIDENCIA PROCURADORIA PUBLICO RECEITA REFLORESTAMENTO
REGISTRO RESIDENCIAL SABESP SANTANDER SECRETARIA SECURITIZADORA SEGURADORA SEGUROS SERVICOS SINDICATO SHOPPING SOCIEDADE SOLUCOES SUPERMERCADO
TECNOLOGIA TRANSPORTES TRIBUNAL UNIAO UNIVERSIDADE VARA VAREJO VEICULOS
`);

/** Primeira palavra de lugar ou de coisa (rua, bairro, edifício): o resto não é pessoa. */
const LUGAR = conjunto(`
AL ALAMEDA APARTAMENTO APTO AV AVENIDA BAIRRO BLOCO CASA CHACARA CIDADE CONDOMINIO CONJUNTO EDIFICIO ESTRADA GLEBA JARDIM JD LARGO LOJA LOTE
NOSSA PARQUE PQ PRACA QUADRA RESIDENCIAL RODOVIA RUA SALA SANTA SANTO SAO SITIO TORRE TRAVESSA VIA VIELA VILA VL
`);

/** Palavras de coisa ou de direito ("Parte Ideal", "Nua Propriedade"): o trecho não é nome de pessoa. */
const COISA = conjunto(`
ACAO ALVARA AREA AVERBACAO CERTIDAO CONTRATO CREDOR CREDORA DECISAO DIREITO DIREITOS ESCRITURA EXECUCAO FIDUCIARIA FIDUCIARIO FRACAO
IDEAL IMOVEL INDICE INSTRUMENTO LAUDO MANDADO MATRICULA NUA PARTE PENHORA PROPRIEDADE SENTENCA TABELA TERMO TERRENO USUFRUTO
`);

/** Papel na ação ou no registro ("VENDEDOR FULANO"): fica à vista; o nome começa depois dele. */
const PAPEL = conjunto(`
ARREMATANTE AUTOR AUTORA COMPRADOR COMPRADORA CONJUGE COPROPRIETARIA COPROPRIETARIO CREDOR CREDORA DEPOSITARIA DEPOSITARIO DEVEDOR
DEVEDORA ESPOLIO EXECUTADA EXECUTADO EXEQUENTE FIDUCIANTE HERDEIRA HERDEIRO INVENTARIANTE MUTUARIA MUTUARIO OCUPANTE PROPRIETARIA
PROPRIETARIO RE REQUERENTE REQUERIDA REQUERIDO REU VENDEDOR VENDEDORA
`);

const CONECTORES = conjunto('DE DA DO DOS DAS E DEL DI');

/**
 * Em texto todo em maiúsculas, artigo, preposição e palavra de prazo também vêm com
 * maiúscula ("QUITADOS PELO VENDEDOR ATÉ A DATA DO LEILÃO"). Nome de pessoa não passa
 * por elas: o nome candidato termina antes da primeira.
 */
const NAO_NOME = conjunto(`
A O AS OS AO AOS NO NA NOS NAS NUM NUMA EM PARA PRA POR PELO PELA PELOS PELAS COM SEM SOB SOBRE ENTRE ATE APOS ANTES DEPOIS DESDE
CONFORME QUE SE SERA SERAO FOI FORAM ESTA ESTAO DATA PRAZO LEILAO PRACA VALOR VALORES DEBITO DEBITOS IPTU ITR TAXA TAXAS
`);
/** Inicial com ponto ("MARIA A. SILVA") é parte do nome, mesmo sendo "A". */
const naoNome = (p: Palavra) =>
  NAO_NOME.has(p.chave) && !/^\p{L}\.$/u.test(p.bruto);

const GATILHOS = [
  'contra',
  'em face de',
  'em face d[oa]s?',
  'executad[oa]s?',
  'devedor(?:a|es|as)?',
  '(?:nu-|ex-)?propriet[áa]ri[oa]s?',
  'usufrutu[áa]ri[oa]s?',
  'fiduciante',
  '(?:ex-)?mutu[áa]ri[oa]s?',
  'c[ôo]njuge',
  'r[ée]u',
  'r[ée]s',
  'h?erdeir[oa]s?', // "coerdeira" sem o h
  'esp[óo]lio de',
  'ocupantes?',
  'deposit[áa]ri[oa]s?',
  // "requerida por", "requerido por" e erros de digitação das fontes ("requeria por", "requerda por")
  'requer\\p{L}*(?: por)?',
  // particípio + "por"/"pelo": "movida por", "proposta por", "ocupado pela", "representada pelo"
  '\\p{L}{3,}(?:[aiu]d[oa]s?|ia|ost[oa]s?|eit[oa]s?|it[oa]s?) (?:por|pel[oa]s?)',
  'exequentes?',
  'autor(?:a|es|as)?',
  'reclamantes?',
  'reclamad[oa]s?',
  'impetrantes?',
  'embargantes?',
  'embargad[oa]s?',
  'litisconsortes?',
  'intervenientes?',
  'anuentes?',
  'meeir[oa]s?',
  'companheir[oa]s?',
  'conviventes?',
  'cond[ôo]min[oa]s?',
  'genitor(?:a|es)?',
  'curador(?:a)?',
  'procurador(?:a)?',
  'advogad[oa]',
  // fração da propriedade: "cabendo 40% do imóvel a X e 60% a Y", "1/2 para X", "metade a X"
  '(?:\\d+(?:[.,]\\d+)?\\s*%|\\d+\\s*/\\s*\\d+|metade|um ter[çc]o)(?:\\s+(?:d[oa]s?|sobre [oa])\\s+(?:im[óo]vel|bem|terreno|propriedade|nua[- ]propriedade|usufruto))?\\s+(?:a|ao|à|para|pertencentes? (?:a|ao|à)|de propriedade d(?:e|[oa]s?))',
  'em poder d(?:e|[oa]s?)',
  'na posse d(?:e|[oa]s?)',
  'tendo como (?:autor|r[ée]u|executad[oa]|requerente|requerid[oa])a?',
  'sua mulher',
  'seu marido',
  'sua esposa',
  'casad[oa] com',
  'filh[oa] de',
  '(?:em |a )favor d(?:e|[oa]s?)',
  'pertencente (?:à|ao|a)',
  'pertence (?:à|ao|a)',
  'de propriedade d(?:e|[oa]s?)',
  'bens d(?:e|[oa]s?)',
  'bens e direitos d(?:e|[oa]s?)',
  '(?:registrad[oa] |matriculad[oa] )?em nome d(?:e|[oa]s?)',
  '(?:hipotecad[oa]|dad[oa] em hipoteca|hipoteca) (?:a|ao|à|em favor d(?:e|[oa]))',
  'credor(?:a|es)?(?: hipotec[áa]ri[oa]| fiduci[áa]ri[oa])?',
  '(?:doad|vendid|alienad|cedid|transferid|adquirid|arrematad)[oa] (?:a|ao|à|por)',
  'doador(?:a)?',
  'donat[áa]ri[oa]',
  'adquirente',
  'cedente',
  'cession[áa]ri[oa]',
  'outorgad[oa]',
  'outorgante',
  'promitente(?: comprador| vendedor)?a?',
  'compromiss[áa]ri[oa](?: comprador)?a?',
  'comprador(?:a|es)?',
  'vendedor(?:a|es)?',
  'transmitente',
  'inventariante',
  'de cujus',
  'falecid[oa]',
  'vi[úu]v[oa]',
  's[óo]ci[oa]',
  'avalista',
  'fiador(?:a)?',
  'titular',
  'interessad[oa]',
  'terceir[oa]',
  'possuidor(?:a)?',
  'locat[áa]ri[oa]',
  'inquilin[oa]',
  'arrematante',
  'sucessor(?:a)?',
  '(?:representad|assistid)[oa] por',
  'senhor(?:a)?',
  'dona',
];
// "co" na frente vale igual: coproprietária, coerdeiro, corré, coexecutado, cotitular
const GATILHO_ANTES = new RegExp(
  `(?:^|[^\\p{L}])(?:co-?|cor)?(?:${GATILHOS.join('|')})(?:\\((?:s|a|as|es)\\))?\\s*[:,\\-–]?\\s*(?:(?:o|a|os|as)\\s+)?$`,
  'iu',
);
const TITULO_ANTES = /(?:^|[^\p{L}])(?:sr|sra|srª|dr|dra|drª)\.?\s*$/iu;
const TITULO_HONORIFICO =
  '(?:doutor|dr\\.?|professor|prof\\.?|presidente|governador|prefeito|senador|deputado|vereador|marechal|general|coronel|capit[ãa]o|tenente|major|almirante|brigadeiro|padre|dom|frei|irm[ãa]|madre|monsenhor|santo|santa|s[ãa]o|nossa senhora|engenheiro|eng\\.?|comendador|ministro|bar[ãa]o|conde|visconde|princesa|pr[íi]ncipe|rei|rainha|dona|maestro|poeta|jornalista|cardeal|bispo|arcebispo)';
const LUGAR_ANTES = new RegExp(
  `(?:^|[^\\p{L}])(?:rua|r\\.|av\\.?|avenida|alameda|al\\.|travessa|tv\\.|pra[çc]a|estrada|rodovia|largo|viela|jardim|jd\\.?|vila|vl\\.?|parque|bairro|loteamento|conjunto|comarca de|foro(?: regional)? de|cidade de|munic[íi]pio de|distrito de|edif[íi]cio|condom[íi]nio|residencial|denominad[oa]|cart[óo]rio|of[íi]cio|vara|f[óo]rum|escola|col[ée]gio|hospital|igreja|empresa|firma|raz[ãa]o social|loja|shopping|esta[çc][ãa]o|aeroporto)\\s*:?\\s+(?:d[aeo]s?\\s+)?(?:${TITULO_HONORIFICO}\\s+)*$`,
  'iu',
);
/** "S.A." colado no nome ("EXEMPLO S.A."); "Sá" (sobrenome) não conta. */
const EMPRESA_SA = /^S\.\s?A\.?,?$/u;
const SUFIXO_EMPRESA =
  /^\s*[-–,]?\s*(?:LTDA|Ltda|S\/A|S\.\s?A\.?|SA\b|S\/C|EIRELI|Eireli|ME\b|EPP\b)/u;
const QUALIFICACAO =
  /^\s*,\s*(?:brasileir|casad|solteir|divorciad|vi[uú]v|separad|portador|inscrit|empres[aá]ri|aposentad|do lar|nascid|residente|domiciliad|RG|CPF|\[CPF\]|\[RG\])/iu;
const CIDADE_UF = /^\s*[/\-–]\s*[A-Z]{2}\b/u;
/** "Rosa Mendes - Pinhalzinho - SP": bairro seguido de cidade e UF. */
const BAIRRO_CIDADE_UF =
  /^\s*[-–]\s*\p{Lu}[\p{L} ]{1,30}?\s*[-–/]\s*[A-Z]{2}\b/u;

const PALAVRA = "[\\p{Lu}][\\p{L}'’.\\-]*";
const CONECTOR = '(?:de|da|do|dos|das|e|DE|DA|DO|DOS|DAS|E|del|Del|di|Di)';
/** Uma ou mais palavras com maiúscula, com "de/da/dos/e" no meio. */
const SEQUENCIA = new RegExp(
  `${PALAVRA}(?:\\s+(?:${CONECTOR}\\s+)?${PALAVRA})*`,
  'gu',
);

interface Palavra {
  ini: number;
  fim: number;
  chave: string;
  bruto: string;
  conector: boolean;
}

function palavras(seq: string): Palavra[] {
  const out: Palavra[] = [];
  for (const m of seq.matchAll(/\S+/gu)) {
    const k = chave(m[0]);
    out.push({
      ini: m.index,
      fim: m.index + m[0].length,
      chave: k,
      bruto: m[0],
      conector:
        CONECTORES.has(k) && /^\p{Ll}|^(?:E|DE|DA|DO|DOS|DAS)$/u.test(m[0]),
    });
  }
  return out;
}

type Juizo = 'pessoa' | 'empresa' | 'outro';

/** Julga um nome (sem "e" no meio) pelo que vem antes e depois dele. */
function julgar(
  ps: Palavra[],
  antes: string,
  depois: string,
  contexto: { gatilho: boolean; ultimo: boolean },
): Juizo {
  const ws = ps.filter((p) => !p.conector);
  if (!ws.length) return 'outro';
  if (
    ws.some((p) => ORGANIZACAO.has(p.chave) || EMPRESA_SA.test(p.bruto)) ||
    (contexto.ultimo &&
      (SUFIXO_EMPRESA.test(depois) ||
        (ws.at(-1)!.bruto === 'S' && /^\/[AC]\b/u.test(depois))))
  )
    return 'empresa';
  if (LUGAR.has(ws[0].chave) || LUGAR_ANTES.test(antes)) return 'outro';
  if (ws.some((p) => COISA.has(p.chave))) return 'outro';
  if (
    contexto.ultimo &&
    (CIDADE_UF.test(depois) || BAIRRO_CIDADE_UF.test(depois))
  )
    return 'outro';
  if (TITULO_ANTES.test(antes)) return 'pessoa';
  const prenome = PRENOMES.has(ws[0].chave);
  if (
    ws.length >= 2 &&
    (prenome || contexto.gatilho || QUALIFICACAO.test(depois))
  )
    return 'pessoa';
  return 'outro';
}

/**
 * Num trecho com maiúsculas ("Indisponibilidade dos Bens de JOSÉ DA SILVA e BANCO X S/A"),
 * acha onde começa o nome (a primeira palavra que, com o que vem antes, é de pessoa) e
 * oculta cada pessoa da lista "A e B"; empresa e lugar ficam.
 */
function ocultarNaSequencia(
  texto: string,
  seq: string,
  inicio: number,
  generico: boolean,
): string {
  const ps = palavras(seq);
  // "INDISPONIBILIDADE DOS BENS de JOSÉ X e MARIA Y": se o começo não é nome de pessoa,
  // tenta começar mais adiante antes de aceitar (senão só a MARIA sairia oculta)
  let reserva: string | null = null;
  for (let k = 0; k < ps.length; k++) {
    if (ps[k].conector || PAPEL.has(ps[k].chave) || naoNome(ps[k])) continue;
    // "São José do Rio Preto", "Rua José Bonifácio": depois de palavra de lugar não começa nome
    const anterior = ps
      .slice(0, k)
      .filter((p) => !p.conector)
      .at(-1);
    if (anterior && LUGAR.has(anterior.chave)) continue;
    const antesK = texto.slice(
      Math.max(0, inicio + ps[k].ini - 80),
      inicio + ps[k].ini,
    );
    const gatilho = GATILHO_ANTES.test(antesK);
    if (!generico && !gatilho && !TITULO_ANTES.test(antesK)) continue;
    // separa "A e B" a partir de k, até a primeira palavra que não entra em nome
    const corte = ps.findIndex((p, i) => i > k && naoNome(p));
    const partes: Palavra[][] = [[]];
    for (const p of ps.slice(k, corte === -1 ? undefined : corte)) {
      if (p.conector && p.chave === 'E') partes.push([]);
      else partes.at(-1)!.push(p);
    }
    // conector solto no fim ("FULANO DE TAL E" antes de "ATÉ") não é parte do nome
    while (partes.length > 1 && !partes.at(-1)!.length) partes.pop();
    for (const parte of partes)
      while (parte.length && parte.at(-1)!.conector) parte.pop();
    const juizos: Juizo[] = [];
    partes.forEach((parte, i) => {
      if (!parte.length) return juizos.push('outro');
      const a = texto.slice(
        Math.max(0, inicio + parte[0].ini - 80),
        inicio + parte[0].ini,
      );
      const d = texto.slice(
        inicio + parte.at(-1)!.fim,
        inicio + parte.at(-1)!.fim + 40,
      );
      let j = julgar(parte, i === 0 ? a : antesK, d, {
        gatilho,
        ultimo: i === partes.length - 1,
      });
      // "JOSÉ SILVA e MARIA": prenome sozinho depois de uma pessoa também é pessoa;
      // "FULANA SILVA e Natália Exemplo Souza": nome composto na lista de pessoas também,
      // salvo se for empresa, lugar ou coisa
      if (j === 'outro' && i > 0 && juizos[i - 1] === 'pessoa') {
        if (PRENOMES.has(parte.filter((p) => !p.conector)[0]?.chave ?? ''))
          j = 'pessoa';
        else
          j = julgar(parte, antesK, d, {
            gatilho: true,
            ultimo: i === partes.length - 1,
          });
      }
      juizos.push(j);
    });
    if (!juizos.includes('pessoa')) continue;
    const comecoNaoEhNome =
      juizos[0] === 'outro' && partes[0].filter((p) => !p.conector).length > 1;
    // empresa em parte do grupo: só oculta quem começa por prenome ("NOBRECEL CELULOSE E PAPEL S.A." fica)
    const temEmpresa = juizos.includes('empresa');
    let saida = seq.slice(0, ps[k].ini);
    let cursor = ps[k].ini;
    partes.forEach((parte, i) => {
      if (!parte.length) return;
      const ocultar =
        juizos[i] === 'pessoa' &&
        (!temEmpresa ||
          PRENOMES.has(parte.filter((p) => !p.conector)[0].chave));
      saida += seq.slice(cursor, parte[0].ini);
      const original = seq.slice(parte[0].ini, parte.at(-1)!.fim);
      saida += ocultar
        ? `[nome omitido]${original.endsWith('.') ? '.' : ''}`
        : original;
      cursor = parte.at(-1)!.fim;
    });
    if (comecoNaoEhNome) {
      reserva ??= saida + seq.slice(cursor);
      continue;
    }
    return saida + seq.slice(cursor);
  }
  return reserva ?? seq;
}

/**
 * Para o cliente do consultor: CPF, RG e nomes de pessoas ocultos.
 * `generico: false` só oculta nome depois de gatilho ou título (para endereço, em que
 * "Luiz Vieira de Souza" pode ser o nome da rua).
 */
export function ocultarNomes(
  texto: string,
  opcoes: { generico?: boolean } = {},
): string {
  const generico = opcoes.generico ?? true;
  const semNomes = texto.replace(SEQUENCIA, (seq: string, inicio: number) =>
    ocultarNaSequencia(texto, seq, inicio, generico),
  );
  return mascararDadosPessoais(semNomes);
}
