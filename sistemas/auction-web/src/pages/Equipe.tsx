/**
 * Equipe e registro de atividade.
 * - O primeiro dono nasce no terminal (`npm run equipe -- criar-dono`), não nesta tela.
 * - Dono: cadastra e desativa pessoas (nada é apagado) e vê quem mudou o quê.
 * - Assistente: vê só o próprio usuário.
 */
import type { AppUser, UserRole } from '@auction/shared'
import { History, KeyRound, ShieldCheck, UserPlus, UserX } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { ehErroDaApi } from '../api/cliente'
import { chaves, useConsulta, useEnviar } from '../api/hooks'
import { rotas } from '../api/rotas'
import { Chip } from '../components/Chips'
import { EsqueletoBloco, ErroCarga, Vazio } from '../components/Estados'
import { CabecalhoPagina, Secao } from '../components/Pagina'
import { Suspenso } from '../components/Suspenso'
import { avisar, avisarErro } from '../lib/avisos'
import { dataHora } from '../lib/formato'
import { useSessao } from '../lib/sessao'

const PAPEL: Record<UserRole, string> = { dono: 'Dono', assistente: 'Assistente' }

interface Dados {
  nome: string
  login: string
  senha: string
  papel: UserRole
}

/** Formulário de pessoa nova da equipe. */
function FormPessoa({ aoGravar }: { aoGravar: (d: Dados) => Promise<void> }) {
  const id = useId()
  const [d, setD] = useState<Dados>({ nome: '', login: '', senha: '', papel: 'assistente' })
  const [confirmar, setConfirmar] = useState('')
  const [tentou, setTentou] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erroApi, setErroApi] = useState<string | null>(null)
  const erros = {
    nome: d.nome.trim().length < 2 ? 'Escreva o nome (pelo menos 2 letras).' : null,
    login: /^[a-zA-Z0-9._-]{3,40}$/.test(d.login) ? null : 'De 3 a 40 letras ou números, sem espaço (pode ponto, hífen e sublinhado).',
    senha: d.senha.length < 8 ? 'Pelo menos 8 caracteres.' : null,
  }
  const erroConfirmar = confirmar !== d.senha ? 'As duas senhas não conferem. Digite a mesma senha de novo.' : null
  const gravar = async (e: FormEvent) => {
    e.preventDefault()
    setTentou(true)
    if (erros.nome || erros.login || erros.senha || erroConfirmar) return
    setEnviando(true)
    setErroApi(null)
    try {
      await aoGravar(d)
      setD({ nome: '', login: '', senha: '', papel: 'assistente' })
      setConfirmar('')
      setTentou(false)
    } catch (falha) {
      setErroApi(ehErroDaApi(falha) ? falha.mensagens.join(' ') : 'Não deu para gravar. Tente de novo.')
    } finally {
      setEnviando(false)
    }
  }
  const campo = (k: 'nome' | 'login' | 'senha', rotulo: string, ajuda: string, extra: Record<string, string> = {}) => (
    <div className="campo">
      <label className="campo__rotulo" htmlFor={`${id}-${k}`}>
        {rotulo}
      </label>
      <input
        id={`${id}-${k}`}
        className="entrada"
        value={d[k]}
        onChange={(e) => setD({ ...d, [k]: e.target.value })}
        aria-invalid={tentou && erros[k] ? true : undefined}
        aria-describedby={`${id}-${k}-ajuda`}
        {...extra}
      />
      {tentou && erros[k] ? (
        <span className="campo__erro" id={`${id}-${k}-ajuda`} role="alert">
          {erros[k]}
        </span>
      ) : (
        <span className="campo__ajuda" id={`${id}-${k}-ajuda`}>
          {ajuda}
        </span>
      )}
    </div>
  )
  return (
    <form onSubmit={(e) => void gravar(e)} noValidate className="equipe__form">
      <div className="cliente-form__grade">
        {campo('nome', 'Nome', 'Como aparece no registro de atividade e no funil.', { maxLength: '80', autoComplete: 'off' })}
        {campo('login', 'Usuário', 'Para entrar. Sem espaço.', { maxLength: '40', autoComplete: 'off', autoCapitalize: 'none', spellCheck: 'false' })}
        {campo('senha', 'Senha inicial', 'Pelo menos 8 caracteres. Passe à pessoa pessoalmente.', {
          type: 'password',
          autoComplete: 'new-password',
          maxLength: '200',
        })}
        <div className="campo">
          <label className="campo__rotulo" htmlFor={`${id}-confirmar`}>
            Repita a senha
          </label>
          <input
            id={`${id}-confirmar`}
            className="entrada"
            type="password"
            autoComplete="new-password"
            maxLength={200}
            value={confirmar}
            onChange={(e) => setConfirmar(e.target.value)}
            aria-invalid={tentou && erroConfirmar ? true : undefined}
            aria-describedby={`${id}-confirmar-ajuda`}
          />
          {tentou && erroConfirmar ? (
            <span className="campo__erro" id={`${id}-confirmar-ajuda`} role="alert">
              {erroConfirmar}
            </span>
          ) : (
            <span className="campo__ajuda" id={`${id}-confirmar-ajuda`}>
              Para não gravar uma senha com erro de digitação.
            </span>
          )}
        </div>
        <div className="campo">
          <label className="campo__rotulo" htmlFor={`${id}-papel`}>
            Papel
          </label>
          <select id={`${id}-papel`} className="entrada" value={d.papel} onChange={(e) => setD({ ...d, papel: e.target.value as UserRole })} aria-describedby={`${id}-papel-ajuda`}>
            <option value="assistente">Assistente</option>
            <option value="dono">Dono</option>
          </select>
          <span className="campo__ajuda" id={`${id}-papel-ajuda`}>
            Assistente usa clientes, funil, fichas e coletas; não vê a equipe nem o registro.
          </span>
        </div>
      </div>
      {erroApi && (
        <p className="campo__erro" role="alert">
          {erroApi}
        </p>
      )}
      <div className="cliente-form__acoes">
        <button type="submit" className="botao botao--primario" disabled={enviando}>
          <UserPlus size={15} aria-hidden /> {enviando ? 'Gravando…' : 'Cadastrar pessoa'}
        </button>
      </div>
    </form>
  )
}

