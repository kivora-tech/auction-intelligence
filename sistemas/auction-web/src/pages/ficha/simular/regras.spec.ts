import type { AssumptionDefinition, GetPropertySimulationResponse } from '@auction/shared'
import { describe, expect, it } from 'vitest'
import { ErroDaApi } from '../../../api/cliente'
import { errosPorCampo, formaDoCampo, igual, iniciais, semChave } from './regras'

describe('Simular: regras do formulário', () => {
  it('cada unidade tem a sua forma de campo', () => {
    expect(formaDoCampo('R$')).toEqual({ prefixo: 'R$', casas: 2 })
    expect(formaDoCampo('R$/mês')).toEqual({ prefixo: 'R$', sufixo: '/mês', casas: 2 })
    expect(formaDoCampo('meses')).toEqual({ sufixo: 'meses', casas: 0 })
    expect(formaDoCampo('vezes')).toEqual({ sufixo: 'vezes', casas: 2 })
  })

  it('premissas iniciais: o padrão com a simulação salva por cima', () => {
    const s = {
      padrao: { lance: 100000, itbi_pct: 3 },
      salva: { premissas: { lance: 120000 } },
    } as unknown as GetPropertySimulationResponse
    expect(iniciais(s)).toEqual({ lance: 120000, itbi_pct: 3 })
    expect(iniciais({ ...s, salva: null } as unknown as GetPropertySimulationResponse)).toEqual({
      lance: 100000,
      itbi_pct: 3,
    })
    expect(igual(iniciais(s), { lance: 120000, itbi_pct: 3 } as never)).toBe(true)
    expect(semChave({ a: 1, b: 2 }, 'a')).toEqual({ b: 2 })
  })

  it('erro de validação da API vai para o campo certo; o resto fica no aviso geral', () => {
    const defs = [
      { chave: 'lance', rotulo: 'Lance / preço de compra' },
      { chave: 'itbi_pct', rotulo: 'ITBI' },
    ] as AssumptionDefinition[]
    const erro = new ErroDaApi(400, ['Lance / preço de compra: informe um valor', 'ITBI:', 'premissa desconhecida: x'])
    expect(errosPorCampo(erro, defs)).toEqual({
      campos: { lance: 'Informe um valor', itbi_pct: 'Confira este valor' },
      resto: ['premissa desconhecida: x'],
    })
    // erro do servidor ou que não é da API: nada vai para os campos
    expect(errosPorCampo(new ErroDaApi(500, ['falhou']), defs)).toEqual({ campos: {}, resto: [] })
    expect(errosPorCampo(new Error('x'), defs)).toEqual({ campos: {}, resto: [] })
  })
})
