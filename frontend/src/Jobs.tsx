import { useAuth0 } from '@auth0/auth0-react'
import { useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import JobDescriptionDialog from './JobDescriptionDialog'
import type { JobDetails } from './ApplicationWorkspace'

const careerbeacon = {
  homepage: 'https://www.careerbeacon.com/',
  logo: 'https://www.careerbeacon.com/favicon.ico',
}

type Job = JobDetails & {
  source: 'adzuna' | 'careerbeacon'
  location: string
  employment_type: string | null
  days_old: number | null
  posted_date: string | null
  salary_text: string | null
  salary_min: number | null
  salary_max: number | null
  salary_currency: string | null
}

export type JobSearch = { criteria: URLSearchParams; page: number; results: Job[] }

const postedDateFormat = new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeZone: 'UTC' })

function cleanDescription(description = '') {
  return description.replace(/\\+r\\+n|\\+[nr]/g, '\n').trim()
}

function formatSalary(job: Job) {
  if (job.salary_text) return job.salary_text
  const { salary_min: min, salary_max: max, salary_currency: currency } = job
  if (!currency || (min == null && max == null)) return undefined
  const money = new Intl.NumberFormat('en-CA', { style: 'currency', currency, maximumFractionDigits: 2, minimumFractionDigits: 0 })
  if (min != null && max != null) return min === max ? money.format(min) : money.formatRange(min, max)
  return min != null ? `From ${money.format(min)}` : `Up to ${money.format(max!)}`
}

const detailIcons = {
  company: 'M3 21V4l12-1v18M15 9h6v12M2 21h20M7 7h1m3 0h1m-5 4h1m3 0h1m-5 4h1m3 0h1m6-2h1m-1 4h1',
  hours: 'M12 6v6l4 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  location: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  salary: 'M2 6h20v12H2zM2 10a4 4 0 0 0 4-4m12 0a4 4 0 0 0 4 4M2 14a4 4 0 0 1 4 4m12 0a4 4 0 0 1 4-4M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
}

