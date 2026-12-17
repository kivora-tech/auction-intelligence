// Textos fictícios, no formato das fontes (nomes e números inventados).
import {
  mascararDadosPessoais,
  ocultarNomes,
} from '../common/domain/dados-pessoais.js';
import {
  estadoOcupacao,
  lerQuartos,
  lerVagas,
  trechoOcupacao,
} from './descricao.js';
import { lerRiscos } from './riscos.js';

const JUDICIAL = [
  'Apartamento 57 m² - Bairro Exemplo - Cidade Teste - SP.',
  'Consta no R.02 desta matrícula que o imóvel foi dado em hipoteca a BANCO EXEMPLO S/A.',
  'Consta na Av.03 desta matrícula que nos autos da ação de Execução Civil, Processo nº 111/2002, requerida por CONDOMÍNIO TESTE contra FULANA DE TAL SILVA foi penhorado o imóvel desta matrícula, sendo nomeada depositária a executada.',
  'Consta na Av.06 desta matrícula a penhora exequenda do imóvel desta matrícula.',
  'Contribuinte nº 024.019.131.031.',
  'Consta no site da Prefeitura débitos tributários no valor de R$ 69.512,05 (outubro/2026).',
  'Débito desta ação no Evento 240 no valor de R$ 77.086,30 (setembro/2026).',
  'O Superior Tribunal de Justiça (STJ) fixou a tese que o arrematante não responde pelos débitos tributários.',
].join(' | ');

const BANCO = [
  'APARTAMENTO, Padrão, DESOCUPADO.',
  'Inscrição da Prefeitura: 020.116.023.230/Contribuinte: 123.456.789-09.',
  'Composição Interna/Vaga: Dormitórios: 3, Banheiros: 1, Vagas de garagem: 1',
  'Status da Ocupação: Desocupado',
  'Condomínio: R$ 814,10',
  'b. OS DÉBITOS DE IPTU E CONDOMÍNIO SERÃO QUITADOS PELO VENDEDOR ATÉ A DATA DO LEILÃO.',
  'Valor alvo do Banco para Venda: R$ 311.400,00 - Qualquer valor abaixo deste estará condicionado a aprovação do Vendedor.',
].join(' | ');

