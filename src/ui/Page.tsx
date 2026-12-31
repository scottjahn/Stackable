import type { ReactNode } from 'react';

/** A screen with a title, a way back, and buttons that stay at the bottom. */
export function Page({ title, back = '#', onBack, children, actions }: { title: string; back?: string; onBack?: () => void; children: ReactNode; actions?: ReactNode }) {
  return (
    <main className="page">
      <header>
        {onBack ? <button className="back" aria-label="Back" onClick={onBack}>‹</button> : <a className="back" aria-label="Back" href={back}>‹</a>}
        <h1>{title}</h1>
      </header>
      <div className="content">{children}</div>
      {actions && <footer>{actions}</footer>}
    </main>
  );
}

/** A few choices of which one is always chosen. */
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; name: string; text?: string }[]; onChange(value: T): void }) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map(({ id, name, text }) => (
          <button key={id} aria-pressed={id === value} onClick={() => onChange(id)}>
            <b>{name}</b>
            {text && <span>{text}</span>}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
