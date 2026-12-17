import {
  descricaoOpcoes,
  descricaoPremissas,
  padraoPara,
  PremissaInvalida,
  round2,
  simular,
  somaPy,
  tabelaAmortizacao,
} from './simulator.js';

// Exemplo feito à mão:
// lance 100.000; leiloeiro 5% = 5.000; ITBI 3% = 3.000; registro 1,5% = 1.500;
// débitos 2.000; reforma 200 x 50 m² = 10.000; custo mensal 500 x 12 = 6.000
// investimento = 127.500
// venda 180.000; corretagem 6% = 10.800; lucro antes do IR = 41.700; IR 15% = 6.255
// lucro = 35.445; retorno = 35.445 / 127.500 = 27,80%
const EXEMPLO = {
  lance: 100000,
  comissao_leiloeiro_pct: 5,
  itbi_pct: 3,
  registro_pct: 1.5,
  debitos: 2000,
  desocupacao: 0,
  reforma_m2: 200,
  area_reforma: 50,
  custo_mensal: 500,
  prazo_meses: 12,
  valor_venda: 180000,
  corretagem_pct: 6,
  ir_pct: 15,
};

const custosPorRotulo = (r: ReturnType<typeof simular>) =>
  Object.fromEntries(r.custos.map((c) => [c.rotulo, c.valor]));

describe('conta', () => {
  it('exemplo feito à mão', () => {
    const r = simular(EXEMPLO);
    expect(r.investimento).toBe(127500.0);
    const custos = custosPorRotulo(r);
    expect([
      custos['Comissão do leiloeiro'],
      custos['ITBI'],
      custos['Escritura e registro'],
      custos['Reforma'],
      custos['Custo mensal × prazo'],
    ]).toEqual([5000, 3000, 1500, 10000, 6000]);
    const v = r.venda!;
    expect([v.corretagem, v.lucro_antes_ir, v.ir, v.lucro]).toEqual([
      10800, 41700, 6255, 35445,
    ]);
    expect(v.roi_pct).toBe(27.8);
    expect(r.avisos).toEqual([]);
    expect(r.etapas).toEqual({
      compra: 109500,
      taxas_compra: 9500,
      ate_vender: 18000,
    });
    expect(r.etapas.compra + r.etapas.ate_vender).toBe(r.investimento);
    expect(v.recebe).toBe(180000 - 10800 - 6255);
    expect(r.financiamento).toBeNull();
    // TIR: a taxa mensal devolvida deve zerar o valor presente do próprio fluxo de caixa
    const fluxos = v.fluxo_caixa;
    const tir = v.tir_mes_pct! / 100; // arredondado para exibição; tolerância cobre o arredondamento
    const vpl = fluxos.reduce((s, cf, t) => s + cf / (1 + tir) ** t, 0);
    expect(Math.abs(vpl)).toBeLessThanOrEqual(100);
    expect(
      Math.abs((1 + tir) ** 12 - 1 - v.tir_aa_pct! / 100),
    ).toBeLessThanOrEqual(0.001);
  });

  it('reforma total vale no lugar do m²', () => {
    // 10.000 de reforma total = mesma conta que 200/m² × 50 m²
    const r = simular({ ...EXEMPLO, reforma_m2: 0, reforma_total: 10000 });
    expect(r.investimento).toBe(127500.0);
    const r2 = simular({ ...EXEMPLO, reforma_total: 4000 }); // informado ganha do m²
    expect(custosPorRotulo(r2)['Reforma']).toBe(4000);
  });

  it('curva por mês de venda', () => {
    const r = simular(EXEMPLO);
    const curva = r.curva_prazo!;
    expect(curva.map((c) => c.mes)).toEqual(
      Array.from({ length: 24 }, (_, i) => i + 1),
    );
    const noPrazo = curva[11]; // mês 12 = o próprio prazo
    expect([noPrazo.lucro, noPrazo.roi_pct]).toEqual([
      r.venda!.lucro,
      r.venda!.roi_pct,
    ]);
    const lucros = curva.map((c) => c.lucro);
    expect(lucros).toEqual([...lucros].sort((a, b) => b - a)); // cada mês a mais custa o custo mensal
    expect(
      simular({ ...EXEMPLO, valor_venda: null }).curva_prazo,
    ).toBeUndefined();
    expect([noPrazo.recebe, noPrazo.investimento]).toEqual([
      r.venda!.recebe,
      r.investimento,
    ]);
  });

  it('investimento no lance máximo', () => {
    const r = simular({ ...EXEMPLO, meta_roi_pct: 20 });
    const c = simular({ ...EXEMPLO, lance: r.lance_maximo });
    expect(r.investimento_no_lance_maximo).toBe(c.investimento);
  });

  it('prejuízo não gera imposto', () => {
    const r = simular({ ...EXEMPLO, valor_venda: 120000 });
    expect(r.venda!.ir).toBe(0);
    expect(r.venda!.lucro).toBeLessThan(0);
  });

  it('sem valor de venda não calcula retorno', () => {
    const { valor_venda: _, ...p } = EXEMPLO;
    const r = simular(p);
    expect(r.venda).toBeNull();
    expect(r.investimento).toBe(127500.0);
    expect(r.avisos[0]).toContain('valor de venda');
  });

  it('lance máximo', () => {
    // 0,85 x (151.200 - 1,095 L) = 0,20 x (1,095 L + 18.000)  =>  L = 108.649,7
    const r = simular({ ...EXEMPLO, meta_roi_pct: 20 });
    expect(Math.abs(r.lance_maximo! - 108649)).toBeLessThanOrEqual(1);
    const noLimite = simular({ ...EXEMPLO, lance: r.lance_maximo });
    expect(noLimite.venda!.roi_pct).toBeGreaterThanOrEqual(19.99);
  });

  it('lance máximo sem outros custos', () => {
    // só percentuais: investimento = 1,095 L; lucro = 0,85 x (150.400 - 1,095 L)
    // 0,85 x (150.400 - 1,095 L) = 0,20 x 1,095 L  =>  127.840 = 1,14975 L  =>  L = 111.189,4
    const r = simular({ lance: 98000, valor_venda: 160000, meta_roi_pct: 20 });
    expect(Math.abs(r.lance_maximo! - 111189)).toBeLessThanOrEqual(1);
    expect(r.avisos).toEqual([]);
  });

  it('meta impossível', () => {
    const r = simular({ ...EXEMPLO, meta_roi_pct: 900 });
    expect(r.lance_maximo).toBeNull();
    expect(r.avisos.some((a) => a.includes('meta'))).toBe(true);
  });

  it('padrão usa dados da fonte e não a avaliação', () => {
    const imovel = {
      preco: 98000.0,
      area_privativa: null,
      area_total: 70.0,
      valor_avaliacao: 200000.0,
    };
    const p = padraoPara(imovel);
    expect([p.lance, p.area_reforma, p.valor_venda]).toEqual([
      98000.0,
      70.0,
      null,
    ]);
    expect(p.itbi_pct).toBe(3.0);
    expect(
      padraoPara({ ...imovel, leilao: { comissao_pct: 2.5 } })
        .comissao_leiloeiro_pct,
    ).toBe(2.5);
    expect(
      padraoPara({ ...imovel, leilao: { comissao_pct: null } })
        .comissao_leiloeiro_pct,
    ).toBe(5.0);
  });
});

