/**
 * Todas as rotas da API, uma função por endpoint, com os tipos do contrato
 * (@auction/shared): Request/Query na entrada, Response na saída.
 * As telas chamam a API só por aqui: o caminho e o tipo ficam juntos.
 */
import type {
  ArchiveClientResponse,
  CancelJobRunResponse,
  ChangePasswordRequest,
  ChangePasswordResponse,
  CreateJobScheduleRequest,
  CreateJobScheduleResponse,
  CreateUserRequest,
  CreateUserResponse,
  DeactivateUserResponse,
  GenerateDailySummaryResponse,
  GetActivityQuery,
  GetActivityResponse,
  GetAuthStateResponse,
  GetCaixaPageResponse,
  GetClientMatchesQuery,
  GetClientMatchesResponse,
  GetClientResponse,
  GetClientSheetQuery,
  GetClientSheetResponse,
  GetClientsQuery,
  GetClientsResponse,
  GetCollectionsQuery,
  GetCollectionsResponse,
  GetDailySummaryResponse,
  GetDashboardResponse,
  GetFunnelQuery,
  GetFunnelResponse,
  GetHealthResponse,
  GetJobRunResponse,
  GetJobRunsQuery,
  GetJobRunsResponse,
  GetJobSchedulesResponse,
  GetPropertiesQuery,
  GetPropertiesResponse,
  GetPropertyOptionsQuery,
  GetPropertyOptionsResponse,
  GetPropertyResponse,
  GetPropertySimulationResponse,
  GetSettingsResponse,
  GetSimulationDefinitionsResponse,
  GetSourcesResponse,
  GetUsersResponse,
  ImportLinkRequest,
  ImportLinkResponse,
  LoginRequest,
  LoginResponse,
  LogoutResponse,
  MoveFunnelRequest,
  MoveFunnelResponse,
  PreviewSimulationRequest,
  PreviewSimulationResponse,
  ReadCaixaPageResponse,
  SaveClientRequest,
  SaveClientResponse,
  SavePropertySimulationRequest,
  SavePropertySimulationResponse,
  ScreenPropertyRequest,
  ScreenPropertyResponse,
  StartJobRunRequest,
  StartJobRunResponse,
  UndoFunnelResponse,
  UndoScreeningResponse,
  UpdateJobScheduleRequest,
  UpdateJobScheduleResponse,
  UpdateSettingsRequest,
  UpdateSettingsResponse,
} from '@auction/shared'
import { api, baixarArquivo, querystring } from './cliente'

/** Filtros da query string (?fontes=caixa,zuk&ordem=desconto). */
const qs = (query?: object) => querystring(query as Record<string, string | number | null | undefined>)

