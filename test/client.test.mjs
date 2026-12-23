import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import CheapChat, { NotFoundError, QuotaExceededError, verifyWebhook } from '../dist/index.js'

function fakeFetch(responses) {
  const calls = []
  const fn = async (url, init) => {
    calls.push({ url: String(url), init })
    const r = responses.shift()
    return new Response(JSON.stringify(r.body), { status: r.status, headers: r.headers ?? {} })
  }
  return { fn, calls }
}

test('unwraps data, builds path and body, sends auth', async () => {
  const { fn, calls } = fakeFetch([{ status: 201, body: { data: { id: 9, text: 'hi' } } }])
  const client = new CheapChat({ apiKey: 'cc_live_k', fetch: fn })
  const msg = await client.conversations.send({ id: 5, text: 'hi' })
  assert.deepEqual(msg, { id: 9, text: 'hi' })
  assert.equal(calls[0].url, 'https://api.cheapchat.tech/v1/conversations/5/messages')
  assert.equal(calls[0].init.method, 'POST')
  assert.deepEqual(JSON.parse(calls[0].init.body), { text: 'hi' })
  assert.equal(calls[0].init.headers.Authorization, 'Bearer cc_live_k')
  assert.ok(calls[0].init.headers['Idempotency-Key'])
})

test('GET params go to the query string', async () => {
  const { fn, calls } = fakeFetch([{ status: 200, body: { data: [] } }])
  const client = new CheapChat({ apiKey: 'k', fetch: fn })
  await client.conversations.list({ account_id: 41, limit: 5 })
  assert.equal(calls[0].url, 'https://api.cheapchat.tech/v1/conversations?account_id=41&limit=5')
  assert.equal(calls[0].init.body, undefined)
})

test('retries 429 with the same idempotency key, honouring Retry-After', async () => {
  const { fn, calls } = fakeFetch([
    { status: 429, body: { error: { type: 'rate_limited', code: 'rate_limited' } }, headers: { 'retry-after': '0.01' } },
    { status: 201, body: { data: { ok: true } } },
  ])
  const client = new CheapChat({ apiKey: 'k', fetch: fn })
  await client.conversations.send({ id: 1, text: 'x' })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].init.headers['Idempotency-Key'], calls[1].init.headers['Idempotency-Key'])
})

test('does not retry a Meta rejection, but retries other 5xx', async () => {
  const { fn, calls } = fakeFetch([
    { status: 502, body: { error: { type: 'platform_error', code: 'instagram_error', message: 'outside window' } } },
    { status: 503, body: { error: { type: 'api_error', code: 'dm_quota_unavailable' } }, headers: { 'retry-after': '0.01' } },
    { status: 201, body: { data: { ok: true } } },
  ])
  const client = new CheapChat({ apiKey: 'k', fetch: fn })
  await assert.rejects(client.conversations.send({ id: 1, text: 'x' }), (e) => e.status === 502 && e.code === 'instagram_error')
  assert.equal(calls.length, 1)
  await client.conversations.send({ id: 1, text: 'x' })
  assert.equal(calls.length, 3)
})

test('maps error types to classes', async () => {
  const { fn } = fakeFetch([
    { status: 404, body: { error: { type: 'not_found', code: 'not_found', message: 'nope', request_id: 'r1' } } },
    { status: 402, body: { error: { type: 'quota_exceeded', code: 'insufficient_credits', details: { used: 100 } } } },
  ])
  const client = new CheapChat({ apiKey: 'k', fetch: fn, maxRetries: 0 })
  await assert.rejects(client.posts.get({ id: 1 }), (e) => e instanceof NotFoundError && e.requestId === 'r1')
  await assert.rejects(client.conversations.send({ id: 1, text: 'x' }), (e) => e instanceof QuotaExceededError && e.details.used === 100)
})

test('retries an interrupted response body with the original idempotency key', async () => {
  const keys = []
  const client = new CheapChat({
    apiKey: 'k',
    fetch: async (_url, { headers }) => {
      keys.push(headers['Idempotency-Key'])
      if (keys.length === 1) {
        const stream = new ReadableStream({ start: (controller) => controller.error(new Error('connection lost')) })
        return new Response(stream, { status: 201 })
      }
      return Response.json({ data: { id: 9 } }, { status: 201 })
    },
  })
  assert.deepEqual(await client.conversations.send({ id: 1, text: 'hello' }), { id: 9 })
  assert.equal(keys.length, 2)
  assert.equal(keys[1], keys[0])
})

test('verifies Standard Webhooks signatures', () => {
  const key = Buffer.alloc(32, 7)
  const secret = `whsec_${key.toString('base64')}`
  const body = JSON.stringify({ name: 'comment.created', data: { text: 'price?' } })
  const ts = String(Math.floor(Date.now() / 1000))
  const sig = createHmac('sha256', key).update(`msg_1.${ts}.${body}`).digest('base64')
  const headers = { 'webhook-id': 'msg_1', 'webhook-timestamp': ts, 'webhook-signature': `v1,${sig}` }
  assert.equal(verifyWebhook(body, headers, secret).name, 'comment.created')
  assert.throws(() => verifyWebhook(body + ' ', headers, secret))
  assert.throws(() => verifyWebhook(body, { ...headers, 'webhook-timestamp': '1000' }, secret))
})
