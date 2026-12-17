/**
 * Riscos citados no anúncio: débitos com valor, penhora de outra ação, hipoteca, valor alvo,
 * venda de fração… Cada um com o trecho que prova. Regra fixa sobre o texto (não é IA) e
 * não lê edital nem matrícula: ausência aqui não quer dizer que não há risco.
 */
import type { PropertyDetail, RiskFlag } from '@auction/shared'
import { Printer, Quote, ShieldAlert, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { chaves, useConsulta, useEnviar } from '../../api/hooks'
import { rotas } from '../../api/rotas'
import { Chip, type Tom } from '../../components/Chips'
import { Vazio } from '../../components/Estados'
import { Secao } from '../../components/Pagina'
import { Suspenso } from '../../components/Suspenso'
import { avisar, avisarErro } from '../../lib/avisos'
import { reais } from '../../lib/formato'
import { etapa } from '../../lib/rotulos'
import { cx } from '../../lib/uteis'

const NATUREZA: Record<RiskFlag['natureza'], { rotulo: string; tom: Tom }> = {
  risco: { rotulo: 'Atenção', tom: 'alerta' },
  favoravel: { rotulo: 'A favor', tom: 'ok' },
  hipotese: { rotulo: 'Hipótese', tom: 'tracejado' },
}

export function Riscos({ im }: { im: PropertyDetail }) {
  const riscos = im.riscos ?? []
  const soma = riscos
    .filter((r) => (r.tipo === 'debito_imovel' || r.tipo === 'debito_acao') && r.valor !== null)
    .reduce((s, r) => s + (r.valor ?? 0), 0)
  return (
    <Secao
      titulo="Riscos citados no anúncio"
      icone={ShieldAlert}
      id="riscos"
      atraso={1}
      apoio="Lidos por regra fixa no texto da fonte, com o trecho que prova. Não é IA e não lê edital nem matrícula: nada aqui não quer dizer “sem risco”."
    >
      {riscos.length === 0 ? (
        <Vazio compacto titulo="Nenhum débito, penhora ou ressalva citado na descrição">
          Confira o edital e a matrícula antes do lance: muitas fontes só põem isso nos documentos.
        </Vazio>
      ) : (
        <>
          {soma > 0 && (
            <p className="ressalva" role="note">
              <ShieldAlert size={16} aria-hidden />
              <span>
                Somando os débitos citados: <strong className="num">{reais(soma)}</strong>
                {im.preco !== null && im.preco > 0 && (
                  <>
                    {' '}
                    ({Math.round((soma / im.preco) * 100)}% do {im.modalidade && /venda/i.test(im.modalidade) ? 'preço' : 'lance mínimo'})
                  </>
                )}
                . Os valores podem se sobrepor; antes de ofertar, veja no edital o total e quem paga.
              </span>
            </p>
          )}
          <ul className="riscos">
            {riscos.map((r) => (
              <li key={r.tipo} className={cx('risco', `risco--${r.natureza}`)}>
                <div className="risco__topo">
                  <Chip tom={NATUREZA[r.natureza].tom}>{NATUREZA[r.natureza].rotulo}</Chip>
                  <strong className="risco__rotulo">{r.rotulo}</strong>
                </div>
                <p className="risco__resumo">{r.resumo}</p>
                {r.trechos.map((t, i) => (
                  <blockquote key={i} className="prova__trecho risco__trecho">
                    <Quote size={12} aria-hidden className="prova__aspas" />“{t}”
                  </blockquote>
                ))}
                {r.origem === 'calculo' && <p className="apagado risco__origem">Calculado pelo preço e pela área; não está escrito no anúncio.</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Secao>
  )
}

/** Ficha para mandar ao cliente e "ofertar a um cliente" (põe no funil dele). */
export function ParaCliente({ im }: { im: PropertyDetail }) {
  const enviar = useEnviar()
  const clientes = useConsulta(chaves.clientes, () => rotas.getClients())
  const funil = useConsulta(chaves.funil, () => rotas.getFunnel())
  const noFunil = new Map((funil.data?.itens ?? []).filter((e) => e.imovel.id === im.id).map((e) => [e.cliente_id, e.etapa]))
  const ofertar = async (clienteId: number, nome: string) => {
    try {
      await enviar.mutateAsync(() => rotas.moveFunnel(clienteId, { imovel_id: im.id, etapa: 'ofertado' }))
      avisar({
        tipo: 'ok',
        texto: `Ofertado para ${nome}`,
        detalhe: 'Entrou no funil dele com o honorário estimado.',
        acao: {
          rotulo: 'Desfazer',
          fazer: () =>
            void enviar
              .mutateAsync(() => rotas.undoFunnel(clienteId, im.id))
              .then(() => avisar({ tipo: 'info', texto: 'Desfeito', detalhe: 'A mudança continua no histórico.' }))
              .catch((erro: unknown) => avisarErro(erro, 'Não deu para desfazer')),
        },
      })
    } catch (erro) {
      avisarErro(erro, 'A oferta não foi gravada')
    }
  }
  return (
    <div className="para-cliente">
      <Link to={`/imprimir/imoveis/${im.id}`} className="botao botao--secundario">
        <Printer size={15} aria-hidden /> Ficha para o cliente
      </Link>
      <Suspenso estilo="botao" rotulo="Ofertar a um cliente" icone={<UserRound size={15} aria-hidden />} largura={320} alinhar="fim">
        {(fechar) => (
          <>
            <div className="suspenso__titulo">Ofertar a um cliente</div>
            {!clientes.data ? (
              <p className="apagado">Carregando os clientes…</p>
            ) : clientes.data.length === 0 ? (
              <p className="apagado">
                Nenhum cliente cadastrado. <Link to="/clientes/novo">Cadastrar</Link>
              </p>
            ) : (
              <ul className="para-cliente__lista">
                {clientes.data.map((c) => {
                  const e = noFunil.get(c.id)
                  return (
                    <li key={c.id}>
                      <span>
                        <strong>{c.nome}</strong>
                        {e && <span className="apagado"> · {etapa(e).rotulo.toLowerCase()}</span>}
                      </span>
                      {e ? (
                        <Link to={`/clientes/${c.id}`} className="botao botao--texto botao--pequeno" onClick={fechar}>
                          Ver funil
                        </Link>
                      ) : (
                        <button type="button" className="botao botao--secundario botao--pequeno" disabled={enviar.isPending} onClick={() => void ofertar(c.id, c.nome)}>
                          Ofertar
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="apagado suspenso__nota">Oferta não depende do match: vale para qualquer cliente ativo.</p>
          </>
        )}
      </Suspenso>
    </div>
  )
}
