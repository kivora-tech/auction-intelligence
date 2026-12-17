import type { GetPropertyOptionsResponse, OccupancyState, PropertyCategory } from '@auction/shared'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { contarFiltros, type ChaveLista, type FiltrosTriagem } from '../lib/filtros'
import { useNomeFonte } from '../lib/fontes'
import { numero, porcentagem, reaisCompacto } from '../lib/formato'
import { nomeProprio } from '../lib/imovel'
import { CATEGORIAS, OCUPACAO } from '../lib/rotulos'
import { cx } from '../lib/uteis'
import { FonteMarca } from './Fontes'
import { Suspenso } from './Suspenso'
import { PilulasPagamento } from './filtros/PilulasPagamento'
import { PainelFaixa } from './filtros/faixa'
import { type Mudar, type Opcao, ListaMarcar } from './filtros/listas'
import { resumo } from './filtros/resumo'

/** Um filtro da barra: vira pílula com painel no computador e seção da folha "Filtros" no celular. */
interface Filtro {
  id: string
  rotulo: string
  ativo: boolean
  resumo?: string
  largura: number
  alinhar?: 'inicio' | 'fim'
  painel: (fechar: () => void) => ReactNode
}

/** Seção recolhível da folha de filtros do celular (um painel por vez, sem empilhar camadas). */
function SecaoMovel({ f, aberta, alternar }: { f: Filtro; aberta: boolean; alternar: () => void }) {
  const id = `filtro-movel-${f.id}`
  return (
    <div className={cx('filtros-movel__secao', aberta && 'filtros-movel__secao--aberta')}>
      <button type="button" className="filtros-movel__cabeca" aria-expanded={aberta} aria-controls={id} onClick={alternar}>
        <span>{f.rotulo}</span>
        {f.resumo && <span className="pilula__resumo">{f.resumo}</span>}
        <ChevronDown size={16} aria-hidden className="filtros-movel__seta" />
      </button>
      {aberta && (
        <div id={id} className="filtros-movel__corpo">
          {f.painel(alternar)}
        </div>
      )}
    </div>
  )
}

