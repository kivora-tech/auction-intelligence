import { AnimatePresence, motion } from 'motion/react'
import { Check, CircleExclamationPoint, Info, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { fecharAviso, useAvisos, type Aviso } from '../lib/avisos'

const ICONE = { ok: Check, erro: CircleExclamationPoint, info: Info }

function ItemAviso({ aviso }: { aviso: Aviso }) {
  // Com o mouse em cima ou o foco dentro, o aviso não some (dá tempo de clicar em "Desfazer").
  const [parado, setParado] = useState(false)
  useEffect(() => {
    if (!aviso.duracao || parado) return
    const t = window.setTimeout(() => fecharAviso(aviso.id), aviso.duracao)
    return () => window.clearTimeout(t)
  }, [aviso.id, aviso.duracao, parado])
  const Icone = ICONE[aviso.tipo]
  return (
    <motion.div
      layout
      className={`aviso aviso--${aviso.tipo}`}
      role={aviso.tipo === 'erro' ? 'alert' : 'status'}
      onPointerEnter={() => setParado(true)}
      onPointerLeave={() => setParado(false)}
      onFocus={() => setParado(true)}
      onBlur={() => setParado(false)}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] } }}
      exit={{ opacity: 0, y: 8, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }}
    >
      <Icone className="aviso__icone" size={16} strokeWidth={2.2} aria-hidden />
      <div className="aviso__texto">
        <strong>{aviso.texto}</strong>
        {aviso.detalhe && <span>{aviso.detalhe}</span>}
      </div>
      {aviso.acao && (
        <button
          type="button"
          className="aviso__acao"
          onClick={() => {
            aviso.acao?.fazer()
            fecharAviso(aviso.id)
          }}
        >
          {aviso.acao.rotulo}
        </button>
      )}
      <button type="button" className="aviso__fechar" aria-label="Fechar aviso" onClick={() => fecharAviso(aviso.id)}>
        <X size={14} aria-hidden />
      </button>
    </motion.div>
  )
}

export function Avisos() {
  const avisos = useAvisos()
  return (
    <div className="avisos" aria-live="polite">
      <AnimatePresence initial={false}>
        {avisos.map((a) => (
          <ItemAviso key={a.id} aviso={a} />
        ))}
      </AnimatePresence>
    </div>
  )
}
