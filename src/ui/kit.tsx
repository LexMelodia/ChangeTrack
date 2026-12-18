import * as RD from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { createContext, useCallback, useContext, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
export function Button({ variant = 'secondary', small, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; small?: boolean }) {
  const v: Record<Variant, string> = {
    primary: 'bg-accent text-accent-fg hover:opacity-90 border-transparent',
    secondary: 'bg-surface text-fg border-line hover:bg-muted',
    ghost: 'bg-transparent text-fg border-transparent hover:bg-muted',
    danger: 'bg-bad text-white border-transparent hover:opacity-90',
  }
  return <button type="button" {...p} className={cx('inline-flex items-center justify-center gap-1.5 rounded-md border font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none', small ? 'h-8 px-2.5 text-[13px]' : 'h-9 px-3.5 text-sm', v[variant], className)} />
}

export const Card = ({ className, children, ...p }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) => (
  <div {...p} className={cx('rounded-lg border border-line bg-surface', className)}>{children}</div>
)

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'accent'; children: ReactNode }) {
  const t = { neutral: 'bg-muted text-sub', good: 'bg-good-soft text-good', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad', accent: 'bg-accent-soft text-accent' }
  return <span className={cx('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap', t[tone])}>{children}</span>
}

export const inputCls = 'h-9 w-full rounded-md border border-line bg-surface px-2.5 text-sm text-fg placeholder:text-sub/70 disabled:opacity-60'
export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block text-sm', className)}>
      <span className="mb-1 block font-medium">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-sub">{hint}</span>}
      {error && <span role="alert" className="mt-1 block text-xs text-bad">{error}</span>}
    </label>
  )
}
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputCls, p.className)} />
export const Select = (p: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputCls, p.className)} />
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(inputCls, 'h-auto min-h-20 py-2', p.className)} />

export function Dialog({ open, onClose, title, description, children, wide, footer }: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  return (
    <RD.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <RD.Portal>
        <RD.Overlay className="no-print fixed inset-0 z-40 bg-black/40" />
        <RD.Content aria-describedby={description ? undefined : undefined} className={cx('no-print fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] w-[calc(100vw-1.5rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-line bg-surface shadow-xl', wide ? 'max-w-3xl' : 'max-w-lg')}>
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <RD.Title className="text-lg font-semibold">{title}</RD.Title>
              {description ? <RD.Description className="mt-0.5 text-sm text-sub">{description}</RD.Description> : <RD.Description className="sr-only">{title}</RD.Description>}
            </div>
            <RD.Close asChild><Button variant="ghost" small aria-label="Close"><X size={16} /></Button></RD.Close>
          </div>
          <div className="overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  )
}

export function SidePanel({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <RD.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <RD.Portal>
        <RD.Overlay className="no-print fixed inset-0 z-40 bg-black/30" />
        <RD.Content className="no-print fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col border-l border-line bg-surface shadow-xl">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <RD.Title className="text-lg font-semibold">{title}</RD.Title>
            <RD.Close asChild><Button variant="ghost" small aria-label="Close panel"><X size={16} /></Button></RD.Close>
          </div>
          <RD.Description className="sr-only">Details</RD.Description>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="no-print flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cx('-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium', value === t.id ? 'border-accent text-fg' : 'border-transparent text-sub hover:text-fg')}>{t.label}</button>
      ))}
    </div>
  )
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-sub">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export const PageHeader = ({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div className="min-w-0">
      <h1 className="text-[26px] font-semibold leading-tight tracking-tight">{title}</h1>
      {subtitle && <p className="mt-1 max-w-3xl text-sm text-sub">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
)

export const TableWrap = ({ children }: { children: ReactNode }) => <div className="overflow-x-auto rounded-lg border border-line bg-surface">{children}</div>
export const th = 'px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-sub bg-muted whitespace-nowrap'
export const td = 'px-3 py-2 text-sm border-t border-line align-middle'

/* Toasts and confirmation dialog */
interface Toast { id: number; msg: string; action?: { label: string; run: () => void } }
interface ConfirmOpts { title: string; body: ReactNode; confirmLabel?: string; danger?: boolean }
interface FeedbackApi { toast: (msg: string, action?: Toast['action']) => void; confirm: (o: ConfirmOpts) => Promise<boolean> }
const Ctx = createContext<FeedbackApi>(null!)
export const useFeedback = () => useContext(Ctx)

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const [conf, setConf] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const idRef = useRef(0)
  const toast = useCallback((msg: string, action?: Toast['action']) => {
    const id = ++idRef.current
    setToasts((t) => [...t, { id, msg, action }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 7000)
  }, [])
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setConf({ ...o, resolve })), [])
  const done = (v: boolean) => { conf?.resolve(v); setConf(null) }
  return (
    <Ctx.Provider value={{ toast, confirm }}>
      {children}
      <div aria-live="polite" role="status" className="no-print fixed bottom-4 right-4 z-[60] flex max-w-sm flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} className="flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm shadow-lg">
            <span>{t.msg}</span>
            {t.action && <Button small variant="secondary" onClick={() => { t.action!.run(); setToasts((x) => x.filter((y) => y.id !== t.id)) }}>{t.action.label}</Button>}
          </div>
        ))}
      </div>
      <Dialog open={!!conf} onClose={() => done(false)} title={conf?.title ?? ''}
        footer={<><Button onClick={() => done(false)}>Cancel</Button><Button variant={conf?.danger ? 'danger' : 'primary'} onClick={() => done(true)}>{conf?.confirmLabel ?? 'Confirm'}</Button></>}>
        <div className="text-sm">{conf?.body}</div>
      </Dialog>
    </Ctx.Provider>
  )
}

export function useUid() { return useId() }