describe('dados pessoais', () => {
  it('mascara CPF e RG e deixa inscrição, matrícula e processo como estão', () => {
    expect(mascararDadosPessoais('Contribuinte: 123.456.789-09.')).toBe(
      'Contribuinte: [CPF].',
    );
    expect(mascararDadosPessoais('CPF 12345678909 e RG nº 12.345.678-X')).toBe(
      'CPF [CPF] e RG nº [RG]',
    );
    const intacto =
      'Inscrição 020.116.023.230, matrícula 144.733, processo 0002999-67.2015.4.03.6114, R$ 1.234.567,89';
    expect(mascararDadosPessoais(intacto)).toBe(intacto);
    expect(mascararDadosPessoais(null)).toBeNull();
  });

  it('oculta o nome das partes para o cliente; o credor da hipoteca fica', () => {
    const t = ocultarNomes(
      'Dado em hipoteca a BANCO EXEMPLO S/A. Ação requerida por FULANO PEREIRA contra FULANA DE TAL SILVA foi penhorado. Executado: Beltrano Souza, CPF 123.456.789-09.',
    );
    expect(t).toContain('BANCO EXEMPLO');
    expect(t).not.toContain('FULANO');
    expect(t).not.toContain('FULANA');
    expect(t).not.toContain('Beltrano');
    expect(t).toContain('contra [nome omitido] foi penhorado');
    expect(t).toContain('[CPF]');
    // palavra minúscula depois do gatilho não é nome
    expect(ocultarNomes('ação contra o devedor principal')).toBe(
      'ação contra o devedor principal',
    );
  });

  it('oculta pessoa depois de "bens de", "hipotecado a", "em nome de", credor, ex-mutuário e doação', () => {
    const casos: [string, string][] = [
      [
        'Indisponibilidade dos bens de FULANO DE TAL SOUZA.',
        'Indisponibilidade dos bens de [nome omitido].',
      ],
      [
        'foi decretada a INDISPONIBILIDADE DOS BENS de ÂNDERSON EXEMPLO e FULANA DE TAL.',
        'foi decretada a INDISPONIBILIDADE DOS BENS de [nome omitido] e [nome omitido].',
      ],
      [
        'foi determinada a indisponibilidade dos bens e direitos de FULANA DA SILVA EXEMPLO.',
        'foi determinada a indisponibilidade dos bens e direitos de [nome omitido].',
      ],
      [
        'AV.05 - INDISPONIBILIDADE DOS BENS DE Beltrano Exemplo Lima e Outro.',
        'AV.05 - INDISPONIBILIDADE DOS BENS DE [nome omitido] e Outro.',
      ],
      [
        'R.03: imóvel hipotecado a SICRANO TESTE MOREIRA, credor.',
        'R.03: imóvel hipotecado a [nome omitido], credor.',
      ],
      [
        'Credor hipotecário: Fulano Teste Alves',
        'Credor hipotecário: [nome omitido]',
      ],
      [
        'registrado em nome de JOÃO EXEMPLO DA SILVA e MARIA EXEMPLO DA SILVA, brasileiros',
        'registrado em nome de [nome omitido] e [nome omitido], brasileiros',
      ],
      ['ex-mutuário FULANO EXEMPLO', 'ex-mutuário [nome omitido]'],
      ['Proprietário: Fulano Exemplo', 'Proprietário: [nome omitido]'],
      ['doado a CICRANO TESTE', 'doado a [nome omitido]'],
      ['tendo como autor José Teste Pinto', 'tendo como autor [nome omitido]'],
      ['Dra. Exemplo Teste', 'Dra. [nome omitido]'],
      // sem gatilho: prenome comum ou qualificação
      [
        'Consta do R.02 que ANTONIO EXEMPLO SANTOS deu o imóvel',
        'Consta do R.02 que [nome omitido] deu o imóvel',
      ],
      [
        'FULANO TESTE, brasileiro, casado',
        '[nome omitido], brasileiro, casado',
      ],
      // pessoa e banco na mesma lista: só a pessoa some
      [
        'em favor de JOSÉ EXEMPLO e BANCO EXEMPLO S/A',
        'em favor de [nome omitido] e BANCO EXEMPLO S/A',
      ],
      // erro de digitação da fonte ("requeria por") e outras formas de "por"
      [
        'Ação Trabalhista, requeria por FULANO TESTE SANTOS contra EXEMPLO S/A',
        'Ação Trabalhista, requeria por [nome omitido] contra EXEMPLO S/A',
      ],
      [
        'Execução Civil, requerda por Beltrana Exemplo Lins',
        'Execução Civil, requerda por [nome omitido]',
      ],
      [
        'ação movida pelo Sicrano Exemplo Teles',
        'ação movida pelo [nome omitido]',
      ],
      // frações e porcentagens: "40% a A e 60% a B"
      [
        'cabendo 40% do imóvel a FULANA DE TAL e 60% a Xenalda Exemplo de Teste Pires, devendo',
        'cabendo 40% do imóvel a [nome omitido] e 60% a [nome omitido], devendo',
      ],
      ['1/2 para Zelinda Exemplo Ramos', '1/2 para [nome omitido]'],
      ['metade a Zuleiva Teste Prado', 'metade a [nome omitido]'],
      // coproprietário, condômino, coerdeiro e quem ocupa
      [
        'O imóvel encontra-se ocupado pela coproprietária Xenalda Exemplo de Teste Pires (evento 97).',
        'O imóvel encontra-se ocupado pela coproprietária [nome omitido] (evento 97).',
      ],
      [
        'ocupado pelos coproprietários Dorvalina Exemplo dos Testes e FULANO DE TAL, que nele residem',
        'ocupado pelos coproprietários [nome omitido] e [nome omitido], que nele residem',
      ],
      ['coerdeira Ivonete Teste Rocha', 'coerdeira [nome omitido]'],
      ['condômina Quitéria Exemplo Lins', 'condômina [nome omitido]'],
      // o papel fica à vista, só o nome some
      [
        'OS DÉBITOS DE IPTU SERÃO QUITADOS PELO VENDEDOR FULANO DE TAL EXEMPLO.',
        'OS DÉBITOS DE IPTU SERÃO QUITADOS PELO VENDEDOR [nome omitido].',
      ],
      // em maiúsculas, o nome termina antes de "ATÉ A DATA…"; o prazo continua à vista
      [
        'SERÃO QUITADOS PELO VENDEDOR FULANO DE TAL EXEMPLO ATÉ A DATA DO LEILÃO.',
        'SERÃO QUITADOS PELO VENDEDOR [nome omitido] ATÉ A DATA DO LEILÃO.',
      ],
      // "DIAS" é sobrenome, não palavra de prazo
      [
        'contra FULANO EXEMPLO DIAS SANTOS e outros',
        'contra [nome omitido] e outros',
      ],
      // inicial com ponto continua sendo nome
      ['requerida por MARIA A. EXEMPLO TESTE', 'requerida por [nome omitido]'],
      // lista de pessoas: o segundo nome composto também é pessoa
      [
        'exequentes FULANA DE TAL e Natálio Exemplo Rodrigues Teste, valor de R$ 1,00',
        'exequentes [nome omitido] e [nome omitido], valor de R$ 1,00',
      ],
    ];
    for (const [entrada, saida] of casos)
      expect(ocultarNomes(entrada)).toBe(saida);
  });

  it('não oculta banco, empresa, condomínio, tribunal nem lugar', () => {
    const intactos = [
      'Indisponibilidade dos bens de EXEMPLO PARTICIPAÇÕES LTDA e ALFA CELULOSE E PAPEL S.A.',
      'hipotecado ao BANCO EXEMPLO S/A e à CAIXA ECONÔMICA FEDERAL',
      'requerida por CONDOMÍNIO EDIFÍCIO EXEMPLO, em trâmite na 8ª Vara Cível do Foro da Comarca de São Bernardo do Campo',
      'Rua José Bonifácio, 100, Jardim Maria Helena, em Francisco Morato/SP',
      'Avenida Doutor Benedito Exemplo Coelho, 4029',
      'À vista ou Crédito Imobiliário (sujeito à análise)',
      'Descrição: APARTAMENTO, Padrão, DESOCUPADO.',
      'PARTE IDEAL correspondente a 50% do imóvel',
      'Direitos do Fiduciante - Parte Ideal (50%) - Casa',
      'débitos perante a Prefeitura Municipal de São José do Rio Preto',
      'Constam débitos perante a Prefeitura de São Bernardo do Campo',
      'situado no bairro da Rosa Exemplo, município de Exemplópolis',
      'Área 2 ha - Rosa Exemplo - Exemplópolis - SP.',
      // os gatilhos novos ("por", "pelo", "40% a", "co-") não pegam banco, empresa, tribunal nem coisa
      'ação movida pelo BANCO EXEMPLO S/A contra EXEMPLO COMÉRCIO LTDA',
      'requerida pela Prefeitura Municipal de Exemplópolis',
      'cabendo 40% a EXEMPLO EMPREENDIMENTOS LTDA e 60% ao Banco Exemplo S.A.',
      'ocupado, com a posse em poder da Credora Fiduciária',
      'valor atualizado pela Tabela Prática do Tribunal de Justiça',
      'expedido pela 2ª Vara do Trabalho de Exemplópolis/SP',
      // maiúsculas sem nome: "ATÉ A DATA DO LEILÃO" não é pessoa
      'b. OS DÉBITOS DE IPTU E CONDOMÍNIO SERÃO QUITADOS PELO VENDEDOR ATÉ A DATA DO LEILÃO.',
      'OS DEBITOS DE ITR SERAO QUITADOS PELO VENDEDOR ATE A DATA DO LEILAO.',
      'VALORES PAGOS PELO ARREMATANTE NA DATA DA PRAÇA',
    ];
    for (const t of intactos) expect(ocultarNomes(t)).toBe(t);
    // endereço: sem gatilho, nome de rua fica
    expect(ocultarNomes('Luiz Vieira de Souza, 40', { generico: false })).toBe(
      'Luiz Vieira de Souza, 40',
    );
  });
});

