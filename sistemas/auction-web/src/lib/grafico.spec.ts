import { describe, expect, it } from 'vitest'
import { caminhoColuna, escala, marcasEixo, tetoRedondo } from './grafico'

describe('contas dos gráficos', () => {
  it('escala linear, também com domínio vazio', () => {
    const x = escala(0, 100, 0, 500)
    expect([x(0), x(50), x(100)]).toEqual([0, 250, 500])
    expect(escala(5, 5, 0, 10)(5)).toBe(0)
  })

  it('marcas redondas no eixo', () => {
    expect(marcasEixo(0, 100)).toEqual([0, 25, 50, 75, 100])
    expect(marcasEixo(0, 1000, 4)).toEqual([0, 250, 500, 750, 1000])
    expect(marcasEixo(0, 7, 4)).toEqual([0, 2, 4, 6])
    expect(marcasEixo(3, 3)).toEqual([3])
  })

  it('teto redondo começa em zero e cobre o máximo', () => {
    expect(tetoRedondo(0)).toBe(1)
    expect(tetoRedondo(100)).toBe(100)
    expect(tetoRedondo(7)).toBe(8)
    expect(tetoRedondo(1234)).toBeGreaterThanOrEqual(1234)
  })

  it('coluna com ponta arredondada; altura quase zero não desenha', () => {
    expect(caminhoColuna(10, 20, 100, 40)).toBe('M10,100V44Q10,40 14,40H26Q30,40 30,44V100Z')
    expect(caminhoColuna(10, 20, 100, 160)).toBe('M10,100V156Q10,160 14,160H26Q30,160 30,156V100Z')
    expect(caminhoColuna(0, 10, 50, 50.2)).toBe('')
  })
})
