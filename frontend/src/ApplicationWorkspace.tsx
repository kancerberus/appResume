import { useAuth0 } from '@auth0/auth0-react'
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { MIN_SKILLS, MIN_SUMMARY_LENGTH, summaryLength } from './profileRequirements'
import { renderTemplate, type DocumentTemplate, type DocumentKind, type ResumePreview, type CoverLetterPreview } from './documentTemplates'
import JobDescriptionDialog from './JobDescriptionDialog'
import ResumeEditor from './ResumeEditor'
import './ApplicationWorkspace.css'

const documents = ['Resume', 'Cover letter'] as const
type DocumentStatus = 'idle' | 'generating' | 'ready'
export type JobDetails = { title: string; company: string; url: string; description: string }
type Application = JobDetails & { resume: ResumePreview | null; letter: CoverLetterPreview | null; id: string; saved: string; template: DocumentTemplate; documents: DocumentKind[] }

const emptyJob = { title: '', company: '', url: '', description: '' }
const maxDescriptionLength = 10_000
const maxTitleAndCompanyLength = 120
const maxPostingUrlLength = 2_000

function validPostingUrl(value: string) {
  if (!value.trim()) return true
  const url = URL.parse(value.trim())
  return url !== null && (url.protocol === 'https:' || url.protocol === 'http:')
}
export function ApplicationWorkspace({ applied, onNavigate, initialJob, reviewDescription }: { applied: boolean; initialJob?: JobDetails; reviewDescription?: boolean; onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  const { getAccessTokenSilently } = useAuth0()
  const [profileStatus, setProfileStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [profileAttempt, setProfileAttempt] = useState(0)
  const [resume, setResume] = useState<ResumePreview>()
  const [letter, setLetter] = useState<CoverLetterPreview>()
  const [documentErrors, setDocumentErrors] = useState<Partial<Record<DocumentKind, string>>>({})
  const [job, setJob] = useState<JobDetails>(initialJob ?? emptyJob)
  const [templates, setTemplates] = useState<DocumentTemplate[]>()
  const [templateSlug, setTemplateSlug] = useState('')
  const [templateError, setTemplateError] = useState('')
  const [templateAttempt, setTemplateAttempt] = useState(0)
  const [previewKind, setPreviewKind] = useState<DocumentKind>('Resume')
  const template = templates?.find(option => option.slug === templateSlug) ?? templates?.[0]
  const [status, setStatus] = useState<Record<DocumentKind, DocumentStatus>>({ Resume: 'idle', 'Cover letter': 'idle' })
  const [saved, setSaved] = useState<Application[]>([])
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [applicationsStatus, setApplicationsStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [applicationsAttempt, setApplicationsAttempt] = useState(0)
  const [draftId, setDraftId] = useState<string>()
  const [savedDraft, setSavedDraft] = useState<Application>()
  const [editingDraft, setEditingDraft] = useState(false)
  const [editingId, setEditingId] = useState<string>()
  const [resumeSaved, setResumeSaved] = useState('')
  const [selectedId, setSelectedId] = useState<string>()
  const [preferredDocument, setSelectedDocument] = useState<DocumentKind>('Resume')
  const [query, setQuery] = useState('')
  const [feedback, setFeedback] = useState('')
  const templateDialog = useRef<HTMLDialogElement>(null)
  const descriptionDialog = useRef<HTMLDialogElement>(null)
  const [downloading, setDownloading] = useState<DocumentKind>()
  const [downloadError, setDownloadError] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const selected = saved.find(application => application.id === selectedId) ?? saved[0]
  const selectedDocument = selected?.documents.includes(preferredDocument) ? preferredDocument : selected?.documents[0]
  const postingUrl = selected?.url.trim() ?? ''

  const visible = saved.filter(application => `${application.title} ${application.company}`.toLowerCase().includes(query.trim().toLowerCase()))
  const fields = [['title', 'Job title'], ['company', 'Company'], ['url', 'Job URL']] as const
  const descriptionWords = job.description.match(/\p{L}+/gu) ?? []
  const descriptionLength = Array.from(job.description).length
  const usingImportedPreview = Boolean(reviewDescription && initialJob && job.description.trim() === initialJob.description.trim())
  const descriptionTooLong = descriptionLength > maxDescriptionLength
  const postingUrlTooLong = Array.from(job.url.trim()).length > maxPostingUrlLength
  const validJobDetails = Boolean(job.title.trim() && job.company.trim()) &&
    !postingUrlTooLong && validPostingUrl(job.url) && new Set(descriptionWords.map(word => word.toLowerCase())).size >= 10 &&
    !descriptionTooLong && !usingImportedPreview
  const generating = Object.values(status).includes('generating')

  useEffect(() => {
    if (applied) return
    const controller = new AbortController()

    async function checkProfile() {
      try {
        const token = await getAccessTokenSilently()
        const response = await fetch('/api/v1/me/resume-profile', {
          headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
        })
        if (!response.ok) throw new Error('Profile unavailable')
        const profile = await response.json()
        if (controller.signal.aborted) return
        const hasContent = profile && summaryLength(profile.summary ?? '') >= MIN_SUMMARY_LENGTH && profile.skills?.length >= MIN_SKILLS
        setProfileStatus(hasContent ? 'ready' : 'missing')
      } catch {
        if (!controller.signal.aborted) setProfileStatus('error')
      }
    }

    void checkProfile()
    return () => controller.abort()
  }, [applied, getAccessTokenSilently, profileAttempt])

  useEffect(() => {
    const controller = new AbortController()

    async function loadTemplates() {
      try {
        const token = await getAccessTokenSilently()
        const response = await fetch('/api/v1/document-templates', {
          headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
        })
        if (!response.ok) throw new Error()
        const options: DocumentTemplate[] = await response.json()
        if (!controller.signal.aborted) setTemplates(options)
      } catch {
        if (!controller.signal.aborted) setTemplateError('Unable to load document templates.')
      }
    }

    void loadTemplates()
    return () => controller.abort()
  }, [getAccessTokenSilently, templateAttempt])

  useEffect(() => {
    if (!applied || saving) return
    const controller = new AbortController()

    async function loadApplications() {
      try {
        const token = await getAccessTokenSilently()
        const response = await fetch('/api/v1/job-applications', {
          headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
        })
        if (!response.ok) throw new Error()
        const applications: Application[] = await response.json()
        if (controller.signal.aborted) return
        setSaved(applications)
        setApplicationsStatus('ready')
      } catch {
        if (!controller.signal.aborted) setApplicationsStatus('error')
      }
    }

    void loadApplications()
    return () => controller.abort()
  }, [applied, saving, getAccessTokenSilently, applicationsAttempt])

  function updateJob(field: keyof JobDetails, value: string) {
    setJob(current => ({ ...current, [field]: value }))
    clearDocuments()
    setFeedback('')
  }

  function clearDocuments() {
    setResume(undefined)
    setLetter(undefined)
    setDocumentErrors({})
    setStatus({ Resume: 'idle', 'Cover letter': 'idle' })
  }

  async function generate(kind: DocumentKind) {
    if (profileStatus !== 'ready' || !template || generating || !validJobDetails || !form.current?.reportValidity()) return
    setFeedback('')
    setDocumentErrors(current => ({ ...current, [kind]: undefined }))
    setStatus(current => ({ ...current, [kind]: 'generating' }))
    try {
      const token = await getAccessTokenSilently()
      const response = await fetch(kind === 'Resume' ? '/api/v1/resumes/generate' : '/api/v1/cover-letters/generate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          job_title: job.title.trim(),
          company: job.company.trim(),
          job_description: job.description.trim(),
        }),
      })
      const data = await response.json()
      if (response.status === 409) setProfileStatus('missing')
      if (!response.ok) {
        throw new Error(typeof data.detail === 'string' ? data.detail : 'Check the job details and your profile.')
      }
      if (kind === 'Resume') setResume(data)
      else setLetter(data)
      setStatus(current => ({ ...current, [kind]: 'ready' }))
    } catch (error) {
      setDocumentErrors(current => ({ ...current, [kind]: error instanceof Error ? error.message : 'Unable to create the document.' }))
      setStatus(current => ({ ...current, [kind]: (kind === 'Resume' ? resume : letter) ? 'ready' : 'idle' }))
    }
  }

  async function download(kind: DocumentKind, format: DocumentTemplate, application: { resume?: ResumePreview | null; letter?: CoverLetterPreview | null }) {
    if (downloading) return
    setDownloading(kind)
    setDownloadError('')
    try {
      const token = await getAccessTokenSilently()
      const html = renderTemplate(format, kind, application.resume ?? undefined, application.letter ?? undefined)
      const response = await fetch('/api/v1/document-templates/pdf', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ html }),
      })
      if (!response.ok) throw new Error('Unable to download the PDF. Please try again.')
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = kind === 'Resume' ? 'resume.pdf' : 'cover-letter.pdf'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setDownloadError('Unable to download the PDF. Please try again.')
    } finally {
      setDownloading(undefined)
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (profileStatus !== 'ready' || !template || saving || generating || !documents.some(kind => status[kind] === 'ready')) return
    const id = draftId ?? crypto.randomUUID()
    setDraftId(id)
    setSaving(true)
    setFeedback('')
    setSaveError('')
    try {
      const token = await getAccessTokenSilently()
      const response = await fetch('/api/v1/job-applications/' + id, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...job, url: job.url.trim(), template_slug: template.slug,
          resume: status.Resume === 'ready' ? resume : undefined,
          letter: status['Cover letter'] === 'ready' ? letter : undefined,
        }),
      })
      if (!response.ok) {
        const error = await response.json().catch(() => null)
        throw new Error(typeof error?.detail === 'string' ? error.detail : 'Check the job details and try saving again.')
      }
      const application: Application = await response.json()
      setSavedDraft(application)
      setResume(application.resume ?? undefined)
      setLetter(application.letter ?? undefined)
      setSaved(current => [application, ...current.filter(item => item.id !== id)])
      setSelectedId(id)
      setSelectedDocument(application.documents[0])
      setQuery('')
      setFeedback('Application saved.')
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Unable to save the application.')
    } finally {
      setSaving(false)
    }
  }

  async function saveEditedResume(id: string, editedResume: ResumePreview, templateSlug?: string) {
    const token = await getAccessTokenSilently()
    const response = await fetch('/api/v1/job-applications/' + id + '/resume', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...editedResume, template_slug: templateSlug }),
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data) {
      const detail = data?.detail
      const issue = Array.isArray(detail) ? detail[0] : undefined
      const message = issue?.loc?.slice(1).join(' / ')
      throw new Error(typeof detail === 'string' ? detail : issue && message
        ? `${message.replaceAll('_', ' ')}. ${issue.msg}`
        : 'Unable to save the resume. Please try again.')
    }
    const application: Application = data
    setSaved(current => [application, ...current.filter(item => item.id !== id)])
    setSelectedId(id)
    setSelectedDocument('Resume')
    setEditingId(undefined)
    setResumeSaved('Resume updated.')
  }

  if (!applied && editingDraft && resume && template) {
    return <ResumeEditor draftMode title={job.title} company={job.company}
      resume={resume} template={template} templates={templates}
      onCancel={() => setEditingDraft(false)}
      onSave={(editedResume, editedTemplateSlug) => {
        setResume(editedResume)
        if (editedTemplateSlug) setTemplateSlug(editedTemplateSlug)
        setDocumentErrors(current => ({ ...current, Resume: undefined }))
        setSaveError('')
        setFeedback('Draft updated. Save the application to keep your changes.')
        setEditingDraft(false)
      }} />
  }

  const editing = applied ? saved.find(application => application.id === editingId) : undefined
  if (editing?.resume) {
    return <ResumeEditor key={editing.id} title={editing.title} company={editing.company}
      resume={editing.resume} template={editing.template} templates={templates} onCancel={() => setEditingId(undefined)}
      onSave={(editedResume, templateSlug) => saveEditedResume(editing.id, editedResume, templateSlug)} />
  }

  return applied ? (
    <div className="applications-layout">
      <aside className="saved-list" aria-label="Saved applications">
        <input type="search" aria-label="Search saved jobs" placeholder="Search saved jobs" value={query}
          onChange={event => setQuery(event.target.value)} />
        {applicationsStatus === 'loading' && <p role="status">Loading saved applications…</p>}
        {applicationsStatus === 'error' && <div>
          <p role="alert">Unable to load saved applications.</p>
          <button type="button" onClick={() => {
            setApplicationsStatus('loading')
            setApplicationsAttempt(value => value + 1)
          }}>Try again</button>
        </div>}
        {applicationsStatus === 'ready' && visible.length === 0 && (
          <p>{saved.length ? 'No matching applications.' : 'No saved applications yet.'}</p>
        )}
        {visible.map(application => (
          <button key={application.id} type="button" aria-pressed={selected?.id === application.id} onClick={() => {
            setResumeSaved('')
            setDownloadError('')
            setSelectedId(application.id)
            setSelectedDocument(application.documents[0])
          }}>
            <strong>{application.title}</strong>
            <span>{application.company}</span>
            <small>Saved {new Date(application.saved).toLocaleDateString()}</small>
          </button>
        ))}
      </aside>
      {selected && (
        <article className="application-detail">
          <div className="application-row">
            <div><h2>{selected.title}</h2><p>{selected.company}</p></div>
            {selected.resume && <button type="button" onClick={() => {
              setResumeSaved('')
              setEditingId(selected.id)
            }}>Edit resume</button>}
            <button type="button" onClick={() => descriptionDialog.current?.showModal()}>View job description</button>
            {/^https?:\/\//i.test(postingUrl) && (
              <a className="posting-link" href={postingUrl} target="_blank" rel="noopener noreferrer">Open job posting</a>
            )}
          </div>
          {resumeSaved && <p role="status">{resumeSaved}</p>}
          <JobDescriptionDialog dialogRef={descriptionDialog} title={selected.title}
            description={selected.description} url={validPostingUrl(postingUrl) ? postingUrl : undefined}
            details={ [['Company', selected.company]] } />

          <section className="application-section">
            <h3>Application documents</h3>
            <div className="document-grid">
              {selected.documents.map(kind => (
                <button key={kind} type="button" aria-pressed={selectedDocument === kind}
                  onClick={() => setSelectedDocument(kind)}>{kind} · Preview</button>
              ))}
            </div>
            {selectedDocument && <>
              <DocumentPreview kind={selectedDocument} template={selected.template} resume={selected.resume ?? undefined} letter={selected.letter ?? undefined} />
              <div className="document-download-actions">
                <button className="document-download" type="button" disabled={Boolean(downloading)}
                  onClick={() => void download(selectedDocument, selected.template, selected)}>
                  {downloading === selectedDocument ? 'Preparing PDF.' : `Download ${selectedDocument.toLowerCase()} PDF`}
                </button>
              </div>
            </>}
            {downloadError && <p role="alert">{downloadError}</p>}
          </section>
        </article>
      )}
    </div>
  ) : (
    <form className="application-builder" ref={form} onSubmit={save}>
      {profileStatus === 'loading' && <p className="jobs-profile-notice" role="status">Checking your résumé profile…</p>}
      {profileStatus === 'missing' && (
        <p className="jobs-profile-notice" role="status">
          Save a summary of at least {MIN_SUMMARY_LENGTH} characters and {MIN_SKILLS} distinct skills in <a href="/app?section=profile" onClick={onNavigate}>Profile</a> to create job application documents.
        </p>
      )}
      {profileStatus === 'error' && (
        <div className="jobs-profile-notice">
          <p role="alert">Unable to check your résumé profile.</p>
          <button type="button" onClick={() => {
            setProfileStatus('loading')
            setProfileAttempt(attempt => attempt + 1)
          }}>Try again</button>
        </div>
      )}
      <fieldset className="jobs-profile-fields" disabled={profileStatus !== 'ready' || saving}>
      <section className="application-section">
        <h2>Job details</h2>
        <div className="details-grid">
          {fields.map(([field, label]) => (
            <label key={field}>{label}{field === 'url' && ' (optional)'}<input type={field === 'url' ? 'url' : 'text'} disabled={generating} maxLength={field === 'url' ? undefined : maxTitleAndCompanyLength} required={field !== 'url'}
              placeholder={field === 'url' ? 'https://…' : undefined} value={job[field]}
              onChange={event => updateJob(field, event.target.value)} />
              {field === 'url' && !validPostingUrl(job.url) && <small>Enter an http:// or https:// URL, or leave this blank.</small>}
              {field === 'url' && postingUrlTooLong && <small>Use a URL of 2,000 characters or fewer, or leave this blank.</small>}
            </label>
          ))}
        </div>
        <label>Job description<textarea rows={4} disabled={generating} required placeholder="Paste the job description here"
          aria-invalid={descriptionTooLong || usingImportedPreview} aria-describedby="job-description-help" value={job.description} onChange={event => updateJob('description', event.target.value)} /></label>
        <small id="job-description-help">
          Use at least 10 different words. {descriptionLength.toLocaleString()} / {maxDescriptionLength.toLocaleString()} characters.
          {usingImportedPreview && (
            <>
              {' The search provider supplies only a preview or no description. Replace this text with the full job description'}
              {job.url.trim() && validPostingUrl(job.url)
                ? <> from the <a href={job.url} target="_blank" rel="noopener noreferrer">original posting</a>.</>
                : '.'}
            </>
          )}
          {descriptionTooLong && ' Shorten the description to enable document creation.'}
        </small>
      </section>
      <section className="application-section">
        <div className="application-row">
          <div><h2>Application documents</h2><p>Choose a template for your résumé and cover letter.</p></div>
          <button type="button" disabled={!template} onClick={() => templateDialog.current?.showModal()}>Preview template</button>
        </div>
        {templateError ? (
          <p role="alert">{templateError} <button type="button" onClick={() => {
            setTemplateError('')
            setTemplateAttempt(value => value + 1)
          }}>Try again</button></p>
        ) : !templates ? <p role="status">Loading templates…</p> : templates.length === 0 ? (
          <p role="status">No document templates are available.</p>
        ) : (
          <div className="template-list document-template-list" aria-label="Document templates">
            {templates.map(option => (
              <button key={option.slug} type="button" aria-pressed={template?.slug === option.slug}
                onClick={() => setTemplateSlug(option.slug)}>
                <span className="template-page-thumbnail" aria-hidden="true">
                  <iframe title={option.name + ' thumbnail'} sandbox="" tabIndex={-1}
                    srcDoc={renderTemplate(option, 'Resume')} />
                </span>
                {option.name}
              </button>
            ))}
          </div>
        )}
        <dialog ref={templateDialog} className="template-dialog document-template-dialog">
          <div className="application-row"><h2>{template?.name} preview</h2><button type="button" onClick={() => templateDialog.current?.close()}>Close</button></div>
          <div className="application-row">
            {documents.map(kind => (
              <button key={kind} type="button" aria-pressed={previewKind === kind} onClick={() => setPreviewKind(kind)}>{kind}</button>
            ))}
          </div>
          {template && <DocumentPreview kind={previewKind} template={template} resume={resume} letter={letter} />}
        </dialog>
        <div className="document-grid builder-document-grid">
          {documents.map(kind => (
            <article className="document-card" key={kind}>
              <div className="application-row">
                <h3>{kind}</h3>
                <button type="button" disabled={!template || generating || !validJobDetails} onClick={() => void generate(kind)}>Create {kind.toLowerCase()}</button>
              </div>
              {status[kind] !== 'idle' && (
                <div className="document-progress" role="status">
                  <progress aria-label={`${kind} creation`} max={100} value={status[kind] === 'ready' ? 100 : undefined} />
                  {status[kind] === 'ready' ? 'Ready' : `Creating ${kind.toLowerCase()}…`}
                </div>
              )}
              {documentErrors[kind] && <p role="alert">{documentErrors[kind]}</p>}
              {status[kind] === 'ready' && template ? <DocumentPreview kind={kind} template={template} resume={resume} letter={letter} /> : <div className="document-empty">Preview will appear here</div>}
              {template && status[kind] === 'ready' && (kind === 'Resume' ? resume : letter) && (
                  <div className="document-download-actions">
                    <button className="document-download" type="button" disabled={Boolean(downloading)}
                      aria-label={`Download ${kind.toLowerCase()} PDF`}
                      onClick={() => void download(kind, template, { resume, letter })}>
                      {downloading === kind ? 'Preparing PDF…' : 'Download PDF'}
                    </button>
                  </div>
                )}
            </article>
          ))}
        </div>
      </section>
      {saveError && <p role="alert">{saveError}</p>}
      {downloadError && <p role="alert">{downloadError}</p>}
      <div className="application-actions">
        <span role="status">{feedback}</span>
        <div className="application-save-actions">
          {savedDraft && <button type="button" disabled={generating} onClick={() => {
            setJob(emptyJob)
            clearDocuments()
            setDraftId(undefined)
            setSavedDraft(undefined)
            setSaveError('')
            setFeedback('')
          }}>New application</button>}
          <button className="primary" disabled={!template || generating || !documents.some(kind => status[kind] === 'ready')}>{saving ? 'Saving…' : 'Save'}</button>
          <button type="button" disabled={!resume || !template || generating || saving || status.Resume !== 'ready'}
            onClick={() => setEditingDraft(true)}>Edit resume</button>
        </div>
      </div>
      </fieldset>
    </form>
  )
}

function DocumentPreview({ kind, template, resume, letter }: { kind: DocumentKind; template: DocumentTemplate; resume?: ResumePreview; letter?: CoverLetterPreview }) {
  return (
    <div className="document-viewer">
      <div className="viewer-toolbar"><span>{!(kind === 'Resume' ? resume : letter) && 'Sample · '}{kind} · {template.name}</span></div>
      <iframe className="template-document-frame" title={kind + ' preview'} sandbox=""
        srcDoc={renderTemplate(template, kind, resume, letter)} />
    </div>
  )
}




