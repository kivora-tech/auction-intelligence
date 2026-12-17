import '@fontsource-variable/inter'
import '@fontsource-variable/inter/wght-italic.css'
import '@fontsource-variable/newsreader'
import '@fontsource-variable/newsreader/wght-italic.css'
import '@fontsource-variable/jetbrains-mono'
import './styles/global.css'
import './styles/componentes.css'
import './styles/painel.css'
import './styles/triagem.css'
import './styles/ficha.css'
import './styles/coletas.css'
import './styles/clientes.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import { ErroDaApi } from './api/cliente'
import { RolarParaTopo } from './components/RolarParaTopo'

// Erro 4xx não melhora tentando de novo, e com a API fora do ar a tela avisa na hora
// (a barra lateral confere a API a cada 15 s e recarrega tudo quando ela volta).
const tentarDeNovo = (falhas: number, erro: Error) =>
  erro instanceof ErroDaApi ? erro.status >= 500 && falhas < 2 : falhas < 2

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10_000, refetchOnWindowFocus: true, retry: tentarDeNovo },
    mutations: { retry: false },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {/* Respeita "reduzir movimento" do sistema operacional. */}
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <RolarParaTopo />
          <App />
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  </StrictMode>,
)
