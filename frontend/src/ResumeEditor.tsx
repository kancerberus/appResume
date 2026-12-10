import { useState, type FormEvent } from 'react'
import { renderTemplate, type DocumentTemplate, type ResumePreview } from './documentTemplates'

type Profile = ResumePreview['profile']
type History = Profile['work'][number]
type Certification = Profile['certifications'][number]
const emptyHistory: History = { title: '', organization: '', start_date: '', end_date: '', description: '' }
const emptyCertification: Certification = { title: '', issuer: '', date: '' }

function HistoryFields({ entries, education = false, onChange }: {
  entries: History[]
  education?: boolean
  onChange: (entries: History[]) => void
}) {
  const item = education ? 'education entry' : 'position'
  return (
    <>
      {entries.map((entry, index) => {
        function update(field: keyof History, value: string) {
          onChange(entries.map((row, i) => i === index ? { ...row, [field]: value } : row))
        }
        return (
          <fieldset className="resume-editor-entry" key={index}>
            <legend>{education ? 'Education' : 'Position'} {index + 1}</legend>
            <div className="resume-editor-fields">
              <label>{education ? 'Credential' : 'Job title'}
                <input required maxLength={150} value={entry.title} onChange={event => update('title', event.target.value)} />
              </label>
              <label>{education ? 'School' : 'Company'}
                <input required maxLength={150} value={entry.organization} onChange={event => update('organization', event.target.value)} />
              </label>
              <label>Start date
                <input type="month" required value={entry.start_date} onChange={event => update('start_date', event.target.value)} />
              </label>
              <label>End date
                <input type="month" min={entry.start_date || undefined} value={entry.end_date} onChange={event => update('end_date', event.target.value)} />
              </label>
            </div>
            <label>{education ? 'Description' : 'Responsibilities and achievements'}
              <textarea rows={4} maxLength={4000} value={entry.description} onChange={event => update('description', event.target.value)} />
            </label>
            {!education && <small>Enter one bullet point per line.</small>}
            <button type="button" onClick={() => onChange(entries.filter((_, i) => i !== index))}>Remove {item}</button>
          </fieldset>
        )
      })}
      <button type="button" disabled={entries.length >= 30} onClick={() => onChange([...entries, emptyHistory])}>Add {item}</button>
    </>
  )
}

