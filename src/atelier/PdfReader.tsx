import { useEffect, useRef, useState } from 'react'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Manual } from '../db'

GlobalWorkerOptions.workerSrc = worker

export default function PdfReader({ manual }: { manual: Manual }) {
  const [doc, setDoc] = useState<PDFDocumentProxy>()
  const [number, setNumber] = useState(1)
  const [zoom, setZoom] = useState(1)
  const [error, setError] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let cancelled = false
    let task: ReturnType<typeof getDocument> | undefined
    async function open() {
      const data = await manual.file.arrayBuffer()
      if (cancelled) return
      task = getDocument({ data, useSystemFonts: true, useWasm: false })
      const document = await task.promise
      if (!cancelled) setDoc(document)
    }
    open().catch(() => {
      if (!cancelled) setError('PDF illisible ou protégé. Utilisez un fichier valide sans mot de passe.')
    })
    return () => {
      cancelled = true
      void task?.destroy()
    }
  }, [manual])

  useEffect(() => {
    if (!doc) return
    const target = canvas.current!
    const container = panel.current!
    let cancelled = false
    let render: RenderTask | undefined
    async function draw(document: PDFDocumentProxy) {
      const page = await document.getPage(number)
      if (cancelled) return
      const { width, height } = page.getViewport({ scale: 1 })
      const scale = Math.min(
        (container.clientWidth / width) * Math.min(devicePixelRatio, 2) * zoom,
        Math.sqrt(8_000_000 / (width * height)),
      )
      const viewport = page.getViewport({ scale })
      target.width = Math.ceil(viewport.width)
      target.height = Math.ceil(viewport.height)
      container.scrollTo(0, 0)
      render = page.render({ canvas: target, viewport })
      await render.promise
      if (!cancelled) target.style.visibility = 'visible'
      page.cleanup()
    }
    target.style.visibility = 'hidden'
    setError('')
    draw(doc).catch(() => {
      if (!cancelled) setError('Impossible d’afficher cette page.')
    })
    return () => {
      cancelled = true
      render?.cancel()
    }
  }, [doc, number, zoom])
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {!doc && !error && <p role="status">Ouverture du PDF…</p>}
      {doc && (
        <>
          <div className="reader-tools">
            <button
              className="btn soft"
              aria-label="Page précédente"
              disabled={number === 1}
              onClick={() => setNumber(number - 1)}
            >
              ←
            </button>
            <label>
              Page{' '}
              <input
                key={number}
                type="number"
                min={1}
                max={doc.numPages}
                defaultValue={number}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
                onBlur={(e) => {
                  const value = e.target.valueAsNumber
                  if (Number.isInteger(value) && value >= 1 && value <= doc.numPages) setNumber(value)
                  else e.target.value = String(number)
                }}
              />{' '}
              / {doc.numPages}
            </label>
            <button
              className="btn soft"
              aria-label="Page suivante"
              disabled={number === doc.numPages}
              onClick={() => setNumber(number + 1)}
            >
              →
            </button>
            <button className="btn soft" aria-label="Réduire" disabled={zoom === 1} onClick={() => setZoom(zoom - 0.5)}>
              −
            </button>
            <button className="btn soft" aria-label="Agrandir" disabled={zoom === 4} onClick={() => setZoom(zoom + 0.5)}>
              +
            </button>
          </div>
          <div ref={panel} className="reader-pdf">
            <canvas ref={canvas} aria-label={manual.name + ' · page ' + number} style={{ width: zoom * 100 + '%' }} />
          </div>
        </>
      )}
    </>
  )
}
