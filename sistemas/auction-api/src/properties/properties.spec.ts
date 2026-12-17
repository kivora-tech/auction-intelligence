import { BadRequestException } from '@nestjs/common';
import { bancoDeTeste } from '../testing/test-database.js';
import type { PropertySource } from '../ingestion/application/ports/property-source.port.js';
import { PropertiesService } from './properties.service.js';
import { PropertyListService } from './property-list.service.js';
import { ScreeningService } from './screening.service.js';
import type { GetPropertiesQueryDto } from './properties.dto.js';

const fonte = (nome: string, rotulo: string): PropertySource => ({
  nome,
  rotulo,
  descricao: '',
  recortes: () => [],
  coletar: () => Promise.reject(new Error('não usado')),
  descreverModalidade: (m) =>
    m === 'Leilão SFI' ? 'Leilão do banco (hipótese)' : null,
});

function montar() {
  const banco = bancoDeTeste();
  const db = banco.db;
  const ins =
    db.prepare(`INSERT INTO imoveis (id, fonte, id_fonte, recorte, uf, cidade, bairro, endereco, preco,
      valor_avaliacao, desconto_pct, modalidade, tipo, categoria, area_privativa, alertas, situacao, estagio,
      primeira_vez, ultima_vez)
    VALUES (?, ?, ?, ?, ?, ?, 'Centro', ?, ?, 300000, ?, 'Leilão SFI', 'Casa', 'casa', ?, ?, ?, 'identificado',
      '2026-12-01T06:00:00', '2026-12-12T06:00:00')`);
  // id, fonte, id_fonte, recorte, uf, cidade, endereço, preço, desconto, área, alertas, situação
  ins.run(
    1,
    'caixa',
    '8555500001234',
    'SP',
    'SP',
    'SAO JOSE DOS CAMPOS',
    'Rua A, 1',
    150000,
    50,
    70,
    '',
    'ativo',
  );
  ins.run(
    2,
    'zuk',
    'z-1',
    'SP',
    'SP',
    'São José dos Campos',
    'R. A, 1',
    160000,
    46.7,
    70,
    '',
    'ativo',
  ); // = 1
  ins.run(
    3,
    'caixa',
    '8555500009999',
    'SP',
    'SP',
    'Campinas',
    'Rua B, 2',
    250000,
    16.7,
    null,
    'sem_area',
    'ativo',
  );
  ins.run(
    4,
    'caixa',
    '8555500007777',
    'SP',
    'SP',
    'Campinas',
    'Rua C, 3',
    90000,
    70,
    45,
    '',
    'ativo',
  ); // encerrado
  ins.run(
    5,
    'caixa',
    '8555500005555',
    'SP',
    'SP',
    'Campinas',
    'Rua D, 4',
    100000,
    66.7,
    50,
    '',
    'saiu_da_lista',
  );
  ins.run(
    6,
    'caixa',
    '8555500006666',
    'MG',
    'MG',
    'Uberaba',
    'Rua E, 5',
    120000,
    30,
    200,
    '',
    'ativo',
  );
  db.prepare(
    "INSERT INTO grupos_imovel VALUES (1, 1, 'matricula', '2026-12-12T06:00:00'), (2, 1, 'matricula', '2026-12-12T06:00:00')",
  ).run();
  db.prepare(
    "INSERT INTO leiloes (imovel_id, matricula, comissao_pct) VALUES (1, '12.345', 5), (4, NULL, NULL)",
  ).run();
  db.prepare(
    "INSERT INTO pracas VALUES (4, 1, '2020-01-10T10:00', 90000), (1, 1, '2099-01-10T10:00', 150000)",
  ).run();
  db.prepare(
    `INSERT INTO pagamento_imovel VALUES (1, 'permitido', 'nao_informado', 'nao_permitido', 'permitido', 0, '2026-12-12T06:00:00'),
      (6, 'nao_informado', 'permitido', 'nao_informado', 'nao_informado', 0, '2026-12-12T06:00:00')`,
  ).run();
  db.prepare(
    `INSERT INTO condicoes_pagamento (imovel_id, condicao, valor, trecho, origem, referencia, geral, quando) VALUES
      (1, 'financiamento', 'permitido', 'Aceita financiamento bancário (sujeito à análise de crédito).', 'anuncio', NULL, 0, '2026-12-12T06:00:00')`,
  ).run();
  const imoveis = new PropertiesService(banco, [
    fonte('caixa', 'Caixa'),
    fonte('zuk', 'Zuk'),
  ]);
  const lista = new PropertyListService(banco, imoveis);
  const triagem = new ScreeningService(banco, imoveis, {
    now: () => new Date(2026, 11, 12, 10, 0, 0),
  });
  return { db, imoveis, lista, triagem };
}

