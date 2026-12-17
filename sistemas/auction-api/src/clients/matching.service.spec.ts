// Clientes, imóveis e textos fictícios (nomes de exemplo, CPF inventado).
import { ids, montar } from '../testing/clientes-de-teste.js';

describe('match diário', () => {
  it('mostra o que casa, marca o que falta confirmar e conta o que ficou de fora', () => {
    const { store, match, patricia } = montar();
    const c = store.criar(patricia);
    const r = match.listar(c.id, {});
    expect(ids(r)).toEqual([1, 2]);
    expect(r.desde).toBe('2029-12-31T00:00:00');
    const [um, dois] = r.itens;
    expect(um.mudanca).toBe('novo');
    expect(um.criterios.find((x) => x.criterio === 'quartos')).toMatchObject({
      estado: 'ok',
      trecho: expect.stringContaining('2 qto(s)'),
    });
    // o banco quer R$ 340 mil, dentro do orçamento: confere, com o trecho
    expect(um.criterios.find((x) => x.criterio === 'valor_alvo')).toMatchObject(
      {
        estado: 'ok',
        trecho: expect.stringContaining('R$ 340.000,00'),
      },
    );
    expect(dois.mudanca).toBe('alterado');
    expect(dois.mudanca_texto).toBe('Preço: R$ 350.000 → R$ 320.000');
    expect(
      dois.criterios
        .filter((x) => x.estado === 'confirmar')
        .map((x) => x.criterio),
    ).toEqual(['quartos', 'vagas', 'ocupacao', 'financiamento']);
    expect(r.fora).toEqual(
      expect.arrayContaining([
        { motivo: 'Ocupado (o cliente não aceita)', n: 2 },
        { motivo: 'Acima do orçamento', n: 1 },
        { motivo: 'Só à vista (o cliente precisa financiar)', n: 1 },
        { motivo: 'Valor alvo do banco acima do orçamento', n: 1 },
        { motivo: 'Fração ou direitos (não dá para financiar)', n: 1 },
      ]),
    );
    expect(match.resumo(c)).toEqual({
      total: 2,
      novos: 2,
      a_confirmar: 1,
      confere: 1,
      proxima_praca: '2030-01-05T10:00',
    });
    // "só os novos": a janela de 7 dias pega os dois; "tudo" não tem janela
    expect(match.listar(c.id, { desde: 'tudo' }).novos).toBe(0);
  });

  it('o mesmo filtro da triagem: outro perfil vê outros imóveis', () => {
    const { store, match, sergio } = montar();
    const s = store.criar(sergio);
    // aceita ocupado e judicial, não precisa financiar; o 8 (−50%) cita débito sem dizer quem
    // paga: vai para o fim da ordem por desconto
    expect(ids(match.listar(s.id, { ordem: 'desconto' }))).toEqual([
      1, 11, 2, 3, 6, 8,
    ]);
  });

  it('o que o sistema já leu entra na conta: débitos do arrematante, valor alvo e fração', () => {
    const { store, match, sergio, diego } = montar();
    // Sérgio (até R$ 350 mil): R$ 175 mil + R$ 190 mil de débitos passa do orçamento
    const s = store.criar(sergio);
    const rs = match.listar(s.id, {});
    expect(rs.fora).toEqual(
      expect.arrayContaining([
        { motivo: 'Com os débitos do arrematante, passa do orçamento', n: 1 },
        { motivo: 'Valor alvo do banco acima do orçamento', n: 1 },
      ]),
    );
    // a fração fica para quem não financia, marcada a confirmar
    const fracao = rs.itens.find((x) => x.imovel.id === 11);
    expect(
      fracao?.criterios.find((x) => x.criterio === 'fracao'),
    ).toMatchObject({
      estado: 'confirmar',
      trecho: expect.stringContaining('Parte Ideal'),
    });

    // Diego (até R$ 400 mil, desconto mínimo 20%): −65% vira 27% real e cai na ordem por desconto
    const d = store.criar(diego);
    const rd = match.listar(d.id, { ordem: 'desconto' });
    expect(ids(rd)).toEqual([1, 9, 11, 10, 8]);
    const dez = rd.itens.find((x) => x.imovel.id === 10)!;
    expect(dez.fatos).toMatchObject({
      debitos_arrematante: 190_000,
      desconto_real: 27,
      desconto_a_confirmar: false,
    });
    expect(dez.criterios.find((x) => x.criterio === 'desconto')?.texto).toBe(
      '−65% no anúncio; −27% somando os débitos do arrematante (mínimo 20%)',
    );
    expect(dez.criterios.find((x) => x.criterio === 'preco')).toMatchObject({
      estado: 'ok',
      texto: expect.stringContaining(
        'R$ 190.000 de débitos que ficam com o arrematante = R$ 365.000',
      ),
    });
    // sem avaliação, o desconto fica à parte, nunca misturado com o confirmado
    expect(rd.grupos).toEqual({
      principal: 5,
      confere: 3,
      desconto_a_confirmar: 4,
    });
    expect(ids(match.listar(d.id, { grupo: 'desconto_a_confirmar' }))).toEqual([
      2, 3, 4, 6,
    ]);
    expect(ids(match.listar(d.id, { grupo: 'confere' }))).toEqual([1, 9, 10]);
    // com mínimo de 30%, o desconto real tira o imóvel (e diz por quê)
    store.atualizar(d.id, { ...diego, desconto_min: 30 });
    expect(match.listar(d.id, {}).fora).toEqual(
      expect.arrayContaining([
        { motivo: 'Desconto real abaixo do mínimo (somando os débitos)', n: 1 },
      ]),
    );
  });

  it('ordem padrão: praça mais próxima primeiro, depois a aderência', () => {
    const { store, match, sergio } = montar();
    const s = store.criar(sergio);
    expect(ids(match.listar(s.id, {}))).toEqual(
      ids(match.listar(s.id, { ordem: 'praca' })),
    );
  });
});
