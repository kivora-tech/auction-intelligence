import { useCallback, type ReactNode } from 'react'
import { chaves, useConsulta } from '../api/hooks'
import { rotas } from '../api/rotas'
import { ContextoFontes, nomePadrao, useNomeFonte } from '../lib/fontes'
import { MARCA_FONTE } from '../lib/marcas'
import { cx } from '../lib/uteis'

/** Dá o nome das fontes (vindo da API) a toda a tela. */
export function FontesProvider({ children }: { children: ReactNode }) {
  const opcoes = useConsulta(chaves.opcoes, () => rotas.getPropertyOptions(), { intervalo: 60_000 })
  const fontes = useConsulta(chaves.fontes, () => rotas.getSources(), { validade: 30_000 })
  const deOpcoes = opcoes.data?.fontes
  const deFontes = fontes.data
  const nome = useCallback(
    (fonte: string | null | undefined) => {
      if (!fonte) return 'Fonte'
      return (
        deOpcoes?.find((f) => f.valor === fonte)?.rotulo ??
        deFontes?.find((f) => f.nome === fonte)?.rotulo ??
        nomePadrao(fonte)
      )
    },
    [deOpcoes, deFontes],
  )
  return <ContextoFontes.Provider value={nome}>{children}</ContextoFontes.Provider>
}

/** Marca do portal (favicon real) + nome. Sem marca conhecida, só o nome. */
export function FonteMarca({
  fonte,
  rotulo,
  tamanho = 14,
  semNome = false,
  className,
}: {
  fonte: string
  rotulo?: string
  tamanho?: number
  semNome?: boolean
  className?: string
}) {
  const nomeFonte = useNomeFonte()
  const nome = rotulo ?? nomeFonte(fonte)
  const marca = MARCA_FONTE[fonte]
  return (
    <span className={cx('fonte-marca', className)} title={semNome ? nome : undefined}>
      {marca ? (
        <img src={marca} width={tamanho} height={tamanho} alt="" aria-hidden className="fonte-marca__img" />
      ) : (
        <span className="fonte-marca__vazia" style={{ width: tamanho, height: tamanho }} aria-hidden>
          {nome.charAt(0)}
        </span>
      )}
      {semNome ? <span className="sr">{nome}</span> : <span className="fonte-marca__nome">{nome}</span>}
    </span>
  )
}