const q = (o: Partial<GetPropertiesQueryDto> = {}) =>
  o as GetPropertiesQueryDto;
const ids = (r: { itens: { id: number }[] }) => r.itens.map((i) => i.id);

describe('triagem: lista', () => {
  it('mostra o mesmo imóvel uma vez e esconde leilão encerrado e quem saiu da lista', () => {
    const { lista } = montar();
    const r = lista.listar(q());
    expect(ids(r)).toEqual([1, 6, 3]); // maior desconto primeiro
    expect(r.total).toBe(3);
    const um = r.itens[0];
    expect(um.repetido_motivo).toBe('matricula');
    expect(um.outros_anuncios).toEqual([{ fonte: 'zuk', id: 2, link: '' }]);
    expect(um.proxima_praca).toBe('2099-01-10T10:00');
    expect(um.pg_financiamento).toBe('permitido');
    expect(
      ids(
        lista.listar(
          q({ mostrar_repetidos: 1, mostrar_leiloes_encerrados: 1 }),
        ),
      ),
    ).toEqual([4, 1, 2, 6, 3]);
  });

  it('mostra o nome oficial da cidade, com acento', () => {
    const { imoveis } = montar();
    expect(imoveis.item(1).cidade).toBe('São José dos Campos');
    expect(imoveis.item(6).cidade).toBe('Uberaba');
  });

  it('filtra por cidade (igual, sem acento), estados, área, financiamento, alertas e busca', () => {
    const { lista } = montar();
    expect(ids(lista.listar(q({ cidades: 'sao jose dos campos' })))).toEqual([
      1,
    ]);
    expect(ids(lista.listar(q({ cidades: 'sao jose' })))).toEqual([]); // cidade da lista: nome inteiro
    expect(ids(lista.listar(q({ ufs: 'mg' })))).toEqual([6]);
    expect(ids(lista.listar(q({ ufs: 'SP,MG', uf: 'SP' })))).toEqual([1, 6, 3]);
    expect(ids(lista.listar(q({ area_min: 60, area_max: 100 })))).toEqual([1]); // sem área fica de fora
    expect(ids(lista.listar(q({ financiamento: 1 })))).toEqual([1]);
    expect(ids(lista.listar(q({ sem_alertas: 1, ordem: 'preco' })))).toEqual([
      6, 1,
    ]);
    // busca acha também quem saiu da lista e os repetidos
    expect(ids(lista.listar(q({ busca: '12345' })))).toEqual([1]);
    expect(ids(lista.listar(q({ busca: '0005555' })))).toEqual([5]);
    expect(ids(lista.listar(q({ busca: 'uberaba' })))).toEqual([6]);
    expect(() => lista.listar(q({ categorias: 'castelo' }))).toThrow(
      BadRequestException,
    );
    expect(() => lista.listar(q({ ufs: 'São Paulo' }))).toThrow('UF inválida');
    expect(() => lista.listar(q({ area_min: 100, area_max: 50 }))).toThrow(
      'área: a mínima é maior que a máxima',
    );
    expect(() => lista.listar(q({ preco_min: 9, preco_max: 1 }))).toThrow(
      'preço: o mínimo é maior que o máximo',
    );
  });

  it('opções: cada contagem respeita os outros filtros, não a si mesma; abas batem com a lista', () => {
    const { lista } = montar();
    const o = lista.opcoes();
    expect(o.fontes).toEqual([{ valor: 'caixa', n: 3, rotulo: 'Caixa' }]); // 2 é repetido, 4 encerrado
    expect(o.estagios.identificado).toBe(lista.listar(q()).total);
    expect(o.cidades).toEqual([
      { valor: 'Campinas', n: 1 },
      { valor: 'São José dos Campos', n: 1 },
      { valor: 'Uberaba', n: 1 },
    ]);
    expect(o.unicos).toEqual({
      anuncios: 5,
      unicos: 4,
      grupos_por_motivo: { matricula: 1 },
    });

    const soMg = lista.opcoes(q({ ufs: 'MG' }));
    expect(soMg.ufs).toEqual([
      { valor: 'SP', n: 2 },
      { valor: 'MG', n: 1 },
    ]); // a própria dimensão não se filtra
    expect(soMg.cidades).toEqual([{ valor: 'Uberaba', n: 1 }]);
    expect(soMg.estagios.identificado).toBe(1);
    expect(
      lista.opcoes(q({ financiamento: 1 })).pagamento.financiamento,
    ).toEqual({
      nao_informado: 2,
      permitido: 1,
    });
    // cada condição conta dentro das outras marcadas (FGTS ligado: só o 6 entra na conta)
    expect(lista.opcoes(q({ fgts: 1 })).pagamento.financiamento).toEqual({
      nao_informado: 1,
    });
    expect(lista.opcoes(q({ financiamento: 1 })).pagamento.fgts).toEqual({
      nao_informado: 1,
    });
  });

  it('texto em branco da fonte vai à tela como null', () => {
    const { db, imoveis } = montar();
    db.prepare("UPDATE leiloes SET comitente = '  ' WHERE imovel_id = 1").run();
    db.prepare("UPDATE imoveis SET bairro = '' WHERE id = 1").run();
    expect(imoveis.item(1)).toMatchObject({ comitente: null, bairro: null });
    expect(imoveis.ficha(1).leilao?.comitente).toBeNull();
  });
});

