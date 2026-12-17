/** Mesmo imóvel em portais diferentes (matrícula + cartório; endereço como sugestão fraca). */
import {
  agrupar,
  matriculaNum,
  mesmoImovel,
  numeroCri,
  type IdentityRecord,
} from './identity.js';

function r(
  id: number,
  fonte: string,
  {
    cidade = 'SAO PAULO',
    matricula = '',
    cartorio = '',
    area = null as number | null,
    end = '',
  } = {},
): IdentityRecord {
  return {
    id,
    fonte,
    cidade,
    matricula,
    cartorio,
    area_privativa: area,
    chave_endereco: end,
  };
}

describe('regras', () => {
  it('normalização', () => {
    expect(matriculaNum('120.044')).toBe('120044');
    expect(matriculaNum('00784')).toBe('784');
    expect(matriculaNum(null)).toBe('');
    for (const [txt, n] of [
      ['6º CRI - SÃO PAULO/SP', 6],
      ['18 CRI DE SAO PAULO', 18],
      ['1° CRI DE PONTAL', 1],
      ['2º Oficial de Registro de Imóveis de Campinas', 2],
      ['SÃO PAULO/SP', null],
      ['CRI DE ATIBAIA', null],
    ] as const) {
      expect(numeroCri(txt), txt).toBe(n);
    }
  });

  it('mesma matrícula e CRI', () => {
    expect(
      mesmoImovel(
        r(1, 'zuk', { matricula: '784', cartorio: '6º CRI - SÃO PAULO/SP' }),
        r(2, 'megaleiloes', {
          matricula: '784',
          cartorio: '6 CRI DE SAO PAULO',
        }),
      ),
    ).toBe('matricula');
  });

  it('mesma matrícula, CRI diferente: não é o mesmo', () => {
    expect(
      mesmoImovel(
        r(1, 'zuk', { matricula: '784', cartorio: '6º CRI' }),
        r(2, 'megaleiloes', { matricula: '784', cartorio: '14º CRI' }),
      ),
    ).toBeNull();
  });

  it('CRI ausente exige área ou endereço', () => {
    const a = r(1, 'zuk', { matricula: '784', cartorio: '6º CRI', area: 75.0 });
    expect(
      mesmoImovel(
        a,
        r(2, 'megaleiloes', {
          matricula: '784',
          cartorio: 'SÃO PAULO/SP',
          area: 76.0,
        }),
      ),
    ).toBe('matricula_provavel');
    expect(
      mesmoImovel(
        a,
        r(3, 'megaleiloes', {
          matricula: '784',
          cartorio: 'SÃO PAULO/SP',
          area: 200.0,
        }),
      ),
    ).toBeNull();
    expect(
      mesmoImovel(
        r(1, 'zuk', { matricula: '784', end: 'sp|sao paulo|rua anny 870' }),
        r(2, 'caixa', { matricula: '784', end: 'sp|sao paulo|rua anny 870' }),
      ),
    ).toBe('matricula_provavel');
  });

  it('mesma fonte ou cidade diferente: nunca', () => {
    expect(
      mesmoImovel(
        r(1, 'zuk', { matricula: '1', cartorio: '1º CRI' }),
        r(2, 'zuk', { matricula: '1', cartorio: '1º CRI' }),
      ),
    ).toBeNull();
    expect(
      mesmoImovel(
        r(1, 'zuk', { matricula: '1', cartorio: '1º CRI' }),
        r(2, 'megaleiloes', {
          cidade: 'CAMPINAS',
          matricula: '1',
          cartorio: '1º CRI',
        }),
      ),
    ).toBeNull();
  });

  it('endereço só com número', () => {
    expect(
      mesmoImovel(
        r(1, 'caixa', { end: 'sp|sao paulo|rua anny 870' }),
        r(2, 'zuk', { end: 'sp|sao paulo|rua anny 870' }),
      ),
    ).toBe('endereco');
    expect(
      mesmoImovel(
        r(1, 'caixa', { end: 'sp|sao paulo|rua anny' }),
        r(2, 'zuk', { end: 'sp|sao paulo|rua anny' }),
      ),
    ).toBeNull();
  });

  it('agrupar é transitivo', () => {
    const g = agrupar([
      r(5, 'zuk', { matricula: '784', cartorio: '6º CRI' }),
      r(3, 'megaleiloes', { matricula: '784', cartorio: '6 CRI' }),
      r(9, 'caixa', { end: 'x' }),
      r(7, 'soleon', { matricula: '784', cartorio: '6º CRI' }),
    ]);
    expect([...g]).toEqual([
      [5, { grupo: 3, motivo: 'matricula' }],
      [3, { grupo: 3, motivo: 'matricula' }],
      [7, { grupo: 3, motivo: 'matricula' }],
    ]);
  });

  it('agrupar: o motivo mais forte vale para o grupo todo', () => {
    // 1~2 só pelo endereço; 2~3 pela matrícula com o mesmo CRI: o grupo inteiro fica "matricula"
    const g = agrupar([
      r(1, 'caixa', { end: 'sp|sao paulo|rua anny 870' }),
      r(2, 'zuk', {
        matricula: '784',
        cartorio: '6º CRI',
        end: 'sp|sao paulo|rua anny 870',
      }),
      r(3, 'megaleiloes', { matricula: '784', cartorio: '6 CRI' }),
    ]);
    expect(Object.fromEntries(g)).toEqual({
      1: { grupo: 1, motivo: 'matricula' },
      2: { grupo: 1, motivo: 'matricula' },
      3: { grupo: 1, motivo: 'matricula' },
    });
  });

  it('agrupar: cidades diferentes e quem não tem par ficam de fora', () => {
    const g = agrupar([
      r(1, 'caixa', { end: 'sp|sao paulo|rua anny 870' }),
      r(2, 'zuk', { cidade: 'CAMPINAS', end: 'sp|sao paulo|rua anny 870' }),
    ]);
    expect(g.size).toBe(0);
  });
});
