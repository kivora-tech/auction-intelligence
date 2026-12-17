import type { PropertyListItem, Stage } from '@auction/shared'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, CalendarClock, Copy, Gavel, LogOut } from 'lucide-react'
import type { KeyboardEvent, MouseEvent, Ref } from 'react'
import { Link } from 'react-router-dom'
import { area, data, dataHora, porcentagem, reais, TRACO } from '../lib/formato'
import { comArtigo, fonteNoInicio, useNomeFonte } from '../lib/fontes'
import { descontoDaFonte, diasParaPraca, ehVendaDireta, enderecoOuBairro, nivelDesconto, nomeProprio, numeroNaFonte, rotuloPreco, textoDias, urgenciaPraca } from '../lib/imovel'
import { categoria, estagio, MOTIVO_REPETIDO } from '../lib/rotulos'
import { cx } from '../lib/uteis'
import { Chip, ChipOcupacao, ChipsAlerta, ChipsPagamento, ChipsRisco, SeloEstagio, TipoIcone } from './Chips'
import { Dica } from './Dica'
import { FonteMarca } from './Fontes'
import { ReguaDesconto } from './Numeros'

/** Botões de triagem de um card: todos os estágios menos o atual, o "Analisar" com o selo. */
function acoesDe(atual: Stage): Stage[] {
  const ordem: Stage[] = ['identificado', 'descartado', 'depois', 'analisar']
  return ordem.filter((e) => e !== atual)
}

const CLASSE_ACAO: Record<Stage, string> = {
  identificado: 'botao botao--texto',
  descartado: 'botao botao--perigo',
  depois: 'botao botao--secundario',
  analisar: 'botao botao--primario',
}

