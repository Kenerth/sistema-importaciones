import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/global.css'
import App from '@/App'
import { StoreProvider } from '@/context/store'
import type { AppState } from '@/data/mock'
import { openLocalDatabase, type LocalRepository } from '@/db'

const raiz = document.getElementById('root')
if (!raiz) throw new Error('Falta el nodo #root en index.html')

async function iniciar() {
  let repository: LocalRepository | null = null
  let initialState: AppState | undefined
  try {
    repository = await openLocalDatabase()
    initialState = await repository.loadState()
  } catch (error) {
    console.error('No se pudo abrir la base local SQLite', error)
  }

  createRoot(raiz as HTMLElement).render(
    <StrictMode>
      <StoreProvider initialState={initialState} repository={repository}>
        <App />
      </StoreProvider>
    </StrictMode>,
  )
}

void iniciar()
