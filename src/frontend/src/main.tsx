import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import PaginaBusqueda from './features/eventos/Pagina_Busqueda.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PaginaBusqueda />
  </StrictMode>,
)
