/**
 * Porta de entrada: nenhuma tela abre sem login.
 * - API fora do ar: diz isso e tenta de novo sozinha;
 * - sem nenhum usuário ainda: diz como criar o dono no terminal (não há cadastro pela tela);
 * - sem sessão: pede usuário e senha.
 */
import { useQueryClient } from '@tanstack/react-query'
import { LogIn } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { ehErroDaApi, EVENTO_SESSAO, sessao } from '../api/cliente'
import { chaves, useConsulta } from '../api/hooks'
import { rotas } from '../api/rotas'
import { ContextoSessao } from '../lib/sessao'
import { ErroCarga } from './Estados'

/** Antes do primeiro login: o dono nasce no terminal do computador onde a API roda. */
function SemUsuarios() {
  useEffect(() => {
    document.title = 'Criar o dono · Auction Intelligence'
  }, [])
  return (
    <main className="entrar" id="conteudo">
      <div className="entrar__cartao">
        <span className="marca__selo" aria-hidden>
          A
        </span>
        <h1 className="entrar__titulo">Auction Intelligence</h1>
        <p className="entrar__apoio">Ainda não há usuários. No computador onde a API roda, crie o dono pelo terminal:</p>
        <pre className="entrar__comando">
          <code>cd sistemas/auction-api{'\n'}npm run equipe -- criar-dono</code>
        </pre>
        <p className="entrar__nota">O comando pergunta nome, usuário e senha. Depois, esta página abre o login sozinha.</p>
      </div>
    </main>
  )
}

function Entrar() {
  const id = useId()
  const qc = useQueryClient()
  const [login, setLogin] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    document.title = 'Entrar · Auction Intelligence'
  }, [])

  const entrar = async (e: FormEvent) => {
    e.preventDefault()
    if (!login.trim() || !senha) {
      setErro('Preencha usuário e senha.')
      return
    }
    setEnviando(true)
    setErro(null)
    try {
      const r = await rotas.login({ login: login.trim(), senha })
      sessao.guardar(r.token)
      await qc.invalidateQueries()
    } catch (falha) {
      setErro(ehErroDaApi(falha) ? falha.mensagens.join(' ') : 'Não deu para entrar. Tente de novo.')
      setSenha('')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="entrar" id="conteudo">
      <form className="entrar__cartao" onSubmit={(e) => void entrar(e)} noValidate aria-labelledby={`${id}-titulo`}>
        <span className="marca__selo" aria-hidden>
          A
        </span>
        <h1 className="entrar__titulo" id={`${id}-titulo`}>
          Auction Intelligence
        </h1>
        <p className="entrar__apoio">Entre com o usuário que o dono do escritório cadastrou para você.</p>
        <div className="campo">
          <label className="campo__rotulo" htmlFor={`${id}-login`}>
            Usuário
          </label>
          <input
            id={`${id}-login`}
            className="entrada"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            autoFocus
          />
        </div>
        <div className="campo">
          <label className="campo__rotulo" htmlFor={`${id}-senha`}>
            Senha
          </label>
          <input
            id={`${id}-senha`}
            className="entrada"
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            aria-describedby={erro ? `${id}-erro` : undefined}
            aria-invalid={erro ? true : undefined}
          />
        </div>
        {erro && (
          <p className="campo__erro" id={`${id}-erro`} role="alert">
            {erro}
          </p>
        )}
        <button type="submit" className="botao botao--primario entrar__botao" disabled={enviando}>
          <LogIn size={15} aria-hidden /> {enviando ? 'Entrando…' : 'Entrar'}
        </button>
        <p className="entrar__nota">Esqueceu a senha? Peça ao dono: ele cria uma nova no computador onde a API roda.</p>
      </form>
    </main>
  )
}

export function Portao({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  // sem usuários ou com a API fora do ar, confere de novo a cada 5 s (o dono pode estar sendo criado agora)
  const estado = useConsulta(chaves.sessao, () => rotas.getAuthState(), {
    validade: 60_000,
    intervalo: (d) => (!d || !d.usuarios_cadastrados ? 5_000 : false),
  })

  // login, saída ou sessão vencida (401 em qualquer tela): confere de novo
  useEffect(() => {
    const mudou = () => void qc.invalidateQueries({ queryKey: chaves.sessao })
    window.addEventListener(EVENTO_SESSAO, mudou)
    return () => window.removeEventListener(EVENTO_SESSAO, mudou)
  }, [qc])

  const d = estado.data
  if (!d) {
    if (estado.isPending) return null
    return (
      <main className="entrar" id="conteudo">
        <ErroCarga erro={estado.error} oque="o sistema" tentar={() => void estado.refetch()} />
      </main>
    )
  }
  if (!d.usuarios_cadastrados) return <SemUsuarios />
  if (!d.usuario) return <Entrar />
  return <ContextoSessao.Provider value={{ usuario: d.usuario }}>{children}</ContextoSessao.Provider>
}
