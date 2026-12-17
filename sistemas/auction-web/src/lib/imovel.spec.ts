import { describe, expect, it } from 'vitest'
import {
  descontoDaFonte,
  diasParaPraca,
  ehVendaDireta,
  enderecoOuBairro,
  nivelDesconto,
  nomeProprio,
  numeroNaFonte,
  preenchido,
  rotuloPreco,
  textoDias,
  urgenciaPraca,
} from './imovel'

describe('regras de exibição do imóvel', () => {
  it('nível de desconto da régua verde', () => {
    expect([null, -5, 0, 10, 20, 39.9, 40, 80].map(nivelDesconto)).toEqual([0, 0, 0, 1, 2, 2, 3, 3])
  })

  it('desconto publicado pela fonte sem a avaliação', () => {
    expect(descontoDaFonte({ desconto_pct: 30, valor_avaliacao: null })).toBe(true)
    expect(descontoDaFonte({ desconto_pct: 30, valor_avaliacao: 200000 })).toBe(false)
    expect(descontoDaFonte({ desconto_pct: 0, valor_avaliacao: null })).toBe(false)
  })

  it('praça: urgência e texto dos dias', () => {
    expect([null, 20, 10, 4, 3, 0, -2].map(urgenciaPraca)).toEqual([
      'normal',
      'normal',
      'alerta',
      'alerta',
      'erro',
      'erro',
      'erro',
    ])
    expect([null, 0, 1, -1, 5, -3].map(textoDias)).toEqual(['', 'hoje', 'amanhã', 'ontem', 'em 5 dias', 'há 3 dias'])
    expect(diasParaPraca({ proxima_praca: '2026-12-20T10:00' }, new Date(2026, 11, 13, 22, 0))).toBe(7)
    expect(diasParaPraca({ proxima_praca: null })).toBeNull()
  })

  it('nomes em caixa alta viram título; siglas e preposições ficam', () => {
    expect(nomeProprio('SÃO JOSÉ DOS CAMPOS')).toBe('São José dos Campos')
    expect(nomeProprio('EMBU-GUAÇU')).toBe('Embu-Guaçu')
    expect(nomeProprio('Rio de Janeiro')).toBe('Rio de Janeiro')
    expect(nomeProprio(null)).toBe('')
  })

  it('endereço, ou o bairro, ou a cidade; nunca vazio', () => {
    expect(enderecoOuBairro({ endereco: 'RUA DAS FLORES, 10', bairro: 'CENTRO', cidade: 'X' })).toBe('Rua das Flores, 10')
    expect(enderecoOuBairro({ endereco: '  ', bairro: 'JARDIM EXEMPLO', cidade: 'X' })).toBe('Jardim Exemplo')
    expect(enderecoOuBairro({ endereco: null, bairro: null, cidade: null })).toBe('Endereço não informado')
    expect(preenchido('  ')).toBeNull()
    expect(preenchido('x')).toBe('x')
  })

  it('venda direta mostra preço de venda; leilão, lance mínimo', () => {
    expect(ehVendaDireta('Venda Direta Online')).toBe(true)
    expect(ehVendaDireta('venda online')).toBe(true)
    expect(rotuloPreco('Leilão SFI - Edital Único')).toBe('Lance mínimo')
    expect(rotuloPreco(null)).toBe('Lance mínimo')
  })

  it('número na fonte separa o site do leiloeiro', () => {
    expect(numeroNaFonte('glleiloes.com.br:5080')).toEqual({ site: 'glleiloes.com.br', numero: '5080' })
    expect(numeroNaFonte('1234567890123')).toEqual({ site: null, numero: '1234567890123' })
  })
})
