import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './hooks/AuthProvider.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'

// Each deploy replaces the page files, so a tab left open across one asks for a file that's
// gone the next time it opens a new page. Reloading picks up the new version. The time
// check stops a reload loop when the cause is something else, like being offline.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('scaffold-chunk-reload') || 0)
  if (!navigator.onLine || Date.now() - last < 30000) return
  event.preventDefault()
  sessionStorage.setItem('scaffold-chunk-reload', String(Date.now()))
  window.location.reload()
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ErrorBoundary>
  </StrictMode>,
)

// Registers the pass-through service worker in public/sw.js, which is what makes
// Scaffold installable to a phone/desktop home screen. Dev is skipped so the
// worker never sits between Vite's HMR and the browser.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
