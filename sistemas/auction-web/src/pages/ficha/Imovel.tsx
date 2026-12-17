import type { AuctionRound, PropertyDetail } from '@auction/shared'
import { motion } from 'motion/react'
import { ChevronDown, FileText, Gavel, Lightbulb, Ruler, TrendingDown } from 'lucide-react'
import { useState } from 'react'
import { Chip, ChipsAlerta } from '../../components/Chips'
import { Dica } from '../../components/Dica'
import { Vazio } from '../../components/Estados'
import { DegrausPreco, type PontoPreco } from '../../components/graficos/Degraus'
import { ReguaDesconto } from '../../components/Numeros'
import { Fato, Secao } from '../../components/Pagina'
import { area, data, dataHora, diaDaSemana, diasAte, numero, paraData, porcentagem, reais } from '../../lib/formato'
import { comArtigo } from '../../lib/fontes'
import { descontoDaFonte, ehVendaDireta, nomeProprio, numeroNaFonte, preenchido, rotuloPreco, textoDias, urgenciaPraca } from '../../lib/imovel'
import { categoria } from '../../lib/rotulos'
import { cx } from '../../lib/uteis'

const CATEGORIA_FRASE: Record<string, { nome: string; feminino: boolean }> = {
  apartamento: { nome: 'apartamento', feminino: false },
  casa: { nome: 'casa', feminino: true },
  terreno: { nome: 'terreno', feminino: false },
  comercial: { nome: 'imóvel comercial', feminino: false },
  rural: { nome: 'imóvel rural', feminino: false },
  outros: { nome: 'imóvel', feminino: false },
}

/** "Judicial" -> "Leilão judicial"; o resto fica como a fonte escreveu. */
function modalidadeNaFrase(m: string): { texto: string; feminino: boolean } {
  const limpa = m.trim()
  if (/^(judicial|extrajudicial)$/i.test(limpa)) return { texto: `Leilão ${limpa.toLowerCase()}`, feminino: false }
  return { texto: limpa, feminino: /^(venda|licita)/i.test(limpa) }
}

/** "Leilão judicial de imóvel comercial (1.068 m²) em São Paulo, Barra Funda, anunciado pela Mega Leilões." (pelo Portal Zuk) */
function frase(im: PropertyDetail): string {
  const cat = CATEGORIA_FRASE[im.categoria ?? 'outros'] ?? CATEGORIA_FRASE.outros
  const a = im.area_privativa ?? im.area_total ?? im.area_terreno
  const modalidade = preenchido(im.modalidade)
  const mod = modalidade ? modalidadeNaFrase(modalidade) : null
  const inicio = mod ? `${mod.texto} de ${cat.nome}` : cat.nome[0].toUpperCase() + cat.nome.slice(1)
  const feminino = mod ? mod.feminino : cat.feminino
  const local = im.cidade ? ` em ${nomeProprio(im.cidade)}${im.bairro ? `, ${nomeProprio(im.bairro)}` : ''}` : ''
  return `${inicio}${a !== null ? ` (${area(a)})` : ''}${local}, ${feminino ? 'anunciada' : 'anunciado'} ${comArtigo('por', im.fonte_rotulo)}.`
}

/** Campo que a fonte não publicou: chip tracejado, nunca caixa vazia. */
function NaoInformado({ texto = 'não informado' }: { texto?: string }) {
  return <Chip tom="tracejado">{texto}</Chip>
}

/** Ocupado é risco central: chip âmbar com o caminho para a premissa de desocupação. */
function Ocupacao({ valor, aoSimular }: { valor: string | null | undefined; aoSimular?: () => void }) {
  if (!valor?.trim()) return <NaoInformado texto="não informada" />
  const ocupado = /ocupad/i.test(valor) && !/desocupad/i.test(valor)
  if (!ocupado) return <>{valor}</>
  return (
    <span className="ocupacao">
      <Chip tom="alerta">Ocupado — prever desocupação</Chip>
      {aoSimular && (
        <button type="button" className="botao botao--texto botao--pequeno" onClick={aoSimular}>
          Ajustar no simulador
        </button>
      )}
    </span>
  )
}