describe('financiamento', () => {
  it('tabela SAC: amortização constante', () => {
    const t = tabelaAmortizacao(12000, 12, 0.01, 'SAC', 0.0, 'mensal');
    expect(t).toHaveLength(12);
    expect(t.every((l) => Math.abs(l.amortizacao - 1000) < 0.01)).toBe(true);
    expect(t.at(-1)!.saldo).toBe(0.0);
    expect(
      Math.abs(t.reduce((s, l) => s + l.amortizacao, 0) - 12000),
    ).toBeLessThanOrEqual(0.1);
    expect(t[0].parcela).toBeGreaterThan(t.at(-1)!.parcela); // parcela cai com o tempo
  });

  it('tabela PRICE: parcela constante', () => {
    const t = tabelaAmortizacao(12000, 12, 0.01, 'PRICE', 0.0, 'mensal');
    expect(t).toHaveLength(12);
    expect(t.every((l) => Math.abs(l.parcela - t[0].parcela) < 0.01)).toBe(
      true,
    );
    expect(t.at(-1)!.saldo).toBe(0.0);
    expect(
      Math.abs(t.reduce((s, l) => s + l.amortizacao, 0) - 12000),
    ).toBeLessThanOrEqual(0.1);
  });

  it('correção anual só incide no mês 12', () => {
    const t = tabelaAmortizacao(12000, 13, 0.0, 'SAC', 0.01, 'anual');
    expect(t.slice(0, 11).map((l) => l.correcao)).toEqual(Array(11).fill(0.0));
    expect(t[11].correcao).toBeGreaterThan(0.0); // mês 12
    expect(t[12].correcao).toBe(0.0); // mês 13, não é múltiplo de 12
  });

  it('financiado com entrada de 100% equivale a à vista', () => {
    const rVista = simular(EXEMPLO);
    const rFin = simular({
      ...EXEMPLO,
      modalidade_compra: 'financiado',
      entrada_pct: 100,
      parcelas: 12,
      juros_mes_pct: 2,
      sistema_amortizacao: 'SAC',
    });
    expect(
      Math.abs(rFin.investimento - rVista.investimento),
    ).toBeLessThanOrEqual(0.01);
    expect(
      Math.abs(rFin.venda!.lucro - rVista.venda!.lucro),
    ).toBeLessThanOrEqual(0.01);
  });

  it('financiado: parcelas entram no investimento', () => {
    const r = simular({
      ...EXEMPLO,
      modalidade_compra: 'financiado',
      entrada_pct: 20,
      parcelas: 12,
      juros_mes_pct: 1,
      sistema_amortizacao: 'SAC',
    });
    expect(Math.abs(r.investimento - 132700)).toBeLessThanOrEqual(1);
    expect(r.venda!.saldo_devedor_na_venda).toBe(0.0); // parcelas == prazo
    expect(r.financiamento).not.toBeNull();
    expect(r.financiamento!.valor_financiado).toBe(80000.0);
    expect(r.financiamento!.tabela).toHaveLength(12);
  });

  it('parcelas que não acabam antes da venda são pagas no final', () => {
    const r = simular({
      ...EXEMPLO,
      prazo_meses: 6,
      modalidade_compra: 'financiado',
      entrada_pct: 20,
      parcelas: 24,
      juros_mes_pct: 1,
      sistema_amortizacao: 'PRICE',
    });
    expect(r.venda!.saldo_devedor_na_venda).toBeGreaterThan(0);
    expect(r.avisos.join(' ')).toContain('saldo devedor restante');
  });

  it('validação de modalidade e parcelas', () => {
    expect(() => simular({ ...EXEMPLO, modalidade_compra: 'a prazo' })).toThrow(
      PremissaInvalida,
    );
    expect(() =>
      simular({ ...EXEMPLO, modalidade_compra: 'financiado', parcelas: 0 }),
    ).toThrow(PremissaInvalida);
    expect(() => simular({ ...EXEMPLO, sistema_amortizacao: 'SAP' })).toThrow(
      PremissaInvalida,
    );
  });
});