export function BarraFiltros({
  filtros,
  opcoes,
  mudar,
  limpar,
  modo,
}: {
  filtros: FiltrosTriagem
  opcoes: GetPropertyOptionsResponse | undefined
  mudar: Mudar
  limpar: () => void
  /** "barra": pílulas (computador); "movel": botão "Filtros (n)" com a folha (celular). */
  modo: 'barra' | 'movel'
}) {
  const nomeFonte = useNomeFonte()
  const [aberta, setAberta] = useState<string | null>(null)
  const todos = contarFiltros(filtros)
  // "Limpar filtros" tira também a busca: o número conta tudo o que o botão tira.
  const limpaveis = todos + (filtros.busca ? 1 : 0)
  const rotuloLimpar = filtros.busca ? 'Limpar filtros e busca' : 'Limpar filtros'
  // As contagens das opções vêm do recorte atual: só vale avisar quando há outro filtro ligado.
  const noRecorte = todos > 0 || Boolean(filtros.busca)

  const lista = (chave: ChaveLista) => (v: string[]) => mudar({ [chave]: v } as Partial<FiltrosTriagem>)

  const fontes: Opcao[] = (opcoes?.fontes ?? []).map((f) => ({
    valor: f.valor,
    texto: f.rotulo,
    rotulo: <FonteMarca fonte={f.valor} rotulo={f.rotulo} />,
    n: f.n,
  }))
  const ufs: Opcao[] = (opcoes?.ufs ?? []).map((u) => ({ valor: u.valor, texto: u.valor, rotulo: u.valor, n: u.n }))
  const cidades: Opcao[] = (opcoes?.cidades ?? []).map((c) => ({ valor: c.valor, texto: c.valor, rotulo: nomeProprio(c.valor), n: c.n }))
  const categorias: Opcao[] = (opcoes?.categorias ?? []).map((c) => ({
    valor: c.valor,
    texto: CATEGORIAS[c.valor as PropertyCategory] ?? c.valor,
    rotulo: CATEGORIAS[c.valor as PropertyCategory] ?? c.valor,
    n: c.n,
  }))
  const modalidades: Opcao[] = (opcoes?.modalidades ?? []).map((m) => ({ valor: m.valor, texto: m.valor, rotulo: m.valor, n: m.n }))
  const ocupacoes: Opcao[] = (['desocupado', 'ocupado', 'nao_informado'] as OccupancyState[]).map((o) => ({
    valor: o,
    texto: OCUPACAO[o],
    rotulo: o === 'nao_informado' ? 'Não informada' : OCUPACAO[o],
    n: opcoes?.ocupacao?.[o],
  }))

  const faixaResumo = (min: number | null, max: number | null, fmt: (v: number) => string, zero: string) =>
    min !== null || max !== null ? `${min !== null ? fmt(min) : zero} – ${max !== null ? fmt(max) : 'sem teto'}` : undefined
  const m2 = (v: number) => `${numero(v)} m²`
  const mais = [filtros.sem_alertas, filtros.mostrar_repetidos, filtros.mostrar_leiloes_encerrados].filter(Boolean).length

  const itens: Filtro[] = [
    {
      id: 'fonte',
      rotulo: 'Fonte',
      ativo: filtros.fontes.length > 0,
      resumo: resumo(filtros.fontes, nomeFonte),
      largura: 300,
      painel: (fechar) => (
        <ListaMarcar titulo="Fontes" opcoes={fontes} marcados={filtros.fontes} aoMudar={lista('fontes')} fechar={fechar} contagemNoRecorte={noRecorte} />
      ),
    },
    {
      id: 'estado',
      rotulo: 'Estado',
      ativo: filtros.ufs.length > 0,
      resumo: resumo(filtros.ufs, (v) => v),
      largura: 240,
      painel: (fechar) => (
        <ListaMarcar titulo="Estados" opcoes={ufs} marcados={filtros.ufs} aoMudar={lista('ufs')} fechar={fechar} contagemNoRecorte={noRecorte} />
      ),
    },
    {
      id: 'cidade',
      rotulo: 'Cidade',
      ativo: filtros.cidades.length > 0,
      resumo: resumo(filtros.cidades, nomeProprio),
      largura: 320,
      painel: (fechar) => (
        <ListaMarcar
          titulo="Cidades"
          opcoes={cidades}
          marcados={filtros.cidades}
          aoMudar={lista('cidades')}
          comBusca
          fechar={fechar}
          contagemNoRecorte={noRecorte}
        />
      ),
    },
    {
      id: 'categoria',
      rotulo: 'Categoria',
      ativo: filtros.categorias.length > 0,
      resumo: resumo(filtros.categorias, (v) => CATEGORIAS[v as PropertyCategory] ?? v),
      largura: 280,
      painel: (fechar) => (
        <ListaMarcar
          titulo="Categorias"
          opcoes={categorias}
          marcados={filtros.categorias}
          aoMudar={lista('categorias')}
          fechar={fechar}
          contagemNoRecorte={noRecorte}
        />
      ),
    },
    {
      id: 'ocupacao',
      rotulo: 'Ocupação',
      ativo: filtros.ocupacao.length > 0,
      resumo: resumo(filtros.ocupacao, (v) => (v === 'nao_informado' ? 'Não informada' : (OCUPACAO[v as OccupancyState] ?? v))),
      largura: 300,
      painel: (fechar) => (
        <>
          <ListaMarcar
            titulo="Ocupação, segundo a fonte"
            opcoes={ocupacoes}
            marcados={filtros.ocupacao}
            aoMudar={lista('ocupacao')}
            fechar={fechar}
            contagemNoRecorte={noRecorte}
          />
          <p className="suspenso__nota suspenso__nota--pe">A Caixa não publica a ocupação na lista: os imóveis dela entram em “Não informada”.</p>
        </>
      ),
    },
    {
      id: 'modalidade',
      rotulo: 'Modalidade',
      ativo: filtros.modalidades.length > 0,
      resumo: resumo(filtros.modalidades, (v) => v),
      largura: 340,
      painel: (fechar) => (
        <ListaMarcar
          titulo="Modalidades"
          opcoes={modalidades}
          marcados={filtros.modalidades}
          aoMudar={lista('modalidades')}
          comBusca={modalidades.length > 8}
          fechar={fechar}
          contagemNoRecorte={noRecorte}
        />
      ),
    },
    {
      id: 'desconto',
      rotulo: 'Desconto',
      ativo: filtros.desconto_min !== null,
      resumo: filtros.desconto_min !== null ? `≥ ${porcentagem(filtros.desconto_min, 0)}` : undefined,
      largura: 300,
      painel: (fechar) => (
        <PainelFaixa
          titulo="Desconto mínimo"
          nota="Sobre a avaliação da fonte. Quando a fonte publica só o desconto, sem a avaliação, vale o desconto informado por ela."
          campos={[{ id: 'f-desconto', rotulo: 'Pelo menos', valor: filtros.desconto_min, sufixo: '%', casas: 1, exemplo: '30', maximo: 100 }]}
          atalhos={[20, 30, 40, 50].map((p) => ({ rotulo: `≥ ${p}%`, valores: [p] }))}
          aoAplicar={([v]) => mudar({ desconto_min: v })}
          fechar={fechar}
        />
      ),
    },
    {
      id: 'preco',
      rotulo: 'Preço',
      ativo: filtros.preco_min !== null || filtros.preco_max !== null,
      resumo: faixaResumo(filtros.preco_min, filtros.preco_max, reaisCompacto, 'R$ 0'),
      largura: 320,
      painel: (fechar) => (
        <PainelFaixa
          titulo="Faixa de preço (lance mínimo ou preço de venda)"
          campos={[
            { id: 'f-preco-min', rotulo: 'De', valor: filtros.preco_min, prefixo: 'R$', exemplo: '150.000' },
            { id: 'f-preco-max', rotulo: 'Até', valor: filtros.preco_max, prefixo: 'R$', exemplo: '500.000' },
          ]}
          atalhos={[
            { rotulo: 'Até 200 mil', valores: [null, 200_000] },
            { rotulo: 'Até 500 mil', valores: [null, 500_000] },
            { rotulo: 'Até 1 mi', valores: [null, 1_000_000] },
          ]}
          aoAplicar={([min, max]) => mudar({ preco_min: min, preco_max: max })}
          fechar={fechar}
        />
      ),
    },
    {
      id: 'area',
      rotulo: 'Área',
      ativo: filtros.area_min !== null || filtros.area_max !== null,
      resumo: faixaResumo(filtros.area_min, filtros.area_max, m2, '0 m²'),
      largura: 320,
      painel: (fechar) => (
        <>
          <PainelFaixa
            titulo="Área do imóvel (privativa; sem ela, a total)"
            campos={[
              { id: 'f-area-min', rotulo: 'De', valor: filtros.area_min, sufixo: 'm²', exemplo: '50' },
              { id: 'f-area-max', rotulo: 'Até', valor: filtros.area_max, sufixo: 'm²', exemplo: '250' },
            ]}
            atalhos={[
              { rotulo: 'Até 60 m²', valores: [null, 60] },
              { rotulo: '60 a 120 m²', valores: [60, 120] },
              { rotulo: 'Acima de 120 m²', valores: [120, null] },
            ]}
            aoAplicar={([min, max]) => mudar({ area_min: min, area_max: max })}
            fechar={fechar}
          />
          <p className="suspenso__nota suspenso__nota--pe">Com este filtro, imóveis sem área informada ficam de fora.</p>
        </>
      ),
    },
    {
      id: 'terreno',
      rotulo: 'Terreno',
      ativo: filtros.area_terreno_min !== null,
      resumo: filtros.area_terreno_min !== null ? `≥ ${m2(filtros.area_terreno_min)}` : undefined,
      largura: 280,
      painel: (fechar) => (
        <PainelFaixa
          titulo="Área de terreno mínima"
          campos={[{ id: 'f-terreno', rotulo: 'Pelo menos', valor: filtros.area_terreno_min, sufixo: 'm²', exemplo: '250' }]}
          atalhos={[125, 250, 500, 1000].map((m) => ({ rotulo: `≥ ${numero(m)} m²`, valores: [m] }))}
          aoAplicar={([v]) => mudar({ area_terreno_min: v })}
          fechar={fechar}
        />
      ),
    },
    {
      id: 'mais',
      rotulo: 'Mais',
      ativo: mais > 0,
      resumo: mais > 0 ? String(mais) : undefined,
      largura: 330,
      painel: (fechar) => (
        <>
          <div className="suspenso__titulo">Mais opções</div>
          <label className="marcar marcar--alto">
            <input type="checkbox" checked={filtros.sem_alertas} onChange={(e) => mudar({ sem_alertas: e.target.checked })} />
            <span>
              Sem alertas
              <span className="marcar__ajuda">Esconde imóveis sem área, sem preço ou com área suspeita.</span>
            </span>
          </label>
          <label className="marcar marcar--alto">
            <input type="checkbox" checked={filtros.mostrar_repetidos} onChange={(e) => mudar({ mostrar_repetidos: e.target.checked })} />
            <span>
              Mostrar repetidos
              <span className="marcar__ajuda">
                O mesmo imóvel em outro portal aparece uma vez só.
                {opcoes && ` Hoje: ${numero(opcoes.unicos.anuncios)} anúncios, ${numero(opcoes.unicos.unicos)} imóveis.`}
              </span>
            </span>
          </label>
          <label className="marcar marcar--alto">
            <input
              type="checkbox"
              checked={filtros.mostrar_leiloes_encerrados}
              onChange={(e) => mudar({ mostrar_leiloes_encerrados: e.target.checked })}
            />
            <span>
              Mostrar leilões encerrados
              <span className="marcar__ajuda">Inclui imóveis cuja última praça já passou.</span>
            </span>
          </label>
          <div className="suspenso__rodape suspenso__rodape--fim">
            <button type="button" className="botao botao--secundario botao--pequeno" onClick={fechar}>
              Pronto
            </button>
          </div>
        </>
      ),
    },
  ]

  if (modo === 'barra') {
    return (
      <div className="filtros" role="group" aria-label="Filtros">
        {itens.map((f) => (
          <Suspenso key={f.id} rotulo={f.rotulo} ativo={f.ativo} resumo={f.resumo} largura={f.largura} alinhar={f.alinhar}>
            {f.painel}
          </Suspenso>
        ))}
        {todos > 0 && (
          <button type="button" className="botao botao--texto botao--pequeno filtros__limpar" onClick={limpar}>
            {rotuloLimpar} <span className="num">({limpaveis})</span>
          </button>
        )}
      </div>
    )
  }

  // Celular: um botão "Filtros (n)" abre uma folha com todos os filtros, um aberto por vez.
  return (
      <div className="filtros-movel">
        <Suspenso
          estilo="botao"
          rotulo="Filtros"
          resumo={todos > 0 ? String(todos) : undefined}
          ativo={todos > 0}
          icone={<SlidersHorizontal size={15} aria-hidden />}
          rotuloPainel="Filtros da triagem"
          largura={360}
        >
          {(fechar) => (
            <div className="filtros-movel__folha">
              <div className="suspenso__titulo">
                Filtros
                {todos > 0 && <span className="num">{todos} ligados</span>}
              </div>
              <PilulasPagamento filtros={filtros} opcoes={opcoes} mudar={mudar} />
              {itens.map((f) => (
                <SecaoMovel key={f.id} f={f} aberta={aberta === f.id} alternar={() => setAberta((a) => (a === f.id ? null : f.id))} />
              ))}
              <div className="suspenso__rodape">
                <button type="button" className="botao botao--texto botao--pequeno" onClick={limpar} disabled={todos === 0}>
                  {rotuloLimpar}
                </button>
                <button type="button" className="botao botao--primario botao--pequeno" onClick={fechar}>
                  Ver os imóveis
                </button>
              </div>
            </div>
          )}
        </Suspenso>
      </div>
  )
}