/** Qualquer pessoa troca a própria senha: pede a atual; as outras sessões dela acabam (esta continua). */
function MinhaSenha({ eu }: { eu: AppUser }) {
  const id = useId()
  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [repetir, setRepetir] = useState('')
  const [tentou, setTentou] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erroApi, setErroApi] = useState<string | null>(null)
  const erros = {
    atual: atual ? null : 'Digite a senha que você usa hoje.',
    nova: nova.length < 8 ? 'Pelo menos 8 caracteres.' : nova === atual ? 'A senha nova precisa ser diferente da atual.' : null,
    repetir: repetir !== nova ? 'As duas senhas novas não conferem.' : null,
  }
  const gravar = async (e: FormEvent) => {
    e.preventDefault()
    setTentou(true)
    if (erros.atual || erros.nova || erros.repetir) return
    setEnviando(true)
    setErroApi(null)
    try {
      await rotas.changePassword({ senha_atual: atual, senha_nova: nova })
      setAtual('')
      setNova('')
      setRepetir('')
      setTentou(false)
      avisar({ tipo: 'ok', texto: 'Senha trocada', detalhe: 'Você continua aqui. Em outros aparelhos, entre de novo com a senha nova.' })
    } catch (falha) {
      setErroApi(ehErroDaApi(falha) ? falha.mensagens.join(' ') : 'Não deu para trocar a senha. Tente de novo.')
    } finally {
      setEnviando(false)
    }
  }
  const campo = (k: 'atual' | 'nova' | 'repetir', rotulo: string, ajuda: string, valor: string, mudar: (v: string) => void) => (
    <div className="campo">
      <label className="campo__rotulo" htmlFor={`${id}-${k}`}>
        {rotulo}
      </label>
      <input
        id={`${id}-${k}`}
        className="entrada"
        type="password"
        autoComplete={k === 'atual' ? 'current-password' : 'new-password'}
        maxLength={200}
        value={valor}
        onChange={(e) => mudar(e.target.value)}
        aria-invalid={tentou && erros[k] ? true : undefined}
        aria-describedby={`${id}-${k}-ajuda`}
      />
      {tentou && erros[k] ? (
        <span className="campo__erro" id={`${id}-${k}-ajuda`} role="alert">
          {erros[k]}
        </span>
      ) : (
        <span className="campo__ajuda" id={`${id}-${k}-ajuda`}>
          {ajuda}
        </span>
      )}
    </div>
  )
  return (
    <Secao titulo="Minha senha" icone={KeyRound} id="senha" atraso={1} apoio={`Troca a senha de ${eu.nome} (${eu.login}). Fica no registro de atividade, sem a senha.`}>
      <form onSubmit={(e) => void gravar(e)} noValidate className="equipe__form">
        <input type="text" name="username" autoComplete="username" value={eu.login} readOnly hidden />
        <div className="cliente-form__grade">
          {campo('atual', 'Senha atual', 'A que você usa para entrar hoje.', atual, setAtual)}
          {campo('nova', 'Senha nova', 'Pelo menos 8 caracteres.', nova, setNova)}
          {campo('repetir', 'Repita a senha nova', 'Para não gravar com erro de digitação.', repetir, setRepetir)}
        </div>
        {erroApi && (
          <p className="campo__erro" role="alert">
            {erroApi}
          </p>
        )}
        <div className="cliente-form__acoes">
          <button type="submit" className="botao botao--secundario" disabled={enviando}>
            <KeyRound size={15} aria-hidden /> {enviando ? 'Trocando…' : 'Trocar minha senha'}
          </button>
        </div>
      </form>
    </Secao>
  )
}

