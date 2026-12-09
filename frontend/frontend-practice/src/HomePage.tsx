import type { MouseEvent } from 'react'
import placeholderHero from './assets/hero.png'
import './HomePage.css'

const [heroImage] = Object.values(import.meta.glob<string>('./assets/home-hero.webp', {
  eager: true,
  import: 'default',
  query: '?url',
}))

const steps = [
  ['Build your profile', 'Add your experience, skills, and achievements.', 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM3 22v-2a9 9 0 0 1 18 0v2'],
  ['Tailor your documents', 'Create a job-specific résumé and cover letter.', 'M6 2h9l5 5v15H4V2zM14 2v6h6M8 12h8m-8 4h8'],
  ['Track applications', 'Keep your jobs and application documents in one place.', 'M5 20v-5m5 5V9m5 11V5m5 15V2'],
]

export function BrandMark() {
  return <svg aria-hidden="true" viewBox="0 0 32 38" width="31" height="36">
    <path fill="currentColor" d="M4 0h15l13 13v21a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4Z" />
    <path fill="white" d="M20 3v9h9Z" />
    <path d="m8 23 6 6 11-12" fill="none" stroke="white" strokeWidth="3" />
  </svg>
}

export default function HomePage({ signedIn, onNavigate }: {
  signedIn: boolean
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void
}) {
  const destination = signedIn ? '/app' : '/login'
  const social = [
    { name: 'Facebook', url: import.meta.env.VITE_FACEBOOK_URL, icon: <path fill="currentColor" d="M14 22v-8h3l.5-4H14V8c0-1 .3-2 2-2h2V3.2c-.6-.1-1.7-.2-3-.2-3 0-5 1.8-5 5v2H7v4h3v8z" /> },
    { name: 'Instagram', url: import.meta.env.VITE_INSTAGRAM_URL, icon: <g fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.7" r=".55" /></g> },
  ]

  return (
    <div className="home-page">
      <div className="home-social-strip">
        <div className="home-inner home-social">
          {social.map(({ name, url, icon }) => {
            const graphic = <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22">{icon}</svg>
            return url ? <a key={name} href={url} target="_blank" rel="noopener noreferrer" aria-label={name}>{graphic}</a>
              : <span key={name} role="img" aria-label={name}>{graphic}</span>
          })}
        </div>
      </div>
      <header className="home-header">
        <div className="home-inner home-nav">
          <a className="home-brand" href="/" onClick={onNavigate}><BrandMark />appResume</a>
          <nav aria-label="Main navigation">
            <a href="#how-it-works">How it works</a>
            <a className="home-login" href={destination} onClick={onNavigate}>{signedIn ? 'Open app' : 'Log in'}</a>
          </nav>
        </div>
      </header>
      <main className="home-inner">
        <section className="home-hero" aria-labelledby="home-title">
          <div>
            <h1 id="home-title">Make your<br />next move.</h1>
            <p>Create a tailored résumé and cover letter for each job, and keep your applications in one place.</p>
            <a className="home-cta" href={destination} onClick={onNavigate}>{signedIn ? 'Open app' : 'Get started'}</a>
          </div>
          <img
            src={heroImage ?? placeholderHero}
            alt=""
            width="1200"
            height="900"
            fetchPriority="high"
          />
        </section>
        <section id="how-it-works" className="home-steps" aria-label="How it works">
          {steps.map(([title, description, icon]) => (
            <article key={title}>
              <span className="home-step-icon"><svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg></span>
              <div><h2>{title}</h2><p>{description}</p></div>
            </article>
          ))}
        </section>
      </main>
    </div>
  )
}
