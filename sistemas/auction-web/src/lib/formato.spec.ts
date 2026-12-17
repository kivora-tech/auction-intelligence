import { describe, expect, it } from 'vitest'
import {
  area,
  contagemCompacta,
  data,
  dataCurta,
  dataHora,
  diaDaSemana,
  diasAte,
  dinheiroParaTexto,
  duracao,
  hora,
  mascaraDinheiro,
  numero,
  numeroParaTexto,
  paraData,
  plural,
  porcentagem,
  reais,
  reaisCompacto,
  relativo,
  textoParaNumero,
  TRACO,
} from './formato'

// o Intl separa "R$" do número com espaço que não quebra
const esp = ' '

describe('números no formato brasileiro', () => {
  it('ausente vira traço, nunca "null" nem "NaN"', () => {
    for (const f of [numero, reais, reaisCompacto, contagemCompacta, porcentagem, area, duracao])
      for (const v of [null, undefined, Number.NaN]) expect(f(v)).toBe(TRACO)
  })

  it('milhar com ponto, decimal com vírgula', () => {
    expect(numero(1234567)).toBe('1.234.567')
    expect(numero(1234.5, 2)).toBe('1.234,50')
    expect(reais(1234567)).toBe(`R$${esp}1.234.567`)
    expect(reais(1234567, 2)).toBe(`R$${esp}1.234.567,00`)
    expect(porcentagem(42.345)).toBe('42,3%')
    expect(porcentagem(40)).toBe('40%')
    expect(area(1234.5)).toBe('1.234,5 m²')
  })

  it('valores compactos para eixos e resumos', () => {
    expect(reaisCompacto(1_250_000)).toBe('R$ 1,3 mi')
    expect(reaisCompacto(350_400)).toBe('R$ 350 mil')
    expect(reaisCompacto(950)).toBe('R$ 950')
    expect(reaisCompacto(-2_000_000_000)).toBe('−R$ 2 bi')
    expect(contagemCompacta(9876)).toBe('9.876')
    expect(contagemCompacta(12_345)).toBe('12,3 mil')
    expect(contagemCompacta(2_500_000)).toBe('2,5 mi')
  })

  it('plural e duração', () => {
    expect(plural(1, 'imóvel', 'imóveis')).toBe('1 imóvel')
    expect(plural(1200, 'imóvel', 'imóveis')).toBe('1.200 imóveis')
    expect(duracao(45)).toBe('45 s')
    expect(duracao(724)).toBe('12 min 4 s')
    expect(duracao(600)).toBe('10 min')
    expect(duracao(3780)).toBe('1 h 3 min')
    expect(duracao(7200)).toBe('2 h')
    expect(duracao(-5)).toBe('0 s')
  })
})

describe('datas da API (hora local, sem fuso)', () => {
  it('lê data sem hora no dia certo (não em UTC)', () => {
    const d = paraData('2026-12-11')!
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 11, 0])
    expect(paraData('texto')).toBeNull()
    expect(paraData(null)).toBeNull()
  })

  it('escreve no formato brasileiro', () => {
    expect(data('2026-12-11T10:30:05')).toBe('11/12/2026')
    expect(dataCurta('2026-12-11')).toBe('11/12')
    expect(hora('2026-12-11T10:30:05')).toBe('10:30')
    expect(hora('2026-12-11T10:30:05', true)).toBe('10:30:05')
    expect(dataHora('2026-12-11T10:30')).toBe('11/12/2026 10:30')
    // praça sem hora mostra só a data
    expect(dataHora('2026-12-11')).toBe('11/12/2026')
    expect(diaDaSemana('2026-12-11')).toBe('sex, 11/12')
    expect(data(undefined)).toBe(TRACO)
  })

  it('dias de calendário e tempo relativo', () => {
    const agora = new Date(2026, 11, 13, 10, 0, 0)
    expect(diasAte('2026-12-16T09:00', agora)).toBe(3)
    expect(diasAte('2026-12-12T23:59', agora)).toBe(-1)
    expect(relativo('2026-12-13T09:59:40', agora)).toBe('agora')
    expect(relativo('2026-12-13T09:57', agora)).toBe('há 3 min')
    expect(relativo('2026-12-13T08:00', agora)).toBe('há 2 h')
    expect(relativo('2026-12-12T08:00', agora)).toBe('ontem')
    expect(relativo('2026-12-09T10:00', agora)).toBe('há 4 dias')
    expect(relativo('2026-12-14T18:00', agora)).toBe('amanhã')
    expect(relativo('2026-12-16T10:00', agora)).toBe('em 3 dias')
    expect(relativo('2027-06-01T10:00', agora)).toBe('em 01/06/2027')
  })
})

