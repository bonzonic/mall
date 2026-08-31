import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { useWorld } from './store.ts'

// Sign in anonymously, load the current zone from Postgres, start listening.
// No-ops without VITE_SUPABASE_URL / _ANON_KEY, so local-only dev still works.
void useWorld.getState().connect()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