describe('triagem: estágio', () => {
  it('muda, registra e desfaz com uma linha nova (nada é apagado)', () => {
    const { db, imoveis, triagem } = montar();
    const r = triagem.triar(1, 'analisar', '  ver matrícula  ');
    expect(r).toMatchObject({
      id: 1,
      estagio: 'analisar',
      triagem: { de: 'identificado', para: 'analisar', nota: 'ver matrícula' },
    });
    expect(imoveis.item(1).nota).toBe('ver matrícula');
    expect(() => triagem.triar(1, 'analisar')).toThrow(
      "o imóvel já está em 'analisar'",
    );
    const d = triagem.desfazer(1);
    expect(d.estagio).toBe('identificado');
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM triagens WHERE imovel_id=1').get(),
    ).toEqual({ n: 2 });
  });

  it('recusa desfazer sem triagem ou com estágio mudado por fora', () => {
    const { db, triagem } = montar();
    expect(() => triagem.desfazer(3)).toThrow('não há triagem para desfazer');
    triagem.triar(3, 'depois');
    db.prepare("UPDATE imoveis SET estagio='descartado' WHERE id=3").run();
    expect(() => triagem.desfazer(3)).toThrow(
      'o estágio mudou desde a última triagem; recarregue a lista',
    );
  });

  it('ficha junta leilão, documentos da fonte, pagamento com ressalva e modalidade explicada', () => {
    const { imoveis } = montar();
    const f = imoveis.ficha(1);
    expect(f.fonte_rotulo).toBe('Caixa');
    expect(f.cidade).toBe('São José dos Campos');
    expect(f.modalidade_explicada).toBe('Leilão do banco (hipótese)');
    expect(f.leilao?.matricula).toBe('12.345');
    expect(f.leilao?.pracas).toEqual([
      { numero: 1, data: '2099-01-10T10:00', valor: 150000 },
    ]);
    expect(
      f.pagamento.condicoes.map((c) => [c.condicao, c.valor, c.ressalva]),
    ).toEqual([
      ['financiamento', 'permitido', 'sujeito à análise'],
      ['fgts', 'nao_informado', null],
      ['parcelamento', 'nao_informado', null],
      ['a_vista', 'nao_informado', null],
    ]);
    expect(f.simulacao).toBeNull();
  });
});