describe('leitura da descrição', () => {
  it('lê quartos e vagas nos formatos das fontes, com o trecho', () => {
    expect(lerQuartos(BANCO)?.n).toBe(3);
    expect(lerVagas(BANCO)?.n).toBe(1);
    const caixa =
      'Apartamento, 55.18 de área total, 48.79 de área privativa,  2 qto(s), a.serv, WC, 1 sala(s), cozinha, 1 vaga(s) de garagem.';
    expect(lerQuartos(caixa)).toMatchObject({ n: 2 });
    expect(lerQuartos(caixa)?.trecho).toContain('2 qto(s)');
    expect(lerVagas(caixa)?.n).toBe(1);
    expect(lerQuartos('Casa com dois dormitórios e quintal.')?.n).toBe(2);
    // vagas do condomínio inteiro não são do apartamento
    expect(
      lerVagas('O residencial possui 300 vagas para estacionamento.'),
    ).toBeNull();
    expect(lerQuartos('Terreno de 250 m².')).toBeNull();
  });

  it('classifica a ocupação e acha o trecho', () => {
    expect(estadoOcupacao('ocupado')).toBe('ocupado');
    expect(estadoOcupacao('Desocupado')).toBe('desocupado');
    expect(estadoOcupacao('')).toBe('nao_informado');
    expect(estadoOcupacao(null)).toBe('nao_informado');
    expect(trechoOcupacao(BANCO)).toBe('APARTAMENTO, Padrão, DESOCUPADO.');
  });
});

