// Clientes, imóveis e textos fictícios (nomes de exemplo, CPF inventado).
import { montar } from '../testing/clientes-de-teste.js';

describe('página da Caixa lida alimenta o resto', () => {
  /** Leitura gravada como o botão grava (texto de exemplo, sem rede). */
  const gravarLeitura = (
    db: ReturnType<typeof montar>['db'],
    imovelId: number,
    dados: { data?: string; erro?: string; quando?: string },
  ) =>
    db
      .prepare(
        `INSERT INTO leituras_caixa (imovel_id, url, quando, datas, valor_avaliacao, modalidade, formas, despesas, erro)
         VALUES (?, 'https://exemplo.test/caixa', ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        imovelId,
        dados.quando ?? '2029-12-31T20:00:00',
        dados.erro
          ? null
          : JSON.stringify([{ rotulo: 'Licitação Aberta', data: dados.data }]),
        dados.erro ? null : 293_000,
        dados.erro ? null : 'Licitação Aberta',
        dados.erro
          ? null
          : JSON.stringify([
              'Recursos próprios.',
              'Permite utilização de FGTS. Consulte condições e enquadramento.',
            ]),
        dados.erro
          ? null
          : JSON.stringify([
              'Condomínio: Sob responsabilidade do comprador, até o limite de 10% em relação ao valor de avaliação do imóvel. A CAIXA realizará o pagamento apenas do valor que exceder o limite de 10% do valor de avaliação.',
              'Tributos: Sob responsabilidade do comprador, quando o débito for inferior a 10% do valor de avaliação.',
            ]),
        dados.erro ?? null,
      );

  it('a data lida vira a próxima praça: match, funil, resumo (D-2), ficha e WhatsApp', () => {
    const {
      db,
      pagamento,
      store,
      match,
      funil,
      fichas,
      sergio,
      resumos,
      acertarHora,
    } = montar();
    // 12: da Caixa, sem praça na lista (como a Licitação Aberta)
    db.prepare(
      `INSERT INTO imoveis (id, fonte, id_fonte, uf, cidade, bairro, preco, valor_avaliacao, desconto_pct,
         modalidade, tipo, categoria, area_privativa, descricao, situacao, estagio, primeira_vez, ultima_vez)
       VALUES (12, 'caixa', 'id-12', 'SP', 'Santo André', 'Vila Exemplo', 163_750, 293_000, 44.1,
         'Licitação Aberta', 'Apartamento', 'apartamento', 44, 'Apartamento, 2 qto(s), 1 vaga(s).',
         'ativo', 'identificado', '2029-11-01T06:00:00', '2029-12-31T23:00:00')`,
    ).run();
    db.prepare(
      `INSERT INTO pagamento_imovel (imovel_id, financiamento, fgts, parcelamento, a_vista, somente_a_vista, quando)
       VALUES (12, 'nao_permitido', 'permitido', 'nao_permitido', 'permitido', 1, '2029-12-31T23:00:00')`,
    ).run();
    const s = store.criar(sergio);
    const antes = match.listar(s.id, {}).itens.find((x) => x.imovel.id === 12)!;
    expect(antes.imovel.proxima_praca).toBeNull();
    expect(antes.imovel.pagina_caixa).toBeNull();
    // a coluna antiga dizia "só à vista" com FGTS aceito: a leitura confere o FGTS de novo
    expect(antes.imovel.pg_somente_a_vista).toBe(0);

    gravarLeitura(db, 12, { data: '2030-01-04T10:00' });
    // como o botão: a cópia das formas de pagamento e as condições refeitas na hora
    db.prepare(
      `INSERT INTO paginas_caixa (imovel_id, url, quando, formas, despesas)
       SELECT imovel_id, url, quando, formas, despesas FROM leituras_caixa WHERE imovel_id = 12`,
    ).run();
    pagamento.atualizar(12, '2029-12-31T20:00:00');
    const depois = match
      .listar(s.id, {})
      .itens.find((x) => x.imovel.id === 12)!;
    expect(depois.imovel.proxima_praca).toBe('2030-01-04T10:00');
    expect(depois.imovel.pagina_caixa).toEqual({
      quando: '2029-12-31T20:00:00',
      erro: null,
      praca_da_pagina: true,
    });

    // funil e resumo: D-2 (dia 2 → dia 4) entra nos lembretes
    funil.mover(s.id, { imovel_id: 12, etapa: 'ofertado' });
    expect(
      funil.painel().itens.find((x) => x.imovel.id === 12)?.imovel
        .proxima_praca,
    ).toBe('2030-01-04T10:00');
    acertarHora(new Date(2030, 0, 2, 7, 0, 0));
    const r = resumos.gerar('manual');
    expect(r.lembretes).toEqual([
      expect.objectContaining({ dias: 2, imovel_id: 12 }),
    ]);
    expect(r.texto).toContain('em 2 dias, 04/01/2030 10:00');

    // ficha e WhatsApp: data com a origem, despesas com teto e FGTS sem "só à vista"
    const f = fichas.ficha(12, s.id);
    expect(f.imovel.proxima_praca).toBe('2030-01-04T10:00');
    expect(f.somente_a_vista).toBe(false);
    expect(f.pagina_caixa?.despesas.map((d) => [d.rotulo, d.teto])).toEqual([
      ['Condomínio', 29_300],
      ['Tributos', 29_300],
    ]);
    expect(f.whatsapp).toContain(
      'Licitação Aberta: próxima data 04/01/2030 às 10:00 (página da Caixa, lida em 31/12/2029 às 20:00)',
    );
    expect(f.whatsapp).toContain(
      'Despesas (página da Caixa): condomínio e tributos em atraso: por conta do comprador até R$ 29.300 cada',
    );
    expect(f.whatsapp).toContain(
      'Pagamento: aceita FGTS; não aceita financiamento',
    );
    expect(f.whatsapp).not.toContain('só à vista');
  });

  it('leitura que diz que o imóvel pode ter saído do site marca o card e avisa na ficha', () => {
    const { db, store, match, fichas, sergio } = montar();
    gravarLeitura(db, 2, {
      erro: 'A página do imóvel na Caixa veio sem os dados esperados (imóvel retirado do site ou página mudou).',
    });
    const s = store.criar(sergio);
    const item = match.listar(s.id, {}).itens.find((x) => x.imovel.id === 2)!;
    expect(item.imovel.pagina_caixa?.erro).toContain('retirado do site');
    // na ficha: o aviso vai na barra da tela (não sai impresso para o cliente)
    const f = fichas.ficha(2, s.id);
    expect(f.pagina_caixa?.erro).toContain('retirado do site');
    expect(f.avisos.join(' ')).not.toContain('retirado');
  });
});