export function CardImovel({
  item,
  linkFicha,
  estadoLink,
  carimbo,
  aoTriar,
  aoAbrir,
  registrar,
  agora,
  indice,
  podeClicar,
  mostrarEstagio = false,
  ref,
}: {
  item: PropertyListItem
  linkFicha: string
  estadoLink?: unknown
  carimbo?: Stage | null
  aoTriar: (para: Stage) => void
  aoAbrir: () => void
  registrar?: (el: HTMLElement | null) => void
  agora: Date
  indice: number
  podeClicar?: () => boolean
  mostrarEstagio?: boolean
  /** Ref do AnimatePresence (modo popLayout mede o card que sai). */
  ref?: Ref<HTMLElement>
}) {
  const nomeFonte = useNomeFonte()
  const nivel = nivelDesconto(item.desconto_pct)
  const daFonte = descontoDaFonte(item)
  const dias = diasParaPraca(item, agora)
  const urgencia = urgenciaPraca(dias)
  const cidade = nomeProprio(item.cidade) || 'Cidade não informada'
  const outros = item.outros_anuncios ?? []
  const fonte = nomeFonte(item.fonte)
  const tipoDiferente = item.tipo && item.tipo.toLowerCase() !== categoria(item.categoria).toLowerCase()

  const clicar = (e: MouseEvent<HTMLElement>) => {
    // Clique num link, botão ou dica de dentro do card faz só o que ele faz.
    const interno = (e.target as HTMLElement).closest('a, button, input, select, textarea, [tabindex]')
    if (interno && interno !== e.currentTarget && e.currentTarget.contains(interno)) return
    if (podeClicar && !podeClicar()) return
    aoAbrir()
  }
  const tecla = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter' && e.target === e.currentTarget) {
      e.preventDefault()
      aoAbrir()
    }
  }

  const direta = ehVendaDireta(item.modalidade)
  const nf = numeroNaFonte(item.id_fonte)
  const guardar = (el: HTMLElement | null) => {
    registrar?.(el)
    if (typeof ref === 'function') ref(el)
    else if (ref) (ref as { current: HTMLElement | null }).current = el
  }

  const areaPrincipal = item.area_privativa ?? item.area_total
  const rotuloArea = item.area_privativa !== null ? 'Área privativa' : 'Área total'

  return (
    <motion.article
      layout="position"
      ref={guardar}
      tabIndex={0}
      className={cx('card', item.situacao === 'saiu_da_lista' && 'card--saiu', carimbo && 'card--carimbado')}
      data-desconto={nivel}
      aria-label={`${categoria(item.categoria)} em ${cidade}${item.bairro ? `, ${nomeProprio(item.bairro)}` : ''}, ${item.preco !== null ? reais(item.preco) : 'preço não informado'}`}
      onClick={clicar}
      onKeyDown={tecla}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: Math.min(indice, 8) * 0.025 } }}
      exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.15, ease: [0.4, 0, 1, 1] } }}
    >
      <div className="card__principal">
        <div className="card__topo">
          <TipoIcone categoria={item.categoria} />
          <div className="card__onde">
            <div className="card__categoria">
              {categoria(item.categoria)}
              {tipoDiferente && <span className="card__tipo"> · {item.tipo}</span>}
            </div>
            <h3 className="card__titulo">
              <Link to={linkFicha} state={estadoLink} className="card__link">
                {cidade}
              </Link>
              {item.bairro && <span className="card__bairro">{'\u00a0· '}{nomeProprio(item.bairro)}</span>}
              {item.uf && <span className="card__uf">{item.uf}</span>}
            </h3>
            <div className="card__endereco">{enderecoOuBairro(item)}</div>
          </div>
        </div>

        <dl className="card__fatos">
          <div>
            <dt>{rotuloArea}</dt>
            <dd className="num">{area(areaPrincipal)}</dd>
          </div>
          <div>
            <dt>Terreno</dt>
            <dd className="num">{area(item.area_terreno)}</dd>
          </div>
          <div>
            <dt>Modalidade</dt>
            <dd className="card__modalidade" title={item.modalidade ?? undefined}>
              {item.modalidade ?? TRACO}
            </dd>
          </div>
          <div className="card__praca">
            <dt>
              <Gavel size={12} strokeWidth={2.2} aria-hidden /> Próxima praça
            </dt>
            <dd>
              {item.leilao_encerrado ? (
                <span className="apagado">Leilão encerrado</span>
              ) : item.proxima_praca ? (
                <>
                  <span className="num">{dataHora(item.proxima_praca)}</span>
                  {item.proxima_praca_valor !== null && item.proxima_praca_valor !== item.preco && (
                    <span className="num apagado"> · {reais(item.proxima_praca_valor)}</span>
                  )}
                  {dias !== null && dias >= 0 && (
                    <Chip tom={urgencia === 'normal' ? 'neutro' : urgencia} icone={CalendarClock} className="card__dias">
                      {textoDias(dias)}
                    </Chip>
                  )}
                </>
              ) : direta ? (
                <span className="apagado">Venda direta: sem praça</span>
              ) : (
                <Chip tom="tracejado" titulo="A fonte não publicou a data na lista. Confira no edital.">
                  Data não informada
                </Chip>
              )}
            </dd>
          </div>
        </dl>

        <div className="card__chips">
          <ChipOcupacao estado={item.situacao_ocupacao ?? 'nao_informado'} />
          <ChipsPagamento item={item} />
          <ChipsRisco riscos={item.riscos ?? []} />
          <ChipsAlerta alertas={item.alertas} />
          {item.situacao === 'saiu_da_lista' && (
            <Chip tom="alerta" icone={LogOut} titulo={`A ${fonte} deixou de anunciar este imóvel na última coleta completa.`}>
              Saiu da lista da fonte
            </Chip>
          )}
          {item.repetido_motivo && (
            <Chip tom="neutro" icone={Copy} titulo="Mesmo imóvel de outro anúncio (aparece porque “mostrar repetidos” está ligado)">
              Repetido · {MOTIVO_REPETIDO[item.repetido_motivo] ?? item.repetido_motivo}
            </Chip>
          )}
          {mostrarEstagio && <SeloEstagio valor={item.estagio} />}
        </div>
      </div>

      <div className="card__lateral">
        <div className="card__fonte">
          <FonteMarca fonte={item.fonte} />
          <span className="card__id num">
            <span className="sr">Número na fonte: </span>nº {nf.numero}
          </span>
          {outros.length > 0 && (
            <Dica
              lado="baixo"
              texto={
                <>
                  Também anunciado em: {outros.map((o) => nomeFonte(o.fonte)).join(', ')}. Abra a ficha para ver os
                  outros anúncios.
                </>
              }
            >
              <span className="card__outros">+{outros.length} {outros.length === 1 ? 'portal' : 'portais'}</span>
            </Dica>
          )}
        </div>

        <div className="card__preco">
          <div className="card__preco-rotulo">{rotuloPreco(item.modalidade)}</div>
          {item.preco !== null ? (
            <div className="card__preco-valor num">{reais(item.preco)}</div>
          ) : (
            <div className="card__preco-valor card__preco-valor--vazio">
              <Chip tom="tracejado">não informado</Chip>
            </div>
          )}
          <div className="card__desconto">
            {item.desconto_pct !== null && item.desconto_pct > 0 ? (
              <>
                <span className={cx('card__desconto-valor num', daFonte ? 'card__desconto-valor--fonte' : `card__desconto-valor--n${nivel}`)}>
                  −{porcentagem(item.desconto_pct, 0)}
                </span>
                <ReguaDesconto desconto={item.desconto_pct} daFonte={daFonte} />
              </>
            ) : (
              <span className="apagado card__sem-desconto">
                {item.desconto_pct === null ? 'sem avaliação para calcular o desconto' : 'sem desconto sobre a avaliação'}
              </span>
            )}
          </div>
          <div className="card__avaliacao">
            {item.valor_avaliacao !== null ? (
              <>
                <span>Avaliação </span>
                <span className="num">{reais(item.valor_avaliacao)}</span>
                <Dica texto={`Avaliação informada ${comArtigo('por', fonte)}. Não é valor de mercado.`} />
              </>
            ) : daFonte ? (
              <>
                <span>
                  Desconto informado {comArtigo('por', fonte)} <span className="card__avaliacao-nota">(avaliação não publicada)</span>
                </span>
                <Dica texto={`${fonteNoInicio(fonte)} publica o desconto, mas não a avaliação sobre a qual ele é calculado.`} />
              </>
            ) : (
              <>
                <span>Avaliação não informada</span>
                <Dica texto={`${fonte} não publicou a avaliação deste imóvel; sem ela não há desconto para calcular.`} />
              </>
            )}
          </div>
        </div>

        <div className="card__acoes">
          {acoesDe(item.estagio).map((para) => {
            const info = estagio(para)
            const rotulo = para === 'identificado' ? 'Voltar à fila' : info.acao
            const botao = (
              <button
                key={para}
                type="button"
                className={cx(CLASSE_ACAO[para], 'botao--pequeno')}
                onClick={() => aoTriar(para)}
                aria-keyshortcuts={info.tecla ? info.tecla.toLowerCase() : undefined}
                disabled={Boolean(carimbo)}
              >
                {rotulo}
                {para === 'analisar' && <ArrowRight size={14} className="seta" aria-hidden />}
              </button>
            )
            if (!info.tecla) return botao
            return (
              <Dica
                key={para}
                envolve
                lado="baixo"
                className="card__dica-acao"
                texto={
                  <>
                    {rotulo}
                    <kbd>{info.tecla.toUpperCase()}</kbd>
                  </>
                }
              >
                {botao}
              </Dica>
            )
          })}
        </div>
        {item.primeira_vez && <div className="card__visto">Visto pela primeira vez em <span className="num">{data(item.primeira_vez)}</span></div>}
      </div>

      <AnimatePresence>
        {carimbo && (
          <motion.div
            className={`carimbo carimbo--${carimbo}`}
            aria-hidden
            initial={{ opacity: 0, scale: 1.3, rotate: -12 }}
            animate={{ opacity: 1, scale: 1, rotate: -6, transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] } }}
            exit={{ opacity: 0 }}
          >
            {estagio(carimbo).selo}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  )
}
