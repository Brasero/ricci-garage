import { expect, it } from 'vitest'
import worker from '../worker/index'

const request = (path, options) => worker.fetch(new Request('https://garage.test' + path, options), {
  ASSETS: { fetch: () => new Response('application') },
})

it("sert l'application sans cookie", async () => {
  const response = await request('/')
  expect(response.status).toBe(200)
  expect(await response.text()).toBe('application')
  expect(response.headers.has('set-cookie')).toBe(false)
})

it('valide les données sans exiger de session', async () => {
  const post = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
  expect((await request('/api/sync', post)).status).toBe(400)
  expect((await request('/api/sync', { method: 'POST' })).status).toBe(415)
  expect((await request('/api/photos/invalid')).status).toBe(400)
  expect((await request('/api/login', post)).status).toBe(404)
})
