import { useAuth0 } from '@auth0/auth0-react'
import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react'
import { MIN_SKILLS, MIN_SUMMARY_LENGTH, summaryLength } from './profileRequirements'
import './ResumeProfile.css'

type Entry = { title: string; organization: string; start_date: string; end_date: string; description: string }
type EditableEntry = Entry & { key: string }
type Certification = { title: string; issuer: string; date: string }
type EditableCertification = Certification & { key: string }
type Section = 'work' | 'education'
type Profile = {
  name: string; email: string; phone: string; city: string; province: string; country: string
  summary: string; skills: string[]; work: Entry[]; education: Entry[]; certifications?: Certification[]; reference: string
}
type Draft = Omit<Profile, Section | 'certifications'> & Record<Section, EditableEntry[]> & { certifications: EditableCertification[] }

const personal = [
  ['name', 'Name', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'],
  ['city', 'City', 'text'], ['province', 'Province', 'text'], ['country', 'Country', 'text'],
] as const
const blank: Profile = {
  name: '', email: '', phone: '', city: '', province: '', country: '',
  summary: '', skills: [], work: [], education: [], reference: '',
}
const certificationKeys = (entries: Certification[] = []) => entries.map(entry => ({ ...entry, key: crypto.randomUUID() }))
const emptyEntry: Entry = { title: '', organization: '', start_date: '', end_date: '', description: '' }
const skillPattern = /^[\p{L}\p{N}_+#./&()-]+(?: [\p{L}\p{N}_+#./&()-]+){0,5}$/u

export default function ResumeProfile({ name, email }: { name?: string; email?: string }) {
  const { getAccessTokenSilently } = useAuth0()
  const [profile, setProfile] = useState<Draft>()
  const [attempt, setAttempt] = useState(0)
  const [skill, setSkill] = useState('')
  const [skillError, setSkillError] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [importText, setImportText] = useState('')
  const [importFile, setImportFile] = useState<File>()
  const [fileInputKey, setFileInputKey] = useState(0)
  const [importMessage, setImportMessage] = useState('')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const token = await getAccessTokenSilently()
        const response = await fetch('/api/v1/me/resume-profile', {
          headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
        })
        if (!response.ok) throw new Error('Unable to load the résumé profile.')
        const saved: Profile | null = await response.json()
        const value = saved ?? { ...blank, name: name ?? '', email: email ?? '' }
        const withKeys = (entries: Entry[]) => entries.map(entry => ({ ...entry, key: crypto.randomUUID() }))
        if (!controller.signal.aborted) setProfile({ ...value, work: withKeys(value.work), education: withKeys(value.education), certifications: certificationKeys(value.certifications) })
      } catch {
        if (!controller.signal.aborted) setError('Unable to load the résumé profile.')
      }
    }

    void load()
    return () => controller.abort()
  }, [attempt, email, getAccessTokenSilently, name])

  if (!profile) return error ? (
    <div className="resume-profile"><p role="alert">{error}</p><button onClick={() => {
      setError('')
      setAttempt(value => value + 1)
    }}>Try again</button></div>
  ) : <p className="resume-profile" role="status">Loading profile…</p>

  const canSave = summaryLength(profile.summary) >= MIN_SUMMARY_LENGTH && profile.skills.length >= MIN_SKILLS

  function update(values: Partial<Draft>) {
    setProfile(current => current && { ...current, ...values })
    setMessage('')
  }

  function addSkill(current: Draft) {
    const value = skill.trim().replace(/\s+/g, ' ')
    if (!value) return
    if (!skillPattern.test(value) || !/[\p{L}\p{N}]/u.test(value) || value.endsWith('.') || value.length > 50) {
      setSkillError('Enter one skill name, up to six words and 50 characters.')
      return
    }
    if (current.skills.some(item => item.toLowerCase() === value.toLowerCase())) {
      setSkillError('That skill is already in your profile.')
      return
    }
    if (current.skills.length >= 50) {
      setSkillError('Add up to 50 skills.')
      return
    }
    update({ skills: [...current.skills, value] })
    setSkill('')
    setSkillError('')
  }

  function handleSkillKey(event: KeyboardEvent<HTMLInputElement>, current: Draft) {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      addSkill(current)
    }
  }

  async function importResume(current: Draft) {
    setImportError('')
    setImportMessage('')
    setMessage('')
    if (importFile && importFile.size > 5 * 1024 * 1024) {
      setImportError('Choose a file smaller than 5 MB.')
      return
    }
    setImporting(true)
    try {
      const token = await getAccessTokenSilently()
      const headers = new Headers({ Authorization: `Bearer ${token}` })
      if (importFile) headers.set('X-Resume-Filename', encodeURIComponent(importFile.name))
      const response = await fetch('/api/v1/me/resume-profile/import', {
        method: 'POST', headers, body: importFile ?? importText.trim(),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => null)
        throw new Error(typeof data?.detail === 'string' ? data.detail : 'Unable to convert the résumé.')
      }
      const result: Omit<Profile, 'reference'> = await response.json()
      const withKeys = (entries: Entry[]) => entries.map(entry => ({ ...entry, key: crypto.randomUUID() }))
      setProfile({
        ...current,
        name: result.name || current.name,
        email: result.email || current.email,
        phone: result.phone || current.phone,
        city: result.city || current.city,
        province: result.province || current.province,
        country: result.country || current.country,
        summary: result.summary || current.summary,
        skills: result.skills.length ? result.skills : current.skills,
        work: result.work.length ? withKeys(result.work) : current.work,
        education: result.education.length ? withKeys(result.education) : current.education,
        certifications: result.certifications?.length ? certificationKeys(result.certifications) : current.certifications,
      })
      setImportMessage('Résumé imported. Review the fields and dates, then save your profile.')
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Unable to convert the résumé.')
    } finally {
      setImporting(false)
    }
  }

  async function save(event: FormEvent<HTMLFormElement>, current: Draft) {
    event.preventDefault()
    if (!canSave) return
    setMessage('')
    setError('')
    if (skill.trim()) {
      setSkillError('Add or clear the skill before saving.')
      return
    }
    setSaving(true)
    try {
      const token = await getAccessTokenSilently()
      const withoutKeys = (entries: EditableEntry[]): Entry[] => entries.map(
        ({ title, organization, start_date, end_date, description }) => ({ title, organization, start_date, end_date, description }),
      )
      const response = await fetch('/api/v1/me/resume-profile', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...current, work: withoutKeys(current.work), education: withoutKeys(current.education),
          certifications: current.certifications.map(({ title, issuer, date }) => ({ title, issuer, date })) }),
      })
      if (response.status === 422) {
        const { detail } = await response.json()
        throw new Error(Array.isArray(detail) ? detail.map(item => `${item.loc.slice(1).join(' ')} — ${item.msg}`).join(' · ') : 'Check your profile fields.')
      }
      if (!response.ok) throw new Error('Unable to save the résumé profile.')
      const saved: Profile = await response.json()
      setProfile({
        ...saved,
        certifications: certificationKeys(saved.certifications),
        work: saved.work.map((entry, index) => ({ ...entry, key: current.work[index].key })),
        education: saved.education.map((entry, index) => ({ ...entry, key: current.education[index].key })),
      })
      setMessage('Profile saved.')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save the résumé profile.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="resume-profile" onSubmit={event => void save(event, profile)}>
      <fieldset disabled={saving || importing} className="profile-grid">
        <section className="profile-card">
          <h2>Import your résumé</h2>
          <p className="import-help">Paste your résumé or upload a PDF or Word (.docx) file. Converting fills or replaces the fields found in the résumé. You can review them before saving.</p>
          <label>Paste your résumé here to import
            <textarea rows={5} maxLength={20000} disabled={Boolean(importFile)} value={importText}
              onChange={event => setImportText(event.target.value)} />
          </label>
          <div className="profile-row import-actions">
            <label>Or upload a file<input key={fileInputKey} type="file" accept=".pdf,.docx" disabled={Boolean(importText.trim())}
              onChange={event => setImportFile(event.target.files?.[0])} /></label>
            {importFile && <button type="button" onClick={() => {
              setImportFile(undefined)
              setFileInputKey(key => key + 1)
              setImportError('')
            }}>Remove file</button>}
            <button className="primary" type="button" disabled={!importFile && !importText.trim()}
              onClick={() => void importResume(profile)}>{importing ? 'Converting…' : 'Convert résumé'}</button>
          </div>
          {importMessage && <p role="status">{importMessage}</p>}
          {importError && <p role="alert">{importError}</p>}
          {importing && <p role="status">Extracting résumé details…</p>}
        </section>
        <section className="profile-card">
          <h2>Personal information</h2>
          <div className="profile-fields">
            {personal.map(([field, label, type]) => (
              <label key={field}>{label}<input type={type} value={profile[field]} required
                maxLength={field === 'phone' ? 40 : field === 'email' ? 254 : 150}
                onChange={event => update({ [field]: event.target.value })} /></label>
            ))}
          </div>
        </section>
        <section className="profile-card">
          <label><span className="profile-heading">Professional summary</span>
            <textarea rows={4} maxLength={4000} aria-describedby="summary-help" value={profile.summary}
              onChange={event => update({ summary: event.target.value })} />
            <small id="summary-help">{summaryLength(profile.summary)} characters · Minimum {MIN_SUMMARY_LENGTH}</small>
          </label>
        </section>
        <section className="profile-card">
          <h2>Skills</h2>
          <ul className="skill-list">{profile.skills.map(item => (
            <li key={item}>{item}<button type="button" aria-label={`Remove ${item}`}
              onClick={() => update({ skills: profile.skills.filter(value => value !== item) })}>×</button></li>
          ))}</ul>
          <div className="profile-row">
            <input aria-label="Skill name" placeholder="Type a skill" value={skill} maxLength={50}
              aria-describedby="skill-help" onKeyDown={event => handleSkillKey(event, profile)}
              onChange={event => { setSkill(event.target.value); setSkillError('') }} />
            <button className="primary" type="button" onClick={() => addSkill(profile)}>Add</button>
          </div>
          <p id="skill-help">Add at least {MIN_SKILLS} skills, one at a time. Examples include Customer Service, Inventory Management, First Aid and Java. ({profile.skills.length} added)</p>
          {skillError && <p role="alert">{skillError}</p>}
        </section>
        <HistorySection section="work" entries={profile.work} onChange={work => update({ work })} />
        <HistorySection section="education" entries={profile.education} onChange={education => update({ education })} />
        <section className="profile-card">
          <div className="profile-row">
            <h2>Certifications &amp; Training</h2>
            <button className="primary" type="button" disabled={profile.certifications.length >= 30 || profile.certifications.some(entry => !entry.title.trim())}
              onClick={() => update({ certifications: [...profile.certifications, ...certificationKeys([{ title: '', issuer: '', date: '' }])] })}>
              + Add certification or training
            </button>
          </div>
          {profile.certifications.map((entry, index) => (
            <fieldset className="history-entry" key={entry.key}>
              <legend>Certification or training {index + 1}</legend>
              <button className="remove-entry" type="button" aria-label={`Remove certification or training ${index + 1}`}
                onClick={() => update({ certifications: profile.certifications.filter(item => item.key !== entry.key) })}>
                <TrashIcon />
              </button>
              <div className="profile-fields">
                {([['title', 'Name'], ['issuer', 'Issuing organization'], ['date', 'Completion date']] as const).map(([field, label]) => (
                  <label key={field}>{label}
                    <input value={entry[field]} required={field === 'title'} maxLength={field === 'date' ? 7 : 150}
                      placeholder={field === 'date' ? 'YYYY or YYYY-MM' : undefined}
                      pattern={field === 'date' ? '[0-9]{4}(-(0[1-9]|1[0-2]))?' : undefined}
                      onChange={event => update({ certifications: profile.certifications.map(item =>
                        item.key === entry.key ? { ...item, [field]: event.target.value } : item) })} />
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </section>
      </fieldset>
      <div className="profile-save">
        {error && <p role="alert">{error}</p>}
        <p role="status">{message}</p>
        <button className="primary" disabled={saving || importing || !canSave}>{saving ? 'Saving…' : 'Save profile'}</button>
      </div>
    </form>
  )
}

function HistorySection({ section, entries, onChange }: {
  section: Section; entries: EditableEntry[]; onChange: (entries: EditableEntry[]) => void
}) {
  const work = section === 'work'
  const hasIncompleteEntry = entries.some(entry =>
    !entry.title.trim() || !entry.organization.trim() || !entry.start_date ||
    (entry.end_date !== '' && entry.end_date < entry.start_date),
  )
  const fields = [
    ['title', work ? 'Job title' : 'Program', 'text'],
    ['organization', work ? 'Company' : 'Institution', 'text'],
    ['start_date', 'Start date', 'month'],
    ['end_date', 'End date', 'month'],
  ] as const

  return (
    <section className="profile-card">
      <div className="profile-row">
        <h2>{work ? 'Work history' : 'Education'}</h2>
        <button className="primary" type="button" disabled={entries.length >= 30 || hasIncompleteEntry}
          onClick={() => onChange([...entries, { ...emptyEntry, key: crypto.randomUUID() }])}>
          + {work ? 'Add job' : 'Add education'}
        </button>
      </div>
      {entries.map((entry, index) => {
        const changeEntry = (values: Partial<Entry>) => onChange(entries.map(item => item.key === entry.key ? { ...item, ...values } : item))
        return (
          <fieldset className="history-entry" key={entry.key}>
            <legend>{work ? 'Job' : 'Education'} {index + 1}</legend>
            <button className="remove-entry" type="button" aria-label={`Remove ${work ? 'job' : 'education'} ${index + 1}`}
              onClick={() => onChange(entries.filter(item => item.key !== entry.key))}>
              <TrashIcon />
            </button>
            <div className="profile-fields">
              {fields.map(([field, label, type]) => (
                <label key={field}>{label}<input type={type} required={field !== 'end_date'}
                  maxLength={150} min={field === 'end_date' ? entry.start_date || undefined : undefined}
                  value={entry[field]} onChange={event => changeEntry({ [field]: event.target.value })} />
                  {field === 'end_date' && <small>Leave blank if ongoing.</small>}
                </label>
              ))}
            </div>
            {(work || entry.description) && <label>{work ? 'Responsibilities and achievements' : 'Education details'}<textarea rows={3} maxLength={4000}
              value={entry.description} onChange={event => changeEntry({ description: event.target.value })} /></label>}
          </fieldset>
        )
      })}
    </section>
  )
}



function TrashIcon() {
  return (
              <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7" />
              </svg>
  )
}


