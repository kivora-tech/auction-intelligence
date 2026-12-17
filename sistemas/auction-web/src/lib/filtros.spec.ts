import { describe, expect, it } from 'vitest'
import {
  contarFiltros,
  escreverFiltros,
  lerFiltros,
  linkTriagem,
  paraConsulta,
  paraOpcoes,
  POR_PAGINA,
  semFiltros,
} from './filtros'

const ler = (q: string) => lerFiltros(new URLSearchParams(q))

describe('filtros da triagem no endereço da página', () => {
  it('sem nada: fila, maior desconto, página 1', () => {
    const f = ler('')
    expect(f).toMatchObject({ estagio: 'identificado', ordem: null, pagina: 1, busca: '', fontes: [] })
    expect(paraConsulta(f)).toEqual({ estagio: 'identificado', ordem: 'desconto', limite: POR_PAGINA, deslocamento: 0 })
    expect(escreverFiltros(f).toString()).toBe('')
  })

  it('lê e limpa: UF em maiúscula, ocupação conhecida, número inválido some', () => {
    const f = ler(
      'estagio=analisar&ufs=sp,mg,xyz&ocupacao=ocupado,talvez&desconto_min=30&preco_max=abc&financiamento=1&pagina=3&ordem=nada',
    )
    expect(f).toMatchObject({
      estagio: 'analisar',
      ufs: ['SP', 'MG'],
      ocupacao: ['ocupado'],
      desconto_min: 30,
      preco_max: null,
      financiamento: true,
      pagina: 3,
      ordem: null,
    })
    expect(ler('estagio=inventado').estagio).toBe('identificado')
    expect(ler('pagina=-4').pagina).toBe(1)
  })

  it('ida e volta: o endereço guarda só o que difere do padrão', () => {
    const q = 'estagio=depois&busca=rua+x&fontes=caixa%2Czuk&preco_min=100000&fgts=1&ordem=preco&pagina=2'
    const f = ler(q)
    expect(lerFiltros(escreverFiltros(f))).toEqual(f)
    // a ordem padrão da aba não vai para o endereço
    expect(escreverFiltros({ ...f, ordem: 'entrada' }).has('ordem')).toBe(false)
  })

  it('consulta à API: página vira deslocamento; "a confirmar" só com filtro de pagamento', () => {
    const f = ler('pagina=3&pagamento_a_confirmar=1&cidades=Campinas')
    expect(paraConsulta(f)).toMatchObject({ deslocamento: 2 * POR_PAGINA, cidades: 'Campinas' })
    expect(paraConsulta(f)).not.toHaveProperty('pagamento_a_confirmar')
    expect(paraConsulta({ ...f, parcelamento: true })).toMatchObject({ parcelamento: 1, pagamento_a_confirmar: 1 })
    // as contagens de cada opção não levam ordem nem página
    const o = paraOpcoes(f)
    expect(o).not.toHaveProperty('ordem')
    expect(o).not.toHaveProperty('limite')
    expect(o).not.toHaveProperty('deslocamento')
  })

  it('conta um por controle e limpa tudo menos o estágio', () => {
    const f = ler('estagio=analisar&fontes=caixa&preco_min=1&preco_max=2&area_min=50&pagamento_a_confirmar=1&busca=x')
    // fontes, faixa de preço, faixa de área; "a confirmar" sem filtro de pagamento não conta
    expect(contarFiltros(f)).toBe(3)
    expect(contarFiltros({ ...f, financiamento: true })).toBe(5)
    const limpo = semFiltros(f)
    expect(contarFiltros(limpo)).toBe(0)
    expect(limpo).toMatchObject({ estagio: 'analisar', busca: '', pagina: 1 })
  })

  it('link do painel para a triagem já filtrada', () => {
    expect(linkTriagem({})).toBe('/triagem')
    expect(linkTriagem({ financiamento: true })).toBe('/triagem?financiamento=1')
    expect(linkTriagem({ ordem: 'leilao' })).toBe('/triagem?ordem=leilao')
  })
})