function JobDetail({ icon, children }: { icon: keyof typeof detailIcons; children: ReactNode }) {
  return (
    <span className={`job-detail job-detail-${icon}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={detailIcons[icon]} />
      </svg>
      <span>{children}</span>
    </span>
  )
}

function PostedDate({ job }: { job: Job }) {
  if (job.posted_date) {
    return <strong>Posted <time dateTime={job.posted_date}>{postedDateFormat.format(new Date(job.posted_date))}</time></strong>
  }
  if (job.days_old === null) return null
  return <strong>{job.days_old === 0 ? 'Posted today' : 'Posted ' + job.days_old + ' day' + (job.days_old === 1 ? '' : 's') + ' ago'}</strong>
}

export default function Jobs({ search, onSearch, onCreateResume }: {
  search?: JobSearch
  onSearch: (search: JobSearch) => void
  onCreateResume: (job: JobDetails, reviewDescription: boolean) => void
}) {
  const { getAccessTokenSilently } = useAuth0()
  const results = search?.results
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [error, setError] = useState('')
  const [externalSearch, setExternalSearch] = useState<string>()
  const [openingUrl, setOpeningUrl] = useState<string>()
  const descriptionDialog = useRef<HTMLDialogElement>(null)
  const [descriptionJob, setDescriptionJob] = useState<Job>()
  const [fullDescription, setFullDescription] = useState<string | null>(null)
  const pendingDescription = useRef<AbortController>(null)
  const pendingDetails = useRef<AbortController>(null)
  const pendingSearch = useRef<AbortController>(null)
  useEffect(() => () => {
    pendingDetails.current?.abort()
    pendingSearch.current?.abort()
    pendingDescription.current?.abort()
  }, [])

  async function loadJobs(criteria: URLSearchParams, page: number) {
    pendingSearch.current?.abort()
    const controller = new AbortController()
    pendingSearch.current = controller
    setStatus('loading')
    setExternalSearch(undefined)
    try {
      const token = await getAccessTokenSilently()
      const query = new URLSearchParams(criteria)
      query.set('page_number', String(page))
      const response = await fetch(`/api/v1/jobs?${query}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      })
      const data = await response.json()
      if (controller.signal.aborted) return
      if (!response.ok) {
        const detail = data.detail
        if (typeof detail?.search_url === 'string' && detail.search_url.startsWith('https://www.careerbeacon.com/en/search/')) {
          setExternalSearch(detail.search_url)
        }
        throw new Error(typeof detail === 'string' ? detail : detail?.message ?? 'Check your search criteria.')
      }
      onSearch({ criteria, page, results: data })
      setStatus('idle')
    } catch (error) {
      if (controller.signal.aborted) return
      setError(error instanceof Error ? error.message : 'The search could not be completed.')
      setStatus('error')
    }
  }

  async function fetchAdzunaDetails(url: string, token: string, signal?: AbortSignal) {
    const response = await fetch('/api/v1/jobs/adzuna/description', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal,
    })
    return response.ok ? await response.json() as { description: string; apply_url: string } : undefined
  }

  async function fetchJobDetails(job: Job, signal: AbortSignal) {
    const token = await getAccessTokenSilently()
    if (!token) return
    if (job.source === 'adzuna') return fetchAdzunaDetails(job.url, token, signal)

    const query = new URLSearchParams({ url: job.url })
    const response = await fetch(`/api/v1/jobs/careerbeacon/description?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    })
    return response.ok ? await response.json() as { description: string; apply_url?: string } : undefined
  }

  async function showDescription(job: Job) {
    pendingDescription.current?.abort()
    const controller = new AbortController()
    pendingDescription.current = controller
    setDescriptionJob(job)
    setFullDescription(null)
    descriptionDialog.current?.showModal()

    try {
      const details = await fetchJobDetails(job, AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]))
      if (!controller.signal.aborted) setFullDescription(cleanDescription(details?.description))
    } catch {
      if (!controller.signal.aborted) setFullDescription('')
    }
  }

  async function openJob(event: MouseEvent<HTMLAnchorElement>, job: Job) {
    if (job.source !== 'adzuna' || event.shiftKey || event.altKey) return
    if (event.type === 'auxclick' && event.button !== 1) return

    const tab = window.open('', '_blank')
    if (!tab) return
    event.preventDefault()
    tab.opener = null

    let destination = job.url
    try {
      const token = await getAccessTokenSilently()
      if (!token) return
      const details = await fetchAdzunaDetails(job.url, token, AbortSignal.timeout(10_000))
      const applyUrl = details?.apply_url ? URL.parse(details.apply_url) : null
      if (applyUrl?.protocol === 'https:' && ['adzuna.ca', 'www.adzuna.ca'].includes(applyUrl.hostname)) {
        destination = applyUrl.href
      }
    } catch {
      // Use the posting if the apply link is unavailable.
    } finally {
      if (!tab.closed) tab.location.replace(destination)
    }
  }

  async function createResume(job: Job) {
    if (pendingDetails.current) return
    const controller = new AbortController()
    pendingDetails.current = controller
    setOpeningUrl(job.url)
    let description = cleanDescription(job.description)
    let applyUrl: string | undefined
    let reviewDescription = job.source === 'adzuna' || !description
    try {
      if (reviewDescription) {
        const details = await fetchJobDetails(job, controller.signal)
        if (job.source === 'adzuna' && typeof details?.apply_url === 'string') {
          applyUrl = details.apply_url || undefined
        }
        const fetchedDescription = cleanDescription(details?.description)
        if (fetchedDescription) {
          description = fetchedDescription
          reviewDescription = false
        }
      }
    } catch {
      // The editor still opens so the user can complete details from the posting.
    } finally {
      pendingDetails.current = null
      if (!controller.signal.aborted) {
        setOpeningUrl(undefined)
        const { title, company } = job
        const postingUrl = job.source === 'adzuna' ? URL.parse(job.url) : null
        if (postingUrl) {
          for (const parameter of ['utm_medium', 'utm_source', 'se', 'v']) {
            postingUrl.searchParams.delete(parameter)
          }
        }
        onCreateResume({ title, company, url: applyUrl ?? postingUrl?.href ?? job.url, description }, reviewDescription)
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const criteria = new URLSearchParams()
    for (const [name, value] of fields) {
      const field = String(value).trim()
      if (field) criteria.set(name, field)
    }
    void loadJobs(criteria, 1)
  }

  return (
    <section className="jobs-section" aria-labelledby="jobs-heading">
      <h1 id="jobs-heading">Job search</h1>
      <form className="job-search" onSubmit={submit}>
        <label>Job title or keyword<input name="keyword" defaultValue={search?.criteria.get('keyword') ?? ''} placeholder="Software Developer" required maxLength={100} /></label>
        <label>Location<input name="location" defaultValue={search?.criteria.get('location') ?? ''} placeholder="Dieppe, NB" required maxLength={100} /></label>
        <label>Employment type
          <select name="employment_type" defaultValue={search?.criteria.get('employment_type') ?? 'all'}>
            <option value="all">All employment types</option>
            <option value="full-time">Full-time</option>
            <option value="part-time">Part-time</option>
          </select>
        </label>
        <label>Date posted
          <select name="max_days_old" defaultValue={search?.criteria.get('max_days_old') ?? ''}>
            <option value="">All dates</option>
            <option value="15">Last 15 days</option>
            <option value="30">Last 30 days</option>
          </select>
        </label>
        <button className="primary" disabled={status === 'loading' || Boolean(openingUrl)}>Search</button>
      </form>
      {status === 'loading' && <p role="status">Searching jobs.</p>}
      {status === 'error' && (
        <div>
          <p role="alert">{error}</p>
          {externalSearch && <a href={externalSearch} target="_blank" rel="noopener noreferrer">Open this search on CareerBeacon</a>}
        </div>
      )}
      {results && status !== 'loading' && (
        <>
          {results.length === 0 ? <p role="status">No job listings found on this page.</p> : (
            <ul className="job-results" aria-label="Job listings">
              {results.map(job => {
                const salary = formatSalary(job)
                return (
                  <li key={job.url}>
                    <h2>
                      <a href={job.url} target="_blank" rel="noopener noreferrer"
                        onClick={event => void openJob(event, job)}
                        onAuxClick={event => void openJob(event, job)}>
                        {job.title}
                      </a>
                    </h2>
                    {(job.company || job.employment_type || job.location || salary) && (
                      <div className="job-card-details">
                        {job.company && <JobDetail icon="company">{job.company}</JobDetail>}
                        {job.employment_type && <JobDetail icon="hours">{job.employment_type}</JobDetail>}
                        {job.location && <JobDetail icon="location">{job.location}</JobDetail>}
                        {salary && <JobDetail icon="salary"><span className="job-detail-label">Salary: </span>{salary}</JobDetail>}
                      </div>
                    )}
                    {(job.posted_date || job.days_old !== null) && <p><PostedDate job={job} /></p>}
                    <p>
                      {cleanDescription(job.description)}{' '}
                      <button type="button" className="job-description-link" aria-haspopup="dialog"
                        onClick={() => void showDescription(job)}>
                        See full description
                      </button>
                    </p>
                    <div className="job-result-actions">
                      {job.source === 'careerbeacon' && (
                        <a className="job-source" href={careerbeacon.homepage} target="_blank" rel="noopener noreferrer">
                          <img src={careerbeacon.logo} alt="" />
                          <span>CareerBeacon</span>
                        </a>
                      )}
                      <button className="primary" type="button" disabled={Boolean(openingUrl)} onClick={() => void createResume(job)}>
                        {openingUrl === job.url ? 'Loading job details…' : 'Create resume'}
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {search && (search.page > 1 || results.length > 0) && (
            <nav className="job-pagination" aria-label="Job results pages">
              <button disabled={search.page === 1 || Boolean(openingUrl)} onClick={() => void loadJobs(search.criteria, search.page - 1)}>Previous</button>
              <span>Page {search.page}</span>
              <button disabled={search.page === 10 || results.length === 0 || Boolean(openingUrl)} onClick={() => void loadJobs(search.criteria, search.page + 1)}>Next</button>
            </nav>
          )}
        </>
      )}
      <JobDescriptionDialog dialogRef={descriptionDialog}
        title={descriptionJob?.title} description={fullDescription} url={descriptionJob?.url}
        onClose={() => pendingDescription.current?.abort()}
        details={descriptionJob ? [
          ['Company', descriptionJob.company],
          ['Location', descriptionJob.location],
          ['Employment type', descriptionJob.employment_type],
          ['Salary', formatSalary(descriptionJob)],
        ] : []}
        postedDate={descriptionJob && <PostedDate job={descriptionJob} />} />
    </section>
  )
}
