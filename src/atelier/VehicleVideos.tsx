import { useState } from 'react'
import type { Vehicle } from '../../shared/types'
import { normalizeText } from '../../shared/text'
import { Icon } from '../components/Icon'
import { updateVehicleVideo } from '../repo'
import { youtubeId } from './youtube'

export function VehicleVideos({ vehicle, query }: { vehicle: Vehicle; query: string }) {
  const [adding, setAdding] = useState(false)
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const videos = vehicle.youtubeVideos ?? []
  const visible = videos.filter(v => normalizeText(v.title + ' ' + v.id).includes(normalizeText(query)))

  function reset() {
    setAdding(false)
    setTitle('')
    setUrl('')
    setError('')
  }

  async function save(id: string, label: string | null) {
    setBusy(true)
    setError('')
    try {
      await updateVehicleVideo(vehicle.id, id, label)
      if (label !== null) reset()
    } catch (e) {
      setError(e instanceof Error && e.name === 'Error' ? e.message : 'Impossible de modifier les vidéos.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="manuals">
      <div className="library-feeds">
        <strong>Vidéos YouTube ({videos.length})</strong>
        {!adding && <button className="btn soft" type="button" onClick={() => setAdding(true)}>
          <Icon name="plus" size={17} /> Ajouter une vidéo
        </button>}
      </div>
      {adding && <form className="video-form" onSubmit={e => {
        e.preventDefault()
        e.stopPropagation()
        const id = youtubeId(url)
        if (!id) return setError('Collez un lien vers une vidéo YouTube, un Short ou un direct.')
        void save(id, title.trim() || 'Vidéo YouTube · ' + id)
      }}>
        <label className="field">Lien YouTube
          <input autoFocus required inputMode="url" placeholder="https://youtu.be/…" value={url} onChange={e => setUrl(e.target.value)} />
        </label>
        <label className="field">Titre (facultatif)
          <input maxLength={120} placeholder="Ex. Remplacement du filtre à huile" value={title} onChange={e => setTitle(e.target.value)} />
        </label>
        <div className="actions">
          <button type="submit" className="btn primary" disabled={busy}>Lier la vidéo</button>
          <button type="button" className="btn" disabled={busy} onClick={reset}>Annuler</button>
        </div>
      </form>}
      {error && <p role="alert">{error}</p>}
      {videos.length > 0 && !visible.length && <p className="hint">Aucune vidéo pour cette recherche.</p>}
      {visible.map(video => (
        <div className="vehicle-video" key={video.id}>
          <a className="link" href={'https://www.youtube.com/watch?v=' + encodeURIComponent(video.id)} target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={18} /> {video.title}
          </a>
          <button type="button" className="btn icon-only" aria-label={'Retirer le lien ' + video.title} disabled={busy}
            onClick={() => { if (confirm('Retirer « ' + video.title + ' » de ce véhicule ?')) void save(video.id, null) }}>
            <Icon name="trash" size={17} />
          </button>
        </div>
      ))}
    </section>
  )
}
