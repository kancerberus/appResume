export type DocumentTemplate = { slug: string; name: string; html: string }
export type DocumentKind = 'Resume' | 'Cover letter'

type HistoryEntry = { title: string; organization: string; start_date: string; end_date: string; description: string }
export type ResumePreview = {
  professional_summary: string
  skill_groups: { name: string; skills: string[] }[]
  profile: {
    name: string; email: string; phone: string; city: string; province: string; country: string
    skills: string[]
    work: HistoryEntry[]
    education: HistoryEntry[]
    certifications: { title: string; issuer: string; date: string }[]
  }
}

export type CoverLetterPreview = { body: string; profile: ResumePreview['profile'] }

const sample: ResumePreview = {
  professional_summary: 'Operations coordinator with experience supporting customers, organizing inventory, and improving team workflows.',
  skill_groups: [
    { name: 'Operations', skills: ['Inventory management', 'Reporting'] },
    { name: 'Customer support', skills: ['Communication', 'Issue resolution'] },
    { name: 'Administration', skills: ['Scheduling', 'Documentation'] },
  ],
  profile: {
    name: 'Jordan Carter', email: 'jordan@example.com', phone: '506-555-0147', city: 'Moncton', province: 'NB', country: 'Canada',
    skills: [],
    work: [{
      title: 'Operations Coordinator', organization: 'Example Supply', start_date: '2022-05', end_date: '',
      description: 'Coordinated stock checks and prepared weekly inventory reports.\nResolved customer requests and documented follow-up actions.',
    }],
    education: [{
      title: 'Business Administration Diploma', organization: 'Example College', start_date: '2019-09',
      end_date: '2021-06', description: '',
    }],
    certifications: [{ title: 'First Aid', issuer: 'Example Training Centre', date: '2024' }],
  },
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

const paragraphs = (value: string) => value.split(/\r?\n/).filter(line => line.trim())
  .map(line => '<p>' + escapeHtml(line) + '</p>').join('')
const section = (title: string, body: string) => body ? '<h2 class="section-title">' + title + '</h2>' + body : ''
const list = (items: string[]) => items.map(item => '<li>' + escapeHtml(item) + '</li>').join('')

function renderCredential(title: string, issuer: string, date: string, description = '') {
  return '<div class="education-entry"><strong>' + escapeHtml(title) + '</strong>' +
    (issuer ? '<br>' + escapeHtml(issuer) : '') +
    (date ? '<br><em>' + escapeHtml(date) + '</em>' : '') +
    paragraphs(description) + '</div>'
}

const modernCoverLetterStyles = `<style>
  .top-section { justify-content: center; text-align: center; }
  .top-section .monogram { display: none; }
  .columns { display: flex; flex-direction: column; min-height: 0; }
  .columns .sidebar {
    order: -1;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px 18px;
    padding: 7px 16px;
    border: 0;
    border-bottom: 1px solid var(--line);
    color: var(--accent-dark);
  }
  .columns .sidebar .contact-item { margin: 0; }
  .columns .sidebar .contact-item strong { display: none; }
  @media print {
    .document .columns .sidebar { padding: 5px 14px; }
  }
</style>`

export function renderTemplate(template: DocumentTemplate, kind: DocumentKind, resume?: ResumePreview, letter?: CoverLetterPreview) {
  const document = resume ?? sample
  const profile = (kind === 'Cover letter' ? letter?.profile : resume?.profile) ?? sample.profile
  const employment = profile.work.map(job => {
    const items = job.description.split(/\r?\n/).map(line => line.replace(/^\s*[-•]\s*/, '').trim()).filter(Boolean)
    return '<div class="job"><div class="job-title">' + escapeHtml(job.title) + '</div><div class="job-period">' +
      escapeHtml(job.organization + ' | ' + job.start_date + ' – ' + (job.end_date || 'Present')) + '</div>' +
      (items.length ? '<ul>' + list(items) + '</ul>' : '') + '</div>'
  }).join('')
  const education = profile.education.map(entry =>
    renderCredential(
      entry.title, entry.organization,
      [entry.start_date, entry.end_date || 'Present'].filter(Boolean).join(' – '),
      entry.description,
    ),
  ).join('')
  const certifications = profile.certifications.map(entry =>
    renderCredential(entry.title, entry.issuer, entry.date),
  ).join('')
  const groups = document.skill_groups.length ? document.skill_groups : [{ name: '', skills: profile.skills }]
  const skills = groups.filter(group => group.skills.length).map(group =>
    '<ul>' + (group.name ? '<li><strong>' + escapeHtml(group.name) + '</strong></li>' : '') +
    list(group.skills) + '</ul>',
  ).join('')

  const summary = section('Professional Summary', paragraphs(document.professional_summary))
  const skillSection = section('Skills', skills ? '<div class="skills-columns">' + skills + '</div>' : '')
  const work = section('Work Experience', employment)
  const educationSection = section('Education', education)
  const certificationsSection = section('Certifications &amp; Training', certifications)
  const location = [profile.city, profile.province, profile.country].filter(Boolean).join(', ')
  const contactItems = [['Email', profile.email], ['Phone', profile.phone], ['Location', location]]
    .filter(([, value]) => value)
    .map(([label, value]) => '<div class="contact-item"><strong>' + label + '</strong>' + escapeHtml(value) + '</div>')
    .join('')
  const isResume = kind === 'Resume'
  const coverLetter = isResume ? '' : section('Cover Letter', paragraphs((letter?.body ?? 'Dear Hiring Team,\nI am interested in the operations coordinator position. My experience supporting customers and managing inventory would help me contribute to your team.\nThank you for considering my application.\nSincerely,') + '\n' + profile.name))
  const values: Record<string, string> = {
    document_title: kind,
    name: escapeHtml(profile.name),
    contact: [[profile.city, profile.province, profile.country].filter(Boolean).join(', '), profile.phone, profile.email]
      .filter(Boolean).map(escapeHtml).join(' &nbsp; ♦ &nbsp; '),
    body: isResume ? summary + skillSection + work + educationSection + certificationsSection : coverLetter,
    initials: escapeHtml(profile.name.trim().split(/\s+/).filter(Boolean)
      .filter((_, index, names) => index === 0 || index === names.length - 1)
      .map(name => [...name][0].toUpperCase()).join('')),
    main_content: isResume ? summary + work : coverLetter,
    sidebar_content: contactItems + (isResume ? skillSection + educationSection + certificationsSection : ''),
  }

  const html = template.slug === 'modern' && !isResume
    ? template.html.replace('</head>', modernCoverLetterStyles + '</head>')
    : template.html
  return html.replace(/\{\{(document_title|name|contact|body|initials|main_content|sidebar_content)\}\}/g, (_, key: string) => values[key])
}

