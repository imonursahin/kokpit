import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/global.css'
import './mobile.css'
import { applyTheme } from '../data/theme'
import { MobileApp, Unpaired } from './MobileApp'
import { forgetToken, httpApi, readToken } from './httpApi'

applyTheme('system')

const el = document.getElementById('root')
if (!el) throw new Error('Root element #root is missing')
const root = createRoot(el)
const render = (node: ReactNode) => root.render(<StrictMode>{node}</StrictMode>)

// The shared hooks talk to window.kokpit, so the phone fills it with an HTTP client of the same shape.
async function boot() {
  if (import.meta.env.DEV && location.search.includes('mock')) {
    const { mockApi } = await import('./mockApi')
    window.kokpit = mockApi()
    return render(<MobileApp connected />)
  }
  const token = readToken()
  if (!token) return render(<Unpaired />)
  window.kokpit = httpApi(token, {
    unpaired: () => {
      forgetToken(token)
      render(<Unpaired />)
    },
    connected: (up) => render(<MobileApp connected={up} />)
  })
  render(<MobileApp connected={false} />)
}

void boot()