/** Valor numérico gravado no histórico como texto ("290000.0", "290.000,00"). */
function valorDoHistorico(texto: string | null): number | null {
  if (texto === null || texto.trim() === '') return null
  const direto = Number(texto)
  if (Number.isFinite(direto)) return direto
  const br = Number(texto.replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(br) ? br : null
}

/** Mudanças de preço registradas, em ordem, para o gráfico em degraus. */
function historicoDePreco(im: PropertyDetail): PontoPreco[] {
  const mudancas = im.historico
    .filter((h) => h.evento === 'alterado' && h.campo === 'preco')
    .sort((a, b) => a.quando.localeCompare(b.quando))
  if (!mudancas.length) return []
  const pontos: PontoPreco[] = []
  const inicial = valorDoHistorico(mudancas[0].valor_antigo)
  if (inicial !== null) pontos.push({ quando: im.primeira_vez, valor: inicial })
  for (const m of mudancas) {
    const v = valorDoHistorico(m.valor_novo)
    if (v !== null) pontos.push({ quando: m.quando, valor: v })
  }
  return pontos
}

export function Resumo({ im, aoSimular }: { im: PropertyDetail; aoSimular?: () => void }) {
  const precos = historicoDePreco(im)
  const primeiro = precos[0]?.valor
  const ultimo = precos[precos.length - 1]?.valor
  const direta = ehVendaDireta(im.modalidade)
  const daFonte = descontoDaFonte(im)
  const nf = numeroNaFonte(im.id_fonte)
  return (
    <Secao titulo="Resumo" icone={FileText} id="resumo" atraso={0}>
      <p className="ficha__frase">{frase(im)}</p>
      <div className="blocos-numero-caixa">
      <div className="blocos-numero">
        <div className="bloco-numero">
          <span className="rotulo">{rotuloPreco(im.modalidade)}</span>
          {im.preco !== null ? (
            <span className="bloco-numero__valor num">{reais(im.preco)}</span>
          ) : (
            <span className="bloco-numero__valor bloco-numero__valor--vazio">
              <NaoInformado />
            </span>
          )}
          <span className="bloco-numero__apoio">{direta ? 'preço pedido pela fonte' : 'ponto de partida do lance'}</span>
        </div>
        <div className="bloco-numero">
          <span className="rotulo">Avaliação da fonte</span>
          {im.valor_avaliacao !== null ? (
            <span className="bloco-numero__valor num">{reais(im.valor_avaliacao)}</span>
          ) : (
            <span className="bloco-numero__valor bloco-numero__valor--vazio">
              <NaoInformado texto={daFonte ? 'não publicada' : 'não informada'} />
            </span>
          )}
          <span className="bloco-numero__apoio bloco-numero__apoio--ressalva">
            {daFonte ? `${comArtigo('artigo', im.fonte_rotulo)} publica só o desconto` : 'não é valor de mercado'}
          </span>
        </div>
        <div className="bloco-numero">
          <span className="rotulo">{daFonte ? 'Desconto informado' : 'Desconto'}</span>
          {im.desconto_pct !== null && im.desconto_pct > 0 ? (
            <span className="bloco-numero__valor num">−{porcentagem(im.desconto_pct)}</span>
          ) : (
            <span className="bloco-numero__valor bloco-numero__valor--vazio">
              <NaoInformado texto={im.desconto_pct === null ? 'sem como calcular' : 'sem desconto'} />
            </span>
          )}
          <span className="bloco-numero__apoio">
            {im.desconto_pct !== null && im.desconto_pct > 0 ? (
              <ReguaDesconto desconto={im.desconto_pct} largura={110} daFonte={daFonte} />
            ) : (
              'sobre a avaliação da fonte'
            )}
          </span>
          {daFonte ? (
            <span className="bloco-numero__apoio">
              informado {comArtigo('por', im.fonte_rotulo)} (avaliação não publicada)
            </span>
          ) : (
            im.desconto_pct !== null && im.desconto_pct > 0 && <span className="bloco-numero__apoio">sobre a avaliação da fonte</span>
          )}
        </div>
        <div className="bloco-numero">
          <span className="rotulo">
            <Ruler size={12} aria-hidden /> Áreas
          </span>
          <dl className="areas">
            <div>
              <dt>Privativa</dt>
              <dd className="num">{im.area_privativa !== null ? area(im.area_privativa) : <NaoInformado texto="—" />}</dd>
            </div>
            <div>
              <dt>Terreno</dt>
              <dd className="num">{im.area_terreno !== null ? area(im.area_terreno) : <NaoInformado texto="—" />}</dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd className="num">{im.area_total !== null ? area(im.area_total) : <NaoInformado texto="—" />}</dd>
            </div>
          </dl>
        </div>
      </div>
      </div>

      {im.alertas.length > 0 && (
        <div className="ficha__alertas">
          <ChipsAlerta alertas={im.alertas} />
        </div>
      )}

      <dl className="fatos ficha__fatos">
        <Fato rotulo="Categoria">{categoria(im.categoria)}</Fato>
        <Fato rotulo="Tipo na fonte">{preenchido(im.tipo) ?? <NaoInformado />}</Fato>
        <Fato rotulo="Modalidade">{preenchido(im.modalidade) ?? <NaoInformado texto="não informada" />}</Fato>
        <Fato rotulo="Ocupação">
          <Ocupacao valor={preenchido(im.ocupacao) ?? im.leilao?.ocupacao} aoSimular={aoSimular} />
        </Fato>
        <Fato rotulo="Número na fonte">
          {nf.site ? (
            <>
              <span className="num">nº {nf.numero}</span> <span className="apagado">· {nf.site}</span>
            </>
          ) : (
            <span className="num">{nf.numero}</span>
          )}
        </Fato>
        <Fato rotulo="Visto pela primeira vez" mono>
          {data(im.primeira_vez)}
        </Fato>
        <Fato rotulo="Última coleta que viu" mono>
          {data(im.ultima_vez)}
        </Fato>
        {im.data_fonte && paraData(im.data_fonte) && (
          <Fato rotulo="Data na fonte" mono>
            {data(im.data_fonte)}
          </Fato>
        )}
      </dl>

      {im.modalidade_explicada && (
        <div className="hipotese ficha__hipotese">
          <div className="hipotese__rotulo">
            <Lightbulb size={12} aria-hidden /> Hipótese · o que essa modalidade costuma significar
          </div>
          <p>{im.modalidade_explicada}</p>
          <p className="hipotese__nota">Não é uma informação da fonte. Confirme no edital.</p>
        </div>
      )}

      {precos.length >= 2 ? (
        <div className="ficha__preco-historico">
          <div className="ficha__preco-titulo">
            <TrendingDown size={14} aria-hidden />
            <span>
              Preço: <span className="num">{reais(primeiro)}</span> → <span className="num">{reais(ultimo)}</span>
              {primeiro && ultimo !== undefined && primeiro !== ultimo && (
                <span className={cx('num', ultimo < primeiro ? 'texto-ok' : 'texto-erro')}>
                  {' '}
                  ({ultimo < primeiro ? '−' : '+'}
                  {porcentagem((Math.abs(primeiro - ultimo) / primeiro) * 100)})
                </span>
              )}{' '}
              em {precos.length - 1} {precos.length - 1 === 1 ? 'mudança' : 'mudanças'}
            </span>
          </div>
          <DegrausPreco pontos={precos} ate={im.ultima_vez} />
        </div>
      ) : (
        <p className="ficha__sem-mudanca">Preço sem mudanças desde {data(im.primeira_vez)}.</p>
      )}
    </Secao>
  )
}

// ---------------------------------------------------------------------------
// Leilão

function TrilhaPracas({ pracas, agora }: { pracas: AuctionRound[]; agora: Date }) {
  const ordenadas = [...pracas].sort((a, b) => a.numero - b.numero)
  const proxima = ordenadas.find((p) => {
    const d = paraData(p.data)
    return d !== null && d.getTime() >= agora.getTime()
  })
  // Onde fica o "Hoje": antes da primeira praça futura.
  const posHoje = proxima ? ordenadas.indexOf(proxima) : ordenadas.length
  return (
    <ol className="pracas">
      {ordenadas.map((p, i) => {
        const d = paraData(p.data)
        const passou = d !== null && d.getTime() < agora.getTime()
        const ehProxima = p === proxima
        const dias = diasAte(p.data, agora)
        const urg = urgenciaPraca(dias)
        return (
          <li key={p.numero} className="pracas__item">
            {i === posHoje && (
              <span className="pracas__hoje" aria-label="Hoje">
                <span className="pracas__losango" aria-hidden />
                Hoje
              </span>
            )}
            <div className={cx('praca', passou && 'praca--passou', ehProxima && 'praca--proxima')}>
              <span className="praca__numero">{p.numero}ª praça</span>
              <span className="praca__data num">{p.data ? dataHora(p.data) : 'Data não informada'}</span>
              {p.data && <span className="praca__dia">{diaDaSemana(p.data)}</span>}
              <span className="praca__valor num">{reais(p.valor)}</span>
              {passou && <span className="praca__estado">já passou</span>}
              {ehProxima && dias !== null && (
                <Chip tom={urg === 'normal' ? 'indigo' : urg} className="praca__chip">
                  {textoDias(dias)}
                </Chip>
              )}
            </div>
          </li>
        )
      })}
      {posHoje === ordenadas.length && ordenadas.length > 0 && (
        <li className="pracas__item">
          <span className="pracas__hoje">
            <span className="pracas__losango" aria-hidden />
            Hoje
          </span>
        </li>
      )}
    </ol>
  )
}

export function Leilao({ im, agora, aoSimular }: { im: PropertyDetail; agora: Date; aoSimular?: () => void }) {
  const l = im.leilao
  return (
    <Secao titulo="Leilão" icone={Gavel} id="leilao" atraso={1} apoio={`Dados como publicados ${comArtigo('por', im.fonte_rotulo)}. Confira no edital.`}>
      {!l && im.proxima_praca && im.pagina_caixa?.praca_da_pagina ? (
        <>
          <dl className="fatos fatos--lista ficha__leilao">
            <Fato rotulo={`Próxima data (${im.modalidade ?? 'modalidade não informada'})`}>
              <span className="num">{dataHora(im.proxima_praca)}</span>{' '}
              {(() => {
                const dias = diasAte(im.proxima_praca, agora)
                const urg = urgenciaPraca(dias)
                return dias !== null && dias >= 0 ? <Chip tom={urg === 'normal' ? 'indigo' : urg}>{textoDias(dias)}</Chip> : null
              })()}
            </Fato>
            <Fato rotulo="Lance mínimo" mono>
              {reais(im.preco)}
            </Fato>
          </dl>
          <p className="apagado ficha__sem-mudanca">
            Data lida na página do imóvel na Caixa em <span className="num">{dataHora(im.pagina_caixa.quando)}</span>. A lista da Caixa não
            publica a data; a lida entra no funil, no resumo do dia, na ficha do cliente e no texto do WhatsApp.
          </p>
        </>
      ) : !l ? (
        <Vazio compacto icone={Gavel} titulo="A fonte não publica dados de leilão para este imóvel">
          {preenchido(im.tipo_venda)
            ? `Tipo de venda informado: ${im.tipo_venda}.`
            : ehVendaDireta(im.modalidade)
              ? 'Venda direta: não há praças.'
              : 'Confira datas e condições no edital.'}
          {preenchido(im.comitente) && ` Vendedor: ${im.comitente}.`}
        </Vazio>
      ) : (
        <>
          {l.pracas.length > 0 ? (
            <TrilhaPracas pracas={l.pracas} agora={agora} />
          ) : ehVendaDireta(im.modalidade) ? (
            <p className="apagado ficha__sem-mudanca">Venda direta: não há praças. Vale o preço de venda pedido pela fonte.</p>
          ) : (
            <p className="apagado ficha__sem-mudanca">A fonte não publicou as datas das praças. Confira no edital.</p>
          )}
          <dl className="fatos fatos--lista ficha__leilao">
            <Fato rotulo="Tipo de venda">{preenchido(l.tipo_venda) ?? preenchido(im.tipo_venda) ?? <NaoInformado />}</Fato>
            {(l.leilao || l.lote) && (
              <Fato rotulo="Leilão / lote" mono>
                {[l.leilao, l.lote].filter(Boolean).join(' · ')}
              </Fato>
            )}
            <Fato rotulo="Leiloeiro">{preenchido(l.leiloeiro) ?? <NaoInformado />}</Fato>
            <Fato rotulo="Comitente (vendedor)">{preenchido(l.comitente) ?? preenchido(im.comitente) ?? <NaoInformado />}</Fato>
            <Fato rotulo="Ocupação">
              <Ocupacao valor={preenchido(l.ocupacao) ?? im.ocupacao} aoSimular={aoSimular} />
            </Fato>
            <Fato rotulo="Matrícula">
              {l.matricula ? (
                <>
                  <span className="num">{l.matricula}</span>
                  {l.cartorio && <span className="apagado ficha__cartorio"> · {l.cartorio}</span>}
                </>
              ) : (
                <NaoInformado texto="não informada" />
              )}
            </Fato>
            {l.processo && (
              <Fato rotulo="Processo" mono>
                {l.processo}
              </Fato>
            )}
            {l.vara && <Fato rotulo="Vara">{l.vara}</Fato>}
            <Fato rotulo="Comissão do leiloeiro">
              {l.comissao_pct !== null ? <span className="num">{porcentagem(l.comissao_pct, 2)}</span> : <NaoInformado texto="não informada" />}
            </Fato>
            {l.incremento !== null && (
              <Fato rotulo="Incremento mínimo" mono>
                {reais(l.incremento)}
              </Fato>
            )}
          </dl>
        </>
      )}
    </Secao>
  )
}

// ---------------------------------------------------------------------------
// Descrição

export function Descricao({ texto, fonte }: { texto: string; fonte: string }) {
  const [aberta, setAberta] = useState(false)
  const longa = texto.length > 700
  if (!texto.trim()) return null
  return (
    <Secao titulo="Descrição" icone={FileText} id="descricao" atraso={3} apoio={`Texto ${comArtigo('de', fonte)}, sem edição`}>
      <motion.div
        className={cx('ficha__descricao', longa && !aberta && 'ficha__descricao--curta')}
        initial={false}
        animate={{ height: longa && !aberta ? 168 : 'auto' }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      >
        {texto}
      </motion.div>
      {longa && (
        <button type="button" className="botao botao--texto botao--pequeno ficha__ler" onClick={() => setAberta((a) => !a)} aria-expanded={aberta}>
          {aberta ? 'Mostrar menos' : 'Ler a descrição inteira'}
          <ChevronDown size={14} aria-hidden style={{ transform: aberta ? 'rotate(180deg)' : undefined }} />
        </button>
      )}
      <p className="apagado ficha__nota">
        <Dica texto="A descrição é copiada da fonte como veio. Números nela não foram conferidos.">
          <span>Fato da fonte, não conferido</span>
        </Dica>
        {' · '}
        <span className="num">{numero(texto.length)}</span> caracteres
      </p>
    </Secao>
  )
}
