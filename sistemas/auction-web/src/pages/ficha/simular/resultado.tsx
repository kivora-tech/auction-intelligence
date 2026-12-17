/**
 * Simular: o resultado (lucro, para onde vai o dinheiro da venda, régua do lance, financiamento e
 * retorno no tempo).
 */
import type { PropertyDetail, SimulationAssumptions, SimulationResult } from '@auction/shared'
import { ChevronDown, TriangleExclamationPoint } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { Vazio } from '../../../components/Estados'
import { NumeroAnimado } from '../../../components/Numeros'
import { CurvaRetorno } from '../../../components/graficos/Curva'
import { BarraEmpilhada, type Segmento } from '../../../components/graficos/Empilhada'
import { numero, porcentagem, reais } from '../../../lib/formato'
import { cx } from '../../../lib/uteis'

// ---------------------------------------------------------------------------
// Resultado

function ReguaLance({ minimo, lance, maximo }: { minimo: number | null; lance: number | null; maximo: number | null }) {
  const valores = [minimo, lance, maximo].filter((v): v is number => v !== null && v > 0)
  if (valores.length < 2 || maximo === null) return null
  const ini = Math.min(...valores) * 0.92
  const fim = Math.max(...valores) * 1.06
  const pos = (v: number) => `${((v - ini) / (fim - ini)) * 100}%`
  const bate = lance !== null && lance <= maximo
  return (
    <div className="regua-lance" aria-label="Régua de lances: mínimo da fonte, seu lance e o máximo para a meta">
      <div className="regua-lance__trilho">
        {minimo !== null && maximo > minimo && (
          <span className="regua-lance__zona" style={{ left: pos(minimo), width: `calc(${pos(maximo)} - ${pos(minimo)})` }} />
        )}
        {minimo !== null && (
          <span className="regua-lance__marca regua-lance__marca--minimo" style={{ left: pos(minimo) }}>
            <span className="regua-lance__texto">
              mínimo <span className="num">{reais(minimo)}</span>
            </span>
          </span>
        )}
        <span className="regua-lance__marca regua-lance__marca--maximo" style={{ left: pos(maximo) }}>
          <span className="regua-lance__texto">
            máximo <span className="num">{reais(maximo)}</span>
          </span>
        </span>
        {lance !== null && (
          <span className={cx('regua-lance__ponto', !bate && 'regua-lance__ponto--fora')} style={{ left: pos(lance) }} title={`Seu lance: ${reais(lance)}`} />
        )}
      </div>
      <p className="regua-lance__legenda">
        {bate ? 'Seu lance ainda atinge a meta de retorno.' : 'Com esse lance, a meta de retorno não é atingida.'} A faixa verde são os lances que
        atingem a meta.
      </p>
    </div>
  )
}

function segmentosVenda(r: SimulationResult): { segmentos: Segmento[]; fecha: boolean } {
  const v = r.venda
  if (!v) return { segmentos: [], fecha: false }
  // `etapas.compra` já inclui as taxas: o que sai no lance (ou na entrada) é a diferença.
  const vista = r.premissas.modalidade_compra === 'vista'
  const segmentos: Segmento[] = [
    { chave: 'compra', rotulo: vista ? 'Lance' : 'Entrada', valor: r.etapas.compra - r.etapas.taxas_compra, cor: 'var(--indigo)' },
    { chave: 'taxas', rotulo: 'Taxas da compra', valor: r.etapas.taxas_compra, cor: '#7d84ad' },
    { chave: 'custos', rotulo: vista ? 'Custos até vender' : 'Custos e parcelas', valor: r.etapas.ate_vender, cor: 'var(--bronze)' },
  ]
  if (v.saldo_devedor_na_venda > 0)
    segmentos.push({ chave: 'saldo', rotulo: 'Saldo devedor', valor: v.saldo_devedor_na_venda, cor: '#5b6170' })
  segmentos.push(
    { chave: 'corretagem', rotulo: 'Corretagem', valor: v.corretagem, cor: '#c2a789' },
    { chave: 'ir', rotulo: 'Imposto', valor: v.ir, cor: 'var(--tinta-neutra)' },
  )
  if (v.lucro > 0) segmentos.push({ chave: 'lucro', rotulo: 'Lucro', valor: v.lucro, cor: 'var(--verde)' })
  const soma = segmentos.reduce((t, s) => t + Math.max(0, s.valor), 0)
  return { segmentos, fecha: v.valor_venda > 0 && Math.abs(soma - v.valor_venda) / v.valor_venda < 0.01 }
}