export default function ResumeEditor({ title, company, resume, template, templates, draftMode = false, onCancel, onSave }: {
  title: string
  company: string
  resume: ResumePreview
  template: DocumentTemplate
  templates?: DocumentTemplate[]
  draftMode?: boolean
  onCancel: () => void
  onSave: (resume: ResumePreview, templateSlug?: string) => void | Promise<void>
}) {
  const [draft, setDraft] = useState(resume)
  const [templateSlug, setTemplateSlug] = useState(template.slug)
  const templateOptions = [template, ...(templates ?? []).filter(option => option.slug !== template.slug)]
  const previewTemplate = templateOptions.find(option => option.slug === templateSlug) ?? template
  const [groups, setGroups] = useState(() => (resume.skill_groups.length
    ? resume.skill_groups : resume.profile.skills.length ? [{ name: '', skills: resume.profile.skills }] : []
  ).map(group => ({ name: group.name, text: group.skills.join('\n') })))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { profile } = draft
  const skillGroups = groups.map(group => ({
    name: group.name.trim(),
    skills: group.text.split(/\r?\n/).map(skill => skill.trim()).filter(Boolean),
  })).filter(group => group.skills.length)
  const edited = {
    ...draft,
    skill_groups: skillGroups,
    profile: skillGroups.length ? profile : { ...profile, skills: [] },
  }

  function updateProfile<K extends keyof Profile>(key: K, value: Profile[K]) {
    setDraft(current => ({ ...current, profile: { ...current.profile, [key]: value } }))
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await onSave(edited, previewTemplate.slug === template.slug ? undefined : previewTemplate.slug)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to save the resume.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="resume-editor" noValidate onSubmit={event => {
      const invalid = event.currentTarget.querySelector<HTMLElement>('input:invalid, textarea:invalid')
      if (invalid) {
        event.preventDefault()
        const section = invalid.closest('details')
        if (section) section.open = true
        event.currentTarget.reportValidity()
        return
      }
      void save(event)
    }}>
      <button className="resume-editor-back" type="button" disabled={saving} onClick={onCancel}>
        <span aria-hidden="true">&larr;</span> Back to {draftMode ? 'Create resume' : 'Applications'}
      </button>
      <header className="application-row resume-editor-header">
        <div><h2>Edit resume</h2><p>{title} &middot; {company}</p></div>
        <button type="button" disabled={saving} onClick={onCancel}>Cancel</button>
        <button className="primary" disabled={saving}>{saving ? 'Saving…' : draftMode ? 'Apply changes' : 'Save changes'}</button>
      </header>
      {error && <p role="alert">{error}</p>}
      <div className="resume-editor-layout">
        <fieldset className="resume-editor-sections" disabled={saving}>
          <legend className="resume-editor-hidden">Resume sections</legend>
          <details open>
            <summary>Professional summary</summary>
            <div className="resume-editor-content">
              <label>Summary
                <textarea rows={5} value={draft.professional_summary}
                  onChange={event => setDraft({ ...draft, professional_summary: event.target.value })} />
              </label>
            </div>
          </details>
          <details>
            <summary>Skills</summary>
            <div className="resume-editor-content">
              {groups.map((group, index) => {
                function update(field: 'name' | 'text', value: string) {
                  setGroups(current => current.map((row, i) => i === index ? { ...row, [field]: value } : row))
                }
                return (
                  <fieldset className="resume-editor-entry" key={index}>
                    <legend>Skill group {index + 1}</legend>
                    <label>Group name<input value={group.name} onChange={event => update('name', event.target.value)} /></label>
                    <label>Skills, one per line<textarea rows={4} value={group.text} onChange={event => update('text', event.target.value)} /></label>
                    <button type="button" onClick={() => setGroups(current => current.filter((_, i) => i !== index))}>Remove group</button>
                  </fieldset>
                )
              })}
              <button type="button" onClick={() => setGroups(current => [...current, { name: '', text: '' }])}>Add skill group</button>
            </div>
          </details>
          <details>
            <summary>Work experience</summary>
            <div className="resume-editor-content">
              <HistoryFields entries={profile.work} onChange={entries => updateProfile('work', entries)} />
            </div>
          </details>
          <details>
            <summary>Education</summary>
            <div className="resume-editor-content">
              <HistoryFields education entries={profile.education} onChange={entries => updateProfile('education', entries)} />
            </div>
          </details>
          <details>
            <summary>Certifications &amp; training</summary>
            <div className="resume-editor-content">
              {(profile.certifications ?? []).map((entry, index) => {
                function update(field: keyof Certification, value: string) {
                  updateProfile('certifications', profile.certifications.map((row, i) => i === index ? { ...row, [field]: value } : row))
                }
                return (
                  <fieldset className="resume-editor-entry" key={index}>
                    <legend>Certification {index + 1}</legend>
                    <label>Title<input required maxLength={150} value={entry.title} onChange={event => update('title', event.target.value)} /></label>
                    <label>Issuer<input maxLength={150} value={entry.issuer} onChange={event => update('issuer', event.target.value)} /></label>
                    <label>Date (YYYY or YYYY-MM)
                      <input pattern="[0-9]{4}(-(0[1-9]|1[0-2]))?" value={entry.date} onChange={event => update('date', event.target.value)} />
                    </label>
                    <button type="button" onClick={() => updateProfile('certifications', profile.certifications.filter((_, i) => i !== index))}>Remove certification</button>
                  </fieldset>
                )
              })}
              <button type="button" disabled={(profile.certifications?.length ?? 0) >= 30}
                onClick={() => updateProfile('certifications', [...(profile.certifications ?? []), emptyCertification])}>Add certification</button>
            </div>
          </details>
        </fieldset>
        <section className="document-viewer resume-editor-preview" aria-labelledby="resume-editor-preview-heading">
          <div className="viewer-toolbar application-row">
            <h3 id="resume-editor-preview-heading">Resume preview</h3>
            <select aria-label="Resume template" value={previewTemplate.slug} disabled={saving || templateOptions.length < 2}
              onChange={event => setTemplateSlug(event.target.value)}>
              {templateOptions.map(option => <option key={option.slug} value={option.slug}>{option.name} template</option>)}
            </select>
          </div>
          <iframe className="template-document-frame" title="Resume preview" sandbox=""
            srcDoc={renderTemplate(previewTemplate, 'Resume', edited)} />
        </section>
      </div>
    </form>
  )
}