describe('riscos citados no anúncio', () => {
  it('acha débitos com valor, penhora de outra ação e hipoteca; ignora texto-padrão', () => {
    const r = lerRiscos({
      descricao: JUDICIAL,
      preco: 133_137,
      area: 57,
      categoria: 'apartamento',
    });
    const tipos = r.map((x) => x.tipo);
    expect(tipos).toEqual([
      'debito_imovel',
      'debito_acao',
      'penhora',
      'hipoteca',
    ]);
    const imovel = r[0];
    expect(imovel.valor).toBeCloseTo(69_512.05);
    expect(imovel.trechos[0]).toContain('R$ 69.512,05');
    expect(imovel.resumo).toContain('Quem paga depende do edital');
    expect(r[1].valor).toBeCloseTo(77_086.3);
    // a penhora exequenda (da própria ação) não conta; a da Av.03 sim
    expect(r[2].trechos).toHaveLength(1);
    expect(r[2].trechos[0]).toContain('Av.03');
    expect(r.every((x) => x.natureza === 'risco')).toBe(true);
  });

  it('marca valor alvo acima do lance e débitos quitados pelo vendedor como favorável', () => {
    const r = lerRiscos({
      descricao: BANCO,
      preco: 249_120,
      area: 59,
      categoria: 'apartamento',
    });
    const alvo = r.find((x) => x.tipo === 'valor_alvo');
    expect(alvo?.valor).toBe(311_400);
    expect(alvo?.resumo).toContain('25% acima do lance mínimo');
    const vendedor = r.find((x) => x.tipo === 'debitos_vendedor');
    expect(vendedor?.natureza).toBe('favoravel');
    // a taxa de condomínio do mês não é débito
    expect(r.some((x) => x.tipo === 'debito_imovel')).toBe(false);
    // CPF no meio do texto nunca sai
    expect(JSON.stringify(r)).not.toContain('123.456.789-09');
  });

  it('diz quando a fonte põe o débito na conta do arrematante', () => {
    const [r] = lerRiscos({
      descricao:
        'Observações: Débitos de Condomínio no valor aproximado de R$ 1.200,00, vencidos ou a vencer, deverão ser apurados e pagos pelo arrematante, sem direito a reembolso.',
      preco: 150_000,
      area: 46,
      categoria: 'apartamento',
    });
    expect(r.tipo).toBe('debito_imovel');
    expect(r.resumo).toBe(
      'R$ 1.200 citados. A fonte diz que ficam com o arrematante: some ao custo.',
    );
  });

  it('com "totalizando", conta só o total; "não há débitos" não é risco', () => {
    const r = lerRiscos({
      descricao:
        'Constam Débitos de IPTU no valor de R$ 1.426,05 e dívida ativa no valor de R$ 74.050,02, totalizando R$ 75.476,07 até 07/10/2026. | Consta que não há débitos inscritos na Dívida Ativa (20/10/2026).',
      preco: 300_000,
      area: 80,
      categoria: 'casa',
    });
    expect(r).toHaveLength(1);
    expect(r[0].valor).toBeCloseTo(75_476.07);
  });

  it('aponta fração ou direitos e preço por m² baixo demais (como hipótese)', () => {
    const r = lerRiscos({
      descricao:
        'AV.04 - Penhora de parte ideal de 50% do imóvel. | Correspondendo-lhe a fração ideal no terreno de 0,336169%.',
      preco: 6_821,
      area: 70,
      categoria: 'apartamento',
    });
    expect(r.map((x) => x.tipo)).toEqual([
      'fracao_direitos',
      'penhora',
      'preco_suspeito',
    ]);
    const suspeito = r.find((x) => x.tipo === 'preco_suspeito');
    expect(suspeito?.natureza).toBe('hipotese');
    expect(suspeito?.trechos).toEqual([]);
    expect(suspeito?.resumo).toContain('/m²');
    // terreno barato não é suspeito
    expect(
      lerRiscos({
        descricao: '',
        preco: 5_000,
        area: 300,
        categoria: 'terreno',
      }),
    ).toEqual([]);
  });
});