describe('campos de número digitados', () => {
  it('aceita o formato brasileiro e o de ponto', () => {
    expect(textoParaNumero('1.234,56')).toBe(1234.56)
    expect(textoParaNumero('12,5')).toBe(12.5)
    expect(textoParaNumero('1234.5')).toBe(1234.5)
    expect(textoParaNumero('1.234')).toBe(1234)
    expect(textoParaNumero('R$ 250.000')).toBe(250000)
    expect(textoParaNumero('30 %')).toBe(30)
    expect(textoParaNumero('  ')).toBeNull()
    expect(textoParaNumero('abc')).toBeNaN()
  })

  it('volta ao campo no formato brasileiro', () => {
    expect(numeroParaTexto(1234.5)).toBe('1.234,5')
    expect(numeroParaTexto(0.125, 2)).toBe('0,13')
    expect(numeroParaTexto(null)).toBe('')
  })
})

describe('campo de dinheiro (dígitos entram pela direita)', () => {
  /** Digita tecla por tecla, como no campo; Backspace apaga o último caractere. */
  const digitar = (teclas: string[], casas: 0 | 2, inicio = '') =>
    teclas.reduce((texto, t) => mascaraDinheiro(t === '⌫' ? texto.slice(0, -1) : texto + t, casas, texto), inicio)

  it('com centavos, cada dígito empurra os outros para a esquerda', () => {
    expect(digitar(['2'], 2)).toBe('0,02')
    expect(digitar(['2', '0'], 2)).toBe('0,20')
    expect(digitar(['2', '0', '0'], 2)).toBe('2,00')
    expect(digitar([...'2000000'], 2)).toBe('20.000,00')
    expect(digitar([...'123456789'], 2)).toBe('1.234.567,89')
  })

  it('sem centavos, separa o milhar enquanto digita', () => {
    expect(digitar(['2'], 0)).toBe('2')
    expect(digitar([...'2500'], 0)).toBe('2.500')
    expect(digitar([...'250000'], 0)).toBe('250.000')
    expect(digitar([...'1500000'], 0)).toBe('1.500.000')
  })

  it('apagar tira o último dígito; apagar tudo deixa vazio, nunca zero', () => {
    expect(digitar(['⌫'], 2, '20.000,00')).toBe('2.000,00')
    expect(digitar(['⌫', '⌫', '⌫'], 2, '0,25')).toBe('')
    expect(digitar(['⌫'], 0, '250.000')).toBe('25.000')
    expect(digitar(['⌫'], 0, '7')).toBe('')
  })

  it('zero é um valor: digitar 0 mostra zero', () => {
    expect(digitar(['0'], 2)).toBe('0,00')
    expect(digitar(['0', '0'], 2)).toBe('0,00')
    expect(digitar(['0'], 0)).toBe('0')
  })

  it('ignora o que não é dígito e para em 13 dígitos', () => {
    expect(mascaraDinheiro('R$ 1a2', 2)).toBe('0,12')
    expect(mascaraDinheiro('-35', 0)).toBe('35')
    expect(mascaraDinheiro('9'.repeat(15), 2)).toBe('99.999.999.999,99')
  })

  it('o texto da máscara volta ao número certo', () => {
    expect(textoParaNumero(digitar([...'123456'], 2))).toBe(1234.56)
    expect(textoParaNumero(digitar([...'5'], 2))).toBe(0.05)
    expect(textoParaNumero(digitar([...'250000'], 0))).toBe(250000)
    expect(textoParaNumero(digitar(['0'], 2))).toBe(0)
  })

  it('valor guardado aparece com as casas completas, para a máscara continuar dele', () => {
    expect(dinheiroParaTexto(1500, 2)).toBe('1.500,00')
    expect(dinheiroParaTexto(150432.17, 2)).toBe('150.432,17')
    expect(dinheiroParaTexto(1234.567, 2)).toBe('1.234,57')
    expect(dinheiroParaTexto(250000, 0)).toBe('250.000')
    expect(dinheiroParaTexto(null, 2)).toBe('')
    expect(digitar(['5'], 2, dinheiroParaTexto(1500, 2))).toBe('15.000,05')
  })
})
