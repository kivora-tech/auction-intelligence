import { describe, expect, it } from 'vitest'
import { resumo } from './resumo'

describe('resumo da pílula de filtro', () => {
  it('nada marcado: sem resumo; um: o nome; vários: quantos', () => {
    const rotulo = (v: string) => v.toUpperCase()
    expect(resumo([], rotulo)).toBeUndefined()
    expect(resumo(['sp'], rotulo)).toBe('SP')
    expect(resumo(['sp', 'mg', 'rj'], rotulo)).toBe('3')
  })
})