function Pessoas({ eu }: { eu: AppUser }) {
  const consulta = useConsulta(chaves.equipe, () => rotas.getUsers())
  const enviar = useEnviar()
  const desativar = async (u: AppUser) => {
    try {
      await enviar.mutateAsync(() => rotas.deactivateUser(u.id))
      avisar({ tipo: 'ok', texto: `${u.nome} desativado`, detalhe: 'Não entra mais. O que fez continua no registro.' })
    } catch (erro) {
      avisarErro(erro, 'Não deu para desativar')
    }
  }
  const criar = async (d: Dados) => {
    const u = await enviar.mutateAsync(() => rotas.createUser(d))
    avisar({ tipo: 'ok', texto: `${u.nome} cadastrado`, detalhe: `Entra com o usuário “${u.login}”.` })
  }
  const d = consulta.data
  return (
    <>
      <Secao titulo="Pessoas" icone={ShieldCheck} atraso={1} apoio="Quem entra no sistema. Desativar não apaga: a pessoa só deixa de entrar.">
        {consulta.isError && !d ? (
          <ErroCarga erro={consulta.error} oque="a equipe" tentar={() => void consulta.refetch()} compacto />
        ) : !d ? (
          <EsqueletoBloco altura={80} />
        ) : (
          <ul className="equipe__lista">
            {d.itens.map((u) => (
              <li key={u.id} className="equipe__pessoa">
                <div className="equipe__quem">
                  <span className="equipe__nome">
                    {u.nome}
                    {u.id === eu.id && <span className="apagado"> (você)</span>}
                  </span>
                  <span className="equipe__login num">{u.login}</span>
                </div>
                <div className="equipe__estado">
                  <Chip>{PAPEL[u.papel]}</Chip>
                  {!u.ativo && <Chip tom="tracejado">Desativado</Chip>}
                  {u.ativo && u.id !== eu.id && (
                    <Suspenso estilo="texto" rotulo="Desativar" icone={<UserX size={14} aria-hidden />} largura={300} alinhar="fim" rotuloPainel={`Desativar ${u.nome}`}>
                      {(fechar) => (
                        <div className="equipe__confirmar">
                          <p>
                            <strong>{u.nome}</strong> não vai mais conseguir entrar, e as sessões abertas dele acabam agora. O que já fez continua no registro.
                          </p>
                          <button
                            type="button"
                            className="botao botao--secundario botao--pequeno"
                            onClick={() => {
                              fechar()
                              void desativar(u)
                            }}
                          >
                            <UserX size={14} aria-hidden /> Desativar {u.nome}
                          </button>
                        </div>
                      )}
                    </Suspenso>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Secao>
      <Secao titulo="Cadastrar pessoa" icone={UserPlus} atraso={2}>
        <FormPessoa aoGravar={criar} />
      </Secao>
    </>
  )
}

function Registro() {
  const consulta = useConsulta(chaves.atividade, () => rotas.getActivity({ limite: 200 }), { intervalo: 30_000 })
  const d = consulta.data
  return (
    <Secao
      titulo="Registro de atividade"
      icone={History}
      atraso={3}
      apoio="Quem mudou o quê em clientes, funil, triagem, fichas, coletas, ajustes e equipe, mais entradas, senhas erradas e trocas de senha (nunca a senha). As 200 mais recentes."
    >
      {consulta.isError && !d ? (
        <ErroCarga erro={consulta.error} oque="o registro" tentar={() => void consulta.refetch()} compacto />
      ) : !d ? (
        <EsqueletoBloco altura={120} />
      ) : d.itens.length === 0 ? (
        <Vazio icone={History} titulo="Nada registrado ainda" compacto>
          A partir de agora, cada mudança em clientes e no funil aparece aqui com o nome de quem fez.
        </Vazio>
      ) : (
        <ol className="equipe__registro">
          {d.itens.map((a) => (
            <li key={a.id}>
              <span className="equipe__quando num">{dataHora(a.quando)}</span>
              <span className="equipe__autor">
                {a.usuario ?? <span className="apagado">{a.acao.startsWith('Login') ? 'tentativa de entrar' : 'terminal'}</span>}
              </span>
              <span className="equipe__acao">
                {a.acao}
                {a.detalhe && <span className="apagado"> · {a.detalhe}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Secao>
  )
}

export function Equipe() {
  const { usuario } = useSessao()
  return (
    <div className="pagina pagina--estreita">
      <CabecalhoPagina
        titulo="Equipe"
        apoio="Login para cada pessoa do escritório e o registro de quem mudou o quê. Tudo fica nesta máquina: nenhum serviço de fora."
      />
      {usuario.papel === 'dono' ? (
        <>
          <Pessoas eu={usuario} />
          <MinhaSenha eu={usuario} />
          <Registro />
        </>
      ) : (
        <>
          <Vazio icone={ShieldCheck} titulo={`Você entrou como ${usuario.nome} (assistente)`} compacto>
            A equipe e o registro de atividade ficam com o dono.
          </Vazio>
          <MinhaSenha eu={usuario} />
        </>
      )}
    </div>
  )
}
