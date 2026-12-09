import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { Auth0Provider } from '@auth0/auth0-react'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Auth0Provider
      domain="dev-tlvdhj5hc53w4tzj.ca.auth0.com"
      clientId="sVYxDjDOSmpiy24H5DijDpZyfisawu4X"
      onRedirectCallback={(appState) => {
        window.history.replaceState(null, '', appState?.returnTo === '/app' ? '/app' : '/')
        window.dispatchEvent(new PopStateEvent('popstate'))
      }}
      authorizationParams={{
        redirect_uri: window.location.origin,
        audience: 'https://api.appresume.local',
      }}
    >
      <App />
    </Auth0Provider>
  </StrictMode>,
)
