/** Ne conserver que l’identifiant, sans paramètres de suivi ou de partage. */
export function youtubeId(input: string): string | null {
  const text = input.trim()
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text)
    if (url.username || url.password || url.port) return null
    const host = url.hostname.replace(/^www\./, '')
    let id: string | null = null
    if (host === 'youtu.be') id = url.pathname.slice(1).replace(/\/$/, '')
    else if (['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'].includes(host)) {
      id = url.pathname === '/watch' ? url.searchParams.get('v')
        : url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)\/?$/)?.[1] ?? null
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null
  } catch {
    return null
  }
}
