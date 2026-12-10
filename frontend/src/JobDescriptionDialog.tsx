import { useId, useRef, type ReactNode, type RefObject } from 'react'

function DescriptionContent({ text }: { text: string }) {
  const blocks: (string | string[])[] = []
  for (const line of text.split('\n').map(line => line.trim()).filter(Boolean)) {
    if (/^[-\u2022]\s+/.test(line)) {
      const item = line.replace(/^[-\u2022]\s+/, '')
      const previous = blocks.at(-1)
      if (Array.isArray(previous)) previous.push(item)
      else blocks.push([item])
    } else {
      blocks.push(line)
    }
  }

  return blocks.map((block, index) => Array.isArray(block)
    ? <ul key={index}>{block.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</ul>
    : <p key={index}>{block.endsWith(':') || (block.length <= 60 && Array.isArray(blocks[index + 1]))
      ? <strong>{block}</strong>
      : block}</p>)
}

export default function JobDescriptionDialog({ dialogRef, title, description, url, details, postedDate, onClose }: {
  dialogRef: RefObject<HTMLDialogElement | null>
  title?: string
  description: string | null
  url?: string
  details: [string, string | null | undefined][]
  postedDate?: ReactNode
  onClose?: () => void
}) {
  const headingId = useId()
  const backdropPress = useRef(false)

  return (
    <dialog ref={dialogRef} className="template-dialog search-description-dialog"
      aria-labelledby={headingId} onClose={onClose}
      onPointerDown={event => { backdropPress.current = event.target === event.currentTarget }}
      onClick={event => {
        if (backdropPress.current && event.target === event.currentTarget) event.currentTarget.close()
        backdropPress.current = false
      }}>
      <div className="search-description-scroll">
        <header className="search-description-header">
          <h2 id={headingId}>{title ?? 'Job description'}</h2>
          <div className="search-description-meta">
            {details.filter(([, value]) => value).map(([label, value]) => (
              <dl key={label}><dt>{label}</dt><dd>{value}</dd></dl>
            ))}
            {postedDate}
          </div>
        </header>
        <div className="search-description-body">
          <h3>Job description</h3>
          {description === null ? <p role="status">Loading job description.</p> : description.trim() ? (
            <DescriptionContent text={description} />
          ) : (
            <p role="status">
              The full description is unavailable here.{' '}
              {url && <a href={url} target="_blank" rel="noopener noreferrer">Open the original posting</a>}
            </p>
          )}
        </div>
      </div>
    </dialog>
  )
}