export const rotas = {
  // Saúde e painel
  getHealth: () => api<GetHealthResponse>('/health'),
  getDashboard: () => api<GetDashboardResponse>('/dashboard'),

  // Imóveis: triagem e ficha
  getProperties: (query: GetPropertiesQuery) => api<GetPropertiesResponse>(`/properties${qs(query)}`),
  /** Sem filtros: contagens da base toda. Com filtros: cada opção conta dentro dos outros filtros. */
  getPropertyOptions: (query?: GetPropertyOptionsQuery) => api<GetPropertyOptionsResponse>(`/properties/options${qs(query)}`),
  getProperty: (id: number) => api<GetPropertyResponse>(`/properties/${id}`),
  screenProperty: (id: number, dados: ScreenPropertyRequest) =>
    api<ScreenPropertyResponse>(`/properties/${id}/screening`, 'POST', dados),
  /** Volta ao estágio anterior (grava uma linha nova: nada é apagado). */
  undoScreening: (id: number) => api<UndoScreeningResponse>(`/properties/${id}/screening/undo`, 'POST'),

  // Simulador
  getSimulationDefinitions: () => api<GetSimulationDefinitionsResponse>('/simulations/definitions'),
  previewSimulation: (dados: PreviewSimulationRequest, sinal?: AbortSignal) =>
    api<PreviewSimulationResponse>('/simulations/preview', 'POST', dados, sinal),
  getPropertySimulation: (id: number) => api<GetPropertySimulationResponse>(`/properties/${id}/simulation`),
  savePropertySimulation: (id: number, dados: SavePropertySimulationRequest) =>
    api<SavePropertySimulationResponse>(`/properties/${id}/simulation`, 'POST', dados),

  // Jobs de coleta
  getSources: () => api<GetSourcesResponse>('/ingestion/sources'),
  getJobRuns: (query?: GetJobRunsQuery) => api<GetJobRunsResponse>(`/ingestion/runs${qs(query)}`),
  getJobRun: (id: number) => api<GetJobRunResponse>(`/ingestion/runs/${id}`),
  startJobRun: (dados: StartJobRunRequest) => api<StartJobRunResponse>('/ingestion/runs', 'POST', dados),
  /** Pede para parar (o job para entre uma página e outra). */
  cancelJobRun: (id: number) => api<CancelJobRunResponse>(`/ingestion/runs/${id}/cancel`, 'POST'),
  getJobSchedules: () => api<GetJobSchedulesResponse>('/ingestion/schedules'),
  createJobSchedule: (dados: CreateJobScheduleRequest) =>
    api<CreateJobScheduleResponse>('/ingestion/schedules', 'POST', dados),
  updateJobSchedule: (id: number, dados: UpdateJobScheduleRequest) =>
    api<UpdateJobScheduleResponse>(`/ingestion/schedules/${id}`, 'PATCH', dados),
  getCollections: (query?: GetCollectionsQuery) => api<GetCollectionsResponse>(`/ingestion/collections${qs(query)}`),
  importLink: (dados: ImportLinkRequest) => api<ImportLinkResponse>('/ingestion/import-link', 'POST', dados),

  // Clientes, match diário e funil
  getClients: (query?: GetClientsQuery) => api<GetClientsResponse>(`/clients${qs(query)}`),
  getClient: (id: number) => api<GetClientResponse>(`/clients/${id}`),
  createClient: (dados: SaveClientRequest) => api<SaveClientResponse>('/clients', 'POST', dados),
  updateClient: (id: number, dados: SaveClientRequest) => api<SaveClientResponse>(`/clients/${id}`, 'PUT', dados),
  /** Arquivar não apaga: o cliente sai da lista e do match, e volta com "Reativar". */
  archiveClient: (id: number) => api<ArchiveClientResponse>(`/clients/${id}/archive`, 'POST'),
  unarchiveClient: (id: number) => api<ArchiveClientResponse>(`/clients/${id}/unarchive`, 'POST'),
  getClientMatches: (id: number, query?: GetClientMatchesQuery) =>
    api<GetClientMatchesResponse>(`/clients/${id}/matches${qs(query)}`),
  /** Muda a etapa de um imóvel no funil do cliente (linha nova: nada é apagado). */
  moveFunnel: (id: number, dados: MoveFunnelRequest) => api<MoveFunnelResponse>(`/clients/${id}/funnel`, 'POST', dados),
  undoFunnel: (id: number, imovelId: number) =>
    api<UndoFunnelResponse>(`/clients/${id}/funnel/undo`, 'POST', { imovel_id: imovelId }),
  getFunnel: (query?: GetFunnelQuery) => api<GetFunnelResponse>(`/funnel${qs(query)}`),
  getSettings: () => api<GetSettingsResponse>('/settings'),
  updateSettings: (dados: UpdateSettingsRequest) => api<UpdateSettingsResponse>('/settings', 'PATCH', dados),
  getClientSheet: (id: number, query?: GetClientSheetQuery) => api<GetClientSheetResponse>(`/properties/${id}/sheet${qs(query)}`),
  getCaixaPage: (id: number) => api<GetCaixaPageResponse>(`/properties/${id}/caixa-page`),
  readCaixaPage: (id: number) => api<ReadCaixaPageResponse>(`/properties/${id}/caixa-page`, 'POST'),
  getDailySummary: () => api<GetDailySummaryResponse>('/summary/today'),
  generateDailySummary: () => api<GenerateDailySummaryResponse>('/summary', 'POST'),
  getAuthState: () => api<GetAuthStateResponse>('/auth/state'),
  login: (dados: LoginRequest) => api<LoginResponse>('/auth/login', 'POST', dados),
  logout: () => api<LogoutResponse>('/auth/logout', 'POST'),
  /** Troca a própria senha (pede a atual); as outras sessões da pessoa acabam. */
  changePassword: (dados: ChangePasswordRequest) => api<ChangePasswordResponse>('/auth/password', 'POST', dados),
  getUsers: () => api<GetUsersResponse>('/users'),
  createUser: (dados: CreateUserRequest) => api<CreateUserResponse>('/users', 'POST', dados),
  deactivateUser: (id: number) => api<DeactivateUserResponse>(`/users/${id}/deactivate`, 'POST'),
  getActivity: (query?: GetActivityQuery) => api<GetActivityResponse>(`/activity${qs(query)}`),
}

/** Planilhas (CSV) para baixar: busca com o token da sessão e o navegador salva o arquivo. */
export const planilhas = {
  clientes: () => baixarArquivo('/clients/export.csv', 'clientes.csv'),
  funil: () => baixarArquivo('/funnel/export.csv', 'funil.csv'),
}
