import type { GetPropertiesQueryDto } from '../properties.dto.js';
import { FiltroInvalido, lerFiltro } from './filtro.js';

const q = (o: Partial<GetPropertiesQueryDto> = {}) =>
  o as GetPropertiesQueryDto;

describe('filtros da triagem', () => {
  it('limpa os valores: UF em maiúscula, categoria em minúscula, cidade sem acento, sem repetidos', () => {
    expect(
      lerFiltro(
        q({
          ufs: 'sp,MG,sp',
          uf: 'mg',
          categorias: 'Apartamento,casa',
          cidades: 'São José dos Campos,SAO JOSE DOS CAMPOS, ',
          ocupacao: 'Ocupado,ocupado',
          fontes: 'caixa,zuk',
        }),
      ),
    ).toEqual({
      fontes: ['caixa', 'zuk'],
      ufs: ['SP', 'MG'],
      modalidades: [],
      categorias: ['apartamento', 'casa'],
      cidades: ['sao jose dos campos'],
      ocupacoes: ['ocupado'],
    });
  });

  it('recusa pedido inválido com a mensagem para quem pediu', () => {
    const erro = (o: Partial<GetPropertiesQueryDto>) => {
      try {
        lerFiltro(q(o));
        return null;
      } catch (e) {
        expect(e).toBeInstanceOf(FiltroInvalido);
        return (e as Error).message;
      }
    };
    expect(erro({ ufs: 'São Paulo' })).toBe('UF inválida: SÃO PAULO');
    expect(erro({ categorias: 'castelo' })).toMatch(
      /^categoria inválida: use /,
    );
    expect(erro({ preco_min: 9, preco_max: 1 })).toBe(
      'preço: o mínimo é maior que o máximo',
    );
    expect(erro({ area_min: 100, area_max: 50 })).toBe(
      'área: a mínima é maior que a máxima',
    );
    expect(erro({ ocupacao: 'talvez' })).toBe(
      'ocupacao inválida: use ocupado, desocupado, nao_informado',
    );
    const muitas = Array.from({ length: 31 }, (_, i) => `cidade ${i}`).join(
      ',',
    );
    expect(erro({ cidades: muitas })).toBe('cidades demais (máximo 30)');
    expect(erro({ modalidades: muitas })).toBe(
      'modalidades demais (máximo 30)',
    );
    // vários erros: vale o primeiro, na ordem de sempre (UF antes de preço)
    expect(erro({ ufs: 'XYZ', preco_min: 9, preco_max: 1 })).toBe(
      'UF inválida: XYZ',
    );
  });
});
