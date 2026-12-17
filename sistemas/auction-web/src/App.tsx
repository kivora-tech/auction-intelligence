import { lazy, Suspense, type ReactNode } from 'react'
import { Route, Routes } from 'react-router-dom'
import { EsqueletoBloco } from './components/Estados'
import { Layout } from './components/Layout'
import { Portao } from './components/Portao'
import { NaoEncontrada } from './pages/NaoEncontrada'
import { Painel } from './pages/Painel'
import { Triagem } from './pages/Triagem'

// Ficha (com o simulador) e coletas carregam sob demanda: o painel e a fila abrem mais rápido.
const Ficha = lazy(() => import('./pages/Ficha').then((m) => ({ default: m.Ficha })))
const Coletas = lazy(() => import('./pages/Coletas').then((m) => ({ default: m.Coletas })))
const Execucao = lazy(() => import('./pages/Execucao').then((m) => ({ default: m.Execucao })))
const Clientes = lazy(() => import('./pages/Clientes').then((m) => ({ default: m.Clientes })))
const Cliente = lazy(() => import('./pages/Cliente').then((m) => ({ default: m.Cliente })))
const ClienteForm = lazy(() => import('./pages/ClienteForm').then((m) => ({ default: m.ClienteForm })))
const Funil = lazy(() => import('./pages/Funil').then((m) => ({ default: m.Funil })))
const Ajustes = lazy(() => import('./pages/Ajustes').then((m) => ({ default: m.Ajustes })))
const Resumo = lazy(() => import('./pages/Resumo').then((m) => ({ default: m.Resumo })))
const Equipe = lazy(() => import('./pages/Equipe').then((m) => ({ default: m.Equipe })))
const FichaCliente = lazy(() => import('./pages/FichaCliente').then((m) => ({ default: m.FichaCliente })))

function Carregando({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="pagina">
          <EsqueletoBloco altura={120} />
          <EsqueletoBloco altura={320} quantos={2} />
        </div>
      }
    >
      {children}
    </Suspense>
  )
}

export default function App() {
  return (
    <Portao>
      <Routes>
      {/* Ficha para o cliente: fora do menu (é a página que se imprime). */}
      <Route
        path="imprimir/imoveis/:id"
        element={
          <Carregando>
            <FichaCliente />
          </Carregando>
        }
      />
      <Route element={<Layout />}>
        <Route index element={<Painel />} />
        <Route path="triagem" element={<Triagem />} />
        <Route
          path="imoveis/:id"
          element={
            <Carregando>
              <Ficha />
            </Carregando>
          }
        />
        <Route
          path="coletas"
          element={
            <Carregando>
              <Coletas />
            </Carregando>
          }
        />
        <Route
          path="coletas/:id"
          element={
            <Carregando>
              <Execucao />
            </Carregando>
          }
        />
        <Route
          path="clientes"
          element={
            <Carregando>
              <Clientes />
            </Carregando>
          }
        />
        <Route
          path="clientes/novo"
          element={
            <Carregando>
              <ClienteForm />
            </Carregando>
          }
        />
        <Route
          path="clientes/:id"
          element={
            <Carregando>
              <Cliente />
            </Carregando>
          }
        />
        <Route
          path="clientes/:id/editar"
          element={
            <Carregando>
              <ClienteForm />
            </Carregando>
          }
        />
        <Route
          path="funil"
          element={
            <Carregando>
              <Funil />
            </Carregando>
          }
        />
        <Route
          path="equipe"
          element={
            <Carregando>
              <Equipe />
            </Carregando>
          }
        />
        <Route
          path="resumo"
          element={
            <Carregando>
              <Resumo />
            </Carregando>
          }
        />
        <Route
          path="ajustes"
          element={
            <Carregando>
              <Ajustes />
            </Carregando>
          }
        />
        <Route path="*" element={<NaoEncontrada />} />
      </Route>
      </Routes>
    </Portao>
  )
}
