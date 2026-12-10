import { useAuth0 } from '@auth0/auth0-react'
import { useEffect, useState, type MouseEvent } from 'react'
import Jobs, { type JobSearch } from './Jobs'
import HomePage, { BrandMark } from './HomePage'
import ResumeProfile from './ResumeProfile'
import { ApplicationWorkspace, type JobDetails } from './ApplicationWorkspace'
import './App.css'

const footerLinks = [
  { path: '/terms', label: 'Terms and Conditions' },
  { path: '/privacy', label: 'Privacy Policy' },
  { path: '/contact', label: 'Contact Us' },
]

const appLinks = [
  { section: 'home', label: 'Home', path: '/' },
  { section: 'jobs', label: 'Create resume', path: '/app' },
  { section: 'search', label: 'Job search', path: '/app?section=search' },
  { section: 'applied', label: 'Applications', path: '/app?section=applied' },
  { section: 'profile', label: 'Profile', path: '/app?section=profile' },
] as const

function App() {
  const { isLoading, isAuthenticated, user, error, loginWithRedirect, logout, getAccessTokenSilently } = useAuth0()
  const [access, setAccess] = useState<{ subject: string; ready: boolean }>()
  const [attempt, setAttempt] = useState(0)
  const [redirectFailed, setRedirectFailed] = useState(false)
  const [jobSearch, setJobSearch] = useState<{ subject: string; search: JobSearch }>()
  const [location, setLocation] = useState(() => new URL(window.location.href))
  const requestedSection = location.searchParams.get('section') ?? (location.pathname === '/app' ? 'jobs' : null)
  const profileSection = requestedSection === 'profile' || requestedSection === 'account'
  const section = profileSection ? 'profile' : requestedSection === 'jobs' || requestedSection === 'applied' || requestedSection === 'search' ? requestedSection : 'home'
  const landing = location.pathname === '/' && !requestedSection
  const subject = user?.sub
  const importedJob = window.history.state?.importedJob
  const currentImport = section === 'jobs' && importedJob?.subject === subject ? importedJob : undefined
  const publicPage = footerLinks.find(link => link.path === location.pathname)

  useEffect(() => {
    const syncLocation = () => setLocation(new URL(window.location.href))
    window.addEventListener('popstate', syncLocation)
    return () => window.removeEventListener('popstate', syncLocation)
  }, [])

  function createResume(job: JobDetails, reviewDescription: boolean) {
    const nextLocation = new URL('/app', window.location.origin)
    window.history.pushState({ importedJob: { job, reviewDescription, subject, id: crypto.randomUUID() } }, '', nextLocation)
    setLocation(nextLocation)
  }

  function navigate(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    const nextLocation = new URL(event.currentTarget.href)
    const menu = event.currentTarget.closest('details')
    if (menu) {
      menu.open = false
      menu.querySelector('summary')?.focus()
    }
    if (nextLocation.href !== window.location.href) {
      window.history.pushState(null, '', nextLocation)
      setLocation(nextLocation)
    }
  }


  useEffect(() => {
    if (!isAuthenticated || !subject) return
    const controller = new AbortController()

    async function openProfile(authSubject: string) {
      try {
        const token = await getAccessTokenSilently()
        if (controller.signal.aborted) return
        const response = await fetch('/api/v1/me', {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('Profile unavailable')

        const profile = await response.json()
        if (!controller.signal.aborted) {
          setAccess({ subject: authSubject, ready: profile.sub === authSubject && typeof profile.id === 'string' })
        }
      } catch {
        if (!controller.signal.aborted) setAccess({ subject: authSubject, ready: false })
      }
    }

    void openProfile(subject)
    return () => controller.abort()
  }, [attempt, getAccessTokenSilently, isAuthenticated, subject])

  function openLogin(mode: 'login' | 'signup' | 'google') {
    setRedirectFailed(false)
    const authorizationParams = {
      login: {},
      signup: { screen_hint: 'signup' },
      google: { connection: 'google-oauth2' },
    }[mode]
    void loginWithRedirect({ authorizationParams, appState: { returnTo: '/app' } }).catch(() => setRedirectFailed(true))
  }

  function signOut() {
    setJobSearch(undefined)
    setRedirectFailed(false)
    void logout({ logoutParams: { returnTo: window.location.origin } })
      .catch(() => setRedirectFailed(true))
  }

  const profileAccess = access?.subject === subject ? access : undefined
  const name = user?.name ?? user?.email
  const showNavigation = !isLoading && isAuthenticated && profileAccess?.ready

  const workspace = showNavigation && !publicPage && !landing
  const applicationView = showNavigation && !publicPage && (section === 'jobs' || section === 'applied' || section === 'profile')

  return (
    <div className={workspace ? 'resume-app application-shell' : 'resume-app'}>
      {landing ? <HomePage signedIn={isAuthenticated} onNavigate={navigate} /> : <>
      <header className="app-header">
        <a className="app-brand" href={workspace ? '/app' : '/'} onClick={navigate}><BrandMark />appResume</a>
        {workspace && (
          <nav className="main-navigation" aria-label="Application navigation">
            {appLinks.map(link => (
              <a key={link.section} href={link.path} onClick={navigate} aria-current={link.section !== 'home' && section === link.section ? 'page' : undefined}>
                {link.label}
              </a>
            ))}
          </nav>
        )}
        {isAuthenticated && (
          <details className="profile-menu" onKeyDown={event => {
            if (event.key === 'Escape' && event.currentTarget.open) {
              event.currentTarget.open = false
              event.currentTarget.querySelector('summary')?.focus()
            }
          }} onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
          }}>
            <summary aria-label="Account options">{workspace ? <><span className="account-avatar" aria-hidden="true">{name?.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'U'}</span><span className="account-name">{name ?? 'Account'}</span> <span aria-hidden="true">⌄</span></> : <span className="profile-icon" aria-hidden="true" />}</summary>
            <div className="profile-menu-options">
              {showNavigation && <a href="/app?section=profile" onClick={navigate}>Profile</a>}
              <a href="/contact" onClick={navigate}>Contact Us</a>
              <button onClick={signOut}>Sign Out</button>
            </div>
          </details>
        )}
      </header>

      {isAuthenticated && redirectFailed && <p className="redirect-error" role="alert">Unable to open the authentication page. Please try again.</p>}

      {publicPage ? (
        <main className="access-main">
          <article className="access-card">
            <h1>{publicPage.label}</h1>
            <p>This page has not been published yet.</p>
            <a href="/" onClick={navigate}>Back to appResume</a>
          </article>
        </main>
      ) : isLoading ? (
        <main className="app-panel"><p role="status">Comprobando sesión…</p></main>
      ) : !isAuthenticated ? (
        <main className="access-main">
          <section className="access-card" aria-labelledby="access-heading">
            <h1 id="access-heading">Sign in</h1>
            {(error || redirectFailed) && (
              <p role="alert">Unable to open the sign-in page. Please try again.</p>
            )}
            <button className="primary" onClick={() => openLogin('login')}>Sign in with email</button>
            <div className="access-divider" aria-hidden="true">or</div>
            <button className="google-sign-in" onClick={() => openLogin('google')}>
              <svg aria-hidden="true" focusable="false" viewBox="0 0 48 48" width="18" height="18">
                <path fill="#4285F4" d="M43.61 24.46c0-1.36-.12-2.66-.35-3.92H24v7.42h11a9.4 9.4 0 0 1-4.08 6.17v5.14h6.62c3.87-3.56 6.07-8.79 6.07-14.81z" />
                <path fill="#34A853" d="M24 44c5.51 0 10.13-1.83 13.54-4.73l-6.62-5.14c-1.83 1.23-4.17 1.96-6.92 1.96-5.33 0-9.85-3.6-11.46-8.44H5.72v5.3A20 20 0 0 0 24 44z" />
                <path fill="#FBBC05" d="M12.54 27.65a12 12 0 0 1 0-7.3v-5.3H5.72a20 20 0 0 0 0 17.9z" />
                <path fill="#EA4335" d="M24 11.91c3 0 5.69 1.03 7.81 3.05l5.86-5.86C34.12 5.79 29.5 4 24 4A20 20 0 0 0 5.72 15.05l6.82 5.3c1.61-4.84 6.13-8.44 11.46-8.44z" />
              </svg>
              Continue with Google
            </button>
            <p className="access-signup">
              New to appResume?{' '}
              <button className="text-button" onClick={() => openLogin('signup')}>Create an account</button>
            </p>
          </section>
        </main>
      ) : applicationView ? (
        <main className="application-main">
          <h1 className="application-title">{section === 'profile' ? 'Résumé profile' : section === 'applied' ? 'Applications' : 'Create resume'}</h1>
          {section === 'profile' ? <ResumeProfile key={subject} name={user?.name} email={user?.email} /> :
            <ApplicationWorkspace key={currentImport?.id ?? subject} applied={section === 'applied'} onNavigate={navigate} initialJob={currentImport?.job} reviewDescription={currentImport?.reviewDescription} />}
        </main>
      ) : profileAccess?.ready ? (
        <div className="app-workspace">

          <main className="app-panel">
            {section === 'home' ? (
              <h1>{name ? `Welcome, ${name}` : 'Welcome to appResume'}</h1>
            ) : <Jobs
              key={subject}
              search={jobSearch && jobSearch.subject === subject ? jobSearch.search : undefined}
              onSearch={search => { if (subject) setJobSearch({ subject, search }) }}
              onCreateResume={createResume}
            />}
          </main>
        </div>
      ) : (
        <main className="app-panel">
          {profileAccess?.ready === false || !subject ? (
            <>
              <p role="alert">No se pudo validar el acceso a tu perfil.</p>
              <button onClick={() => {
                setAccess(undefined)
                setAttempt(value => value + 1)
              }}>Reintentar</button>
            </>
          ) : (
            <p role="status">Preparando tu perfil…</p>
          )}
        </main>
      )}
      </>}
      <footer className="access-footer">
        <nav aria-label="Information">
          {footerLinks.map(({ path, label }, index) => (
            <span key={path}>
              {index > 0 && <span className="footer-separator" aria-hidden="true">|</span>}
              <a href={path} onClick={navigate} aria-current={publicPage?.path === path ? 'page' : undefined}>{label}</a>
            </span>
          ))}
        </nav>
      </footer>
    </div>
  )
}

export default App
