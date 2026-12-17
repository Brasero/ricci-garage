import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'

const DocumentationPage = lazy(() => import('../pages/DocumentationPage'))

export function ReaderDialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return createPortal(
    <dialog className="reader" ref={ref} aria-label={title} onCancel={close}>
      <header>
        <strong>{title}</strong>
        <button className="btn soft" type="button" onClick={close}>
          Fermer
        </button>
      </header>
      <div className="reader-content">{children}</div>
    </dialog>,
    document.body,
  )
}

export type InterventionContext = { id?: string; description: string; notes: string }

export function DocumentationButton({ vehicleId, intervention }: { vehicleId: string; intervention?: InterventionContext }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className={intervention ? 'link' : 'btn soft'} type="button" onClick={() => setOpen(true)}>
        <Icon name="book" size={18} /> {intervention ? 'Documentation atelier' : 'Documentation'}
      </button>
      {open && (
        <ReaderDialog title="Documentation atelier" close={() => setOpen(false)}>
          <Suspense fallback={<p role="status">Chargement…</p>}>
            <DocumentationPage vehicleId={vehicleId} intervention={intervention} />
          </Suspense>
        </ReaderDialog>
      )}
    </>
  )
}