describe('triagem: ocupação, pagamento a confirmar e dados pessoais', () => {
  it('filtra por ocupação e conta cada estado', () => {
    const { db, imoveis, lista } = montar();
    db.prepare(
      "INSERT INTO leiloes (imovel_id, ocupacao) VALUES (3, 'Ocupado'), (6, 'desocupado')",
    ).run();
    expect(ids(lista.listar(q({ ocupacao: 'ocupado' })))).toEqual([3]);
    expect(
      ids(lista.listar(q({ ocupacao: 'desocupado,nao_informado' }))),
    ).toEqual([1, 6]);
    expect(imoveis.item(3).situacao_ocupacao).toBe('ocupado');
    expect(imoveis.item(1).situacao_ocupacao).toBe('nao_informado');
    expect(lista.opcoes(q()).ocupacao).toEqual({
      ocupado: 1,
      desocupado: 1,
      nao_informado: 1,
    });
    expect(() => lista.listar(q({ ocupacao: 'talvez' }))).toThrow(
      'ocupacao inválida',
    );
  });

  it('"a confirmar" inclui quem a fonte não diz e mantém fora quem ela nega', () => {
    const { db, lista } = montar();
    // 3 sem linha de pagamento (não informado); 6 não informado; 1 permitido
    expect(ids(lista.listar(q({ financiamento: 1 })))).toEqual([1]);
    expect(
      ids(lista.listar(q({ financiamento: 1, pagamento_a_confirmar: 1 }))),
    ).toEqual([1, 6, 3]);
    expect(lista.opcoes(q({ financiamento: 1 })).pagamento_a_confirmar).toBe(2);
    expect(lista.opcoes(q()).pagamento_a_confirmar).toBe(0);
    // parcelamento: o 1 diz "não aceita" e fica fora mesmo com "a confirmar"
    expect(
      ids(lista.listar(q({ parcelamento: 1, pagamento_a_confirmar: 1 }))),
    ).toEqual([6, 3]);
    // "só à vista" gravado com FGTS aceito (como vinha da Caixa) não é só à vista: continua
    db.prepare(
      "UPDATE pagamento_imovel SET somente_a_vista = 1, financiamento = 'nao_informado' WHERE imovel_id = 6",
    ).run();
    expect(
      ids(lista.listar(q({ financiamento: 1, pagamento_a_confirmar: 1 }))),
    ).toEqual([1, 6, 3]);
    // só à vista de verdade (sem FGTS): fica fora
    db.prepare(
      "UPDATE pagamento_imovel SET fgts = 'nao_informado' WHERE imovel_id = 6",
    ).run();
    expect(
      ids(lista.listar(q({ financiamento: 1, pagamento_a_confirmar: 1 }))),
    ).toEqual([1, 3]);
  });

  it('nunca devolve CPF: descrição, trecho de pagamento e nota saem mascarados', () => {
    const { db, imoveis, lista, triagem } = montar();
    db.prepare(
      "UPDATE imoveis SET descricao = 'Apartamento. Contribuinte: 123.456.789-09. 2 qto(s), 1 vaga(s) de garagem.' WHERE id = 1",
    ).run();
    db.prepare(
      "UPDATE condicoes_pagamento SET trecho = 'Aceita financiamento. Vendedor CPF 98765432100.' WHERE imovel_id = 1",
    ).run();
    triagem.triar(
      1,
      'analisar',
      'cliente pediu; CPF do vendedor 111.222.333-44',
    );
    const ficha = imoveis.ficha(1);
    const tudo = JSON.stringify(ficha);
    expect(tudo).not.toMatch(/123\.456\.789-09|98765432100|111\.222\.333-44/);
    expect(ficha.descricao).toContain('Contribuinte: [CPF]');
    expect(ficha.quartos).toBe(2);
    expect(ficha.vagas).toBe(1);
    expect(JSON.stringify(lista.listar(q()))).not.toContain('111.222.333-44');
  });
});
