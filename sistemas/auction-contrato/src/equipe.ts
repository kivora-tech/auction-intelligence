/**
 * Equipe (login local) e registro de atividade.
 */

// ---------------------------------------------------------------------------
// Equipe (login local) e registro de atividade

/** dono: tudo, inclusive equipe e registro; assistente: clientes, funil, fichas e coletas. */
export type UserRole = 'dono' | 'assistente';

export interface AppUser {
  id: number;
  nome: string;
  /** Nome de usuário para entrar (sem espaços). */
  login: string;
  papel: UserRole;
  /** false = desativado (nada é apagado; não entra mais). */
  ativo: boolean;
  criado_em: string;
}

/** Uma alteração feita pela tela: quem, quando, o quê. */
export interface ActivityEntry {
  id: number;
  quando: string;
  /** Nome de quem fez; null = antes do primeiro login (só neste computador). */
  usuario: string | null;
  acao: string;
  detalhe: string | null;
}

// ---------------------------------------------------------------------------
// Equipe (login local) e registro de atividade

/** GET /auth/state — há usuários? quem está logado? (sem usuários, a tela manda criar o dono no terminal) */
export interface GetAuthStateResponse {
  usuarios_cadastrados: boolean;
  usuario: AppUser | null;
}
/** POST /auth/login */
export interface LoginRequest {
  login: string;
  senha: string;
}
export interface LoginResponse {
  /** Vai no cabeçalho Authorization: Bearer <token>. */
  token: string;
  usuario: AppUser;
  expira_em: string;
}
/** POST /auth/logout — encerra a sessão (fica registrada). */
export type LogoutResponse = void;
/** POST /auth/password — troca a própria senha (pede a atual). As outras sessões são encerradas. */
export interface ChangePasswordRequest {
  senha_atual: string;
  senha_nova: string;
}
export type ChangePasswordResponse = void;

/** GET /users (só dono) */
export interface GetUsersResponse {
  itens: AppUser[];
}
/** POST /users (só dono) */
export interface CreateUserRequest {
  nome: string;
  login: string;
  senha: string;
  papel: UserRole;
}
export type CreateUserResponse = AppUser;
/** POST /users/:id/deactivate (só dono) — não entra mais; nada é apagado. */
export type DeactivateUserResponse = AppUser;

/** GET /activity (só dono) */
export interface GetActivityQuery {
  limite?: number;
}
export interface GetActivityResponse {
  itens: ActivityEntry[];
}