function Financiamento({ f }: { f: NonNullable<SimulationResult['financiamento']> }) {
  const [aberta, setAberta] = useState(false)
  return (
    <div className="sim-bloco">
      <div className="sim-bloco__titulo">Financiamento</div>
      <dl className="sim-financ">
        <div>
          <dt>Entrada</dt>
          <dd className="num">{reais(f.valor_entrada)}</dd>
        </div>
        <div>
          <dt>Financiado</dt>
          <dd className="num">{reais(f.valor_financiado)}</dd>
        </div>
        <div>
          <dt>1ª parcela</dt>
          <dd className="num">{reais(f.parcela_1, 2)}</dd>
        </div>
        <div>
          <dt>Última parcela</dt>
          <dd className="num">{reais(f.parcela_ultima, 2)}</dd>
        </div>
      </dl>
      {f.tabela.length > 0 && (
        <>
          <button type="button" className="botao botao--texto botao--pequeno" aria-expanded={aberta} onClick={() => setAberta((a) => !a)}>
            {aberta ? 'Esconder' : 'Ver'} a tabela de amortização ({numero(f.tabela.length)} meses)
            <ChevronDown size={14} aria-hidden style={{ transform: aberta ? 'rotate(180deg)' : undefined, transition: 'transform 200ms' }} />
          </button>
          <AnimatePresence initial={false}>
            {aberta && (
              <motion.div
                className="sim-tabela"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className="sim-tabela__rolagem">
                  <table className="tabela">
                    <thead>
                      <tr>
                        <th>Mês</th>
                        <th className="direita">Parcela</th>
                        <th className="direita">Juros</th>
                        <th className="direita">Amortização</th>
                        <th className="direita">Correção</th>
                        <th className="direita">Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {f.tabela.map((l) => (
                        <tr key={l.mes}>
                          <td className="num">{l.mes}</td>
                          <td className="num direita">{reais(l.parcela, 2)}</td>
                          <td className="num direita">{reais(l.juros, 2)}</td>
                          <td className="num direita">{reais(l.amortizacao, 2)}</td>
                          <td className="num direita">{reais(l.correcao, 2)}</td>
                          <td className="num direita">{reais(l.saldo, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </div>
  )
}

export function Resultado({
  r,
  im,
  premissas,
}: {
  r: SimulationResult
  im: PropertyDetail
  premissas: SimulationAssumptions
}) {
  const [aba, setAba] = useState<'lucro' | 'tempo'>('lucro')
  const v = r.venda
  const { segmentos, fecha } = segmentosVenda(r)
  const meta = premissas.meta_roi_pct ?? null
  return (
    <div className="resultado">
      <div className="sub-abas" role="tablist" aria-label="Visão do resultado">
        {(
          [
            ['lucro', 'Lucro líquido'],
            ['tempo', 'Retorno no tempo'],
          ] as const
        ).map(([id, rotulo]) => (
          <button key={id} type="button" role="tab" aria-selected={aba === id} className="sub-aba" onClick={() => setAba(id)}>
            {rotulo}
            {aba === id && <motion.span layoutId="sub-aba-sim" className="sub-aba__fundo" transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }} />}
          </button>
        ))}
      </div>

      {aba === 'lucro' ? (
        <>
          {!v && (
            <div className="ressalva ressalva--suave" role="note">
              <TriangleExclamationPoint size={16} aria-hidden />
              <div>
                <strong>Falta o valor de venda estimado.</strong> Sem ele não dá para calcular lucro, retorno e TIR. A avaliação da fonte
                não é valor de mercado: use uma pesquisa de mercado.
              </div>
            </div>
          )}
          <div className="sim-numeros">
            <div className={cx('sim-numero sim-numero--grande', v && (v.lucro >= 0 ? 'sim-numero--ok' : 'sim-numero--erro'))}>
              <span className="rotulo">{v && v.lucro < 0 ? 'Prejuízo' : 'Lucro líquido'}</span>
              <NumeroAnimado className="sim-numero__valor" valor={v ? v.lucro : null} formatar={(x) => reais(x)} />
              <span className="sim-numero__apoio">depois de corretagem e imposto</span>
            </div>
            <div className="sim-numero">
              <span className="rotulo">Retorno (ROI)</span>
              <NumeroAnimado className="sim-numero__valor" valor={v?.roi_pct ?? null} formatar={(x) => porcentagem(x)} />
              <span className="sim-numero__apoio">sobre o investimento</span>
            </div>
            <div className="sim-numero">
              <span className="rotulo">TIR ao ano</span>
              <NumeroAnimado className="sim-numero__valor" valor={v?.tir_aa_pct ?? null} formatar={(x) => porcentagem(x)} />
              <span className="sim-numero__apoio">
                {v?.tir_mes_pct != null ? (
                  <>
                    <span className="num">{porcentagem(v.tir_mes_pct, 2)}</span> ao mês
                  </>
                ) : (
                  'taxa interna de retorno'
                )}
              </span>
            </div>
            <div className="sim-numero">
              <span className="rotulo">Investimento total</span>
              <NumeroAnimado className="sim-numero__valor" valor={r.investimento} formatar={(x) => reais(x)} />
              <span className="sim-numero__apoio">o que sai do bolso</span>
            </div>
          </div>

          {meta !== null && (
            <div className="sim-bloco sim-meta">
              <div className="sim-bloco__titulo">Lance máximo para {porcentagem(meta)} de retorno</div>
              {r.lance_maximo !== null ? (
                <>
                  <div className="sim-meta__valor">
                    <NumeroAnimado className="sim-meta__numero" valor={r.lance_maximo} formatar={(x) => reais(x)} />
                    {r.investimento_no_lance_maximo !== undefined && (
                      <span className="apagado">
                        investimento nesse lance: <span className="num">{reais(r.investimento_no_lance_maximo)}</span>
                      </span>
                    )}
                  </div>
                  <ReguaLance minimo={im.preco} lance={premissas.lance ?? null} maximo={r.lance_maximo} />
                </>
              ) : (
                <p className="apagado">Nem com lance zero a meta é atingida com essas premissas.</p>
              )}
            </div>
          )}

          {v && segmentos.length > 0 && (
            <div className="sim-bloco">
              <div className="sim-bloco__titulo">
                {fecha ? (
                  <>
                    Para onde vão os <span className="num">{reais(v.valor_venda)}</span> da venda
                  </>
                ) : (
                  'Composição do resultado'
                )}
              </div>
              <BarraEmpilhada segmentos={segmentos} rotuloAcessivel="Divisão do valor de venda entre lance, taxas, custos, corretagem, imposto e lucro" />
              {v.saldo_devedor_na_venda > 0 && (
                <p className="sim-nota">
                  Saldo devedor quitado na venda: <span className="num">{reais(v.saldo_devedor_na_venda)}</span>. Você recebe{' '}
                  <span className="num">{reais(v.recebe)}</span>.
                </p>
              )}
              {v.lucro < 0 && (
                <p className="sim-nota texto-erro">
                  A venda não cobre o investimento: faltam <span className="num">{reais(-v.lucro)}</span>.
                </p>
              )}
            </div>
          )}

          <div className="sim-bloco">
            <div className="sim-bloco__titulo">Custos</div>
            <table className="tabela tabela--compacta">
              <tbody>
                {r.custos.map((c) => (
                  <tr key={c.rotulo}>
                    <td>{c.rotulo}</td>
                    <td className="num direita">{reais(c.valor)}</td>
                  </tr>
                ))}
                <tr className="tabela__total">
                  <td>Investimento total</td>
                  <td className="num direita">{reais(r.investimento)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {r.financiamento && <Financiamento f={r.financiamento} />}
        </>
      ) : (
        <div className="sim-bloco">
          <div className="sim-bloco__titulo">Lucro conforme o mês da venda</div>
          {r.curva_prazo && r.curva_prazo.length >= 2 ? (
            <>
              <CurvaRetorno pontos={r.curva_prazo} prazo={premissas.prazo_meses ?? null} />
              {Math.max(...r.curva_prazo.map((p) => p.lucro)) - Math.min(...r.curva_prazo.map((p) => p.lucro)) < 1 ? (
                <p className="sim-nota">
                  Sem custo mensal, o lucro não muda com o prazo: a linha fica reta. O retorno ao ano (TIR) ainda cai quanto mais você
                  demora a vender.
                </p>
              ) : (
                <p className="sim-nota">
                  Cada mês a mais custa as despesas mensais e, no financiamento, as parcelas. Passe o mouse, toque ou use as setas do
                  teclado no gráfico para ver lucro, retorno e TIR de cada mês.
                </p>
              )}
            </>
          ) : (
            <Vazio compacto titulo="Sem curva para mostrar">
              A curva aparece quando há valor de venda estimado.
            </Vazio>
          )}
        </div>
      )}

      {r.avisos.length > 0 && (
        <ul className="sim-avisos">
          {r.avisos.map((a) => (
            <li key={a}>
              <TriangleExclamationPoint size={14} aria-hidden /> {a}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
