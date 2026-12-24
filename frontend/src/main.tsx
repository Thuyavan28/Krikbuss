import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queries } from './stores/live'
import { start } from './services/websocket.service'
import { App } from './App'
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queries}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
)
void start()
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