describe('validação', () => {
  it.each([
    { itbi_pct: 101 },
    { lance: -1 },
    { lance: '100' },
    { lance: true },
    { lance: Number.NaN },
    { lance: Number.POSITIVE_INFINITY },
    { prazo_meses: 0 },
    { prazo_meses: 121 },
    { foo: 1 },
    { lance: null },
    { itbi_pct: null },
    { meta_roi_pct: 5000 },
  ])('inválido: %o', (extra) => {
    expect(() => simular({ ...EXEMPLO, ...extra })).toThrow(PremissaInvalida);
  });

  it('não é objeto', () => {
    expect(() => simular([1, 2])).toThrow(PremissaInvalida);
    expect(() => simular(null)).toThrow('premissas devem ser um objeto');
  });

  it('mensagens em português, como no Python', () => {
    expect(() => simular({ ...EXEMPLO, itbi_pct: 101 })).toThrow(
      'ITBI: percentual acima de 100',
    );
    expect(() => simular({ ...EXEMPLO, lance: '100' })).toThrow(
      'Lance / preço de compra: deve ser um número',
    );
    expect(() => simular({ ...EXEMPLO, zz: 1, foo: 1 })).toThrow(
      'premissa desconhecida: foo, zz',
    );
    expect(() => simular({ ...EXEMPLO, itbi_pct: null })).toThrow(
      'ITBI: informe um valor',
    );
    expect(() => simular({ ...EXEMPLO, prazo_meses: null })).toThrow(
      'Prazo até a venda: entre 1 e 120 meses',
    );
    expect(() => simular({ ...EXEMPLO, sistema_amortizacao: 'SAP' })).toThrow(
      'Sistema de amortização: use um de: SAC, PRICE',
    );
  });

  it('vazio vira padrão ou nulo', () => {
    const r = simular({ lance: 100000 });
    expect(r.premissas.itbi_pct).toBe(3.0);
    expect(r.premissas.valor_venda).toBeNull();
    expect(
      simular({ lance: 100000, valor_venda: '' }).premissas.valor_venda,
    ).toBeNull();
    expect(Object.keys(r.premissas).slice(0, 4)).toEqual([
      'modalidade_compra',
      'sistema_amortizacao',
      'periodo_correcao',
      'lance',
    ]);
  });
});

describe('descrições e aritmética do Python', () => {
  it('descrições na ordem das premissas', () => {
    const d = descricaoPremissas();
    expect(d).toHaveLength(19);
    expect(d[0]).toMatchObject({
      chave: 'lance',
      unidade: 'R$',
      padrao: null,
      grupo: 'compra',
    });
    expect(d.at(-1)!.chave).toBe('correcao_pct');
    expect(descricaoOpcoes().map((o) => [o.chave, o.padrao])).toEqual([
      ['modalidade_compra', 'vista'],
      ['sistema_amortizacao', 'SAC'],
      ['periodo_correcao', 'mensal'],
    ]);
  });

  it('round2 = round(x, 2) do Python', () => {
    const casos: [number, number][] = [
      [2.675, 2.67],
      [0.125, 0.12],
      [-0.125, -0.12],
      [0.375, 0.38],
      [1.005, 1.0],
      [0.5, 0.5],
      [27.799999999999997, 27.8],
      [-1.115, -1.11], // o double é -1.11499…
      [1e16 + 2, 1e16 + 2],
    ];
    for (const [x, esperado] of casos)
      expect(round2(x), String(x)).toBe(esperado);
    expect(Object.is(round2(-0.001), -0)).toBe(true);
  });

  it('somaPy = sum() compensado do Python 3.12+', () => {
    expect(somaPy(Array(10).fill(0.1))).toBe(1.0);
    expect(somaPy([])).toBe(0);
    expect(somaPy([1e100, 1.0, -1e100])).toBe(1.0);
  });
});
