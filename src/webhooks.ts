import { createHmac, timingSafeEqual } from 'node:crypto'

export class WebhookVerificationError extends Error {}

type HeaderBag = Headers | Record<string, string | string[] | undefined>

function header(headers: HeaderBag, name: string): string | undefined {
  if (headers instanceof Headers) return headers.get(name) ?? undefined
  const value = headers[name] ?? headers[name.toLowerCase()]
  return Array.isArray(value) ? value[0] : value
}

/**
 * Verify a cheapChat webhook (Standard Webhooks) and return the parsed event.
 * Pass the raw request body, before any JSON parsing.
 */
export function verifyWebhook<T = any>(
  rawBody: string | Buffer,
  headers: HeaderBag,
  secret: string,
  { toleranceSeconds = 300 }: { toleranceSeconds?: number } = {}
): T {
  const id = header(headers, 'webhook-id')
  const timestamp = header(headers, 'webhook-timestamp')
  const signatures = header(headers, 'webhook-signature')
  if (!id || !timestamp || !signatures) throw new WebhookVerificationError('Missing webhook headers')

  const ts = Number(timestamp)
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > toleranceSeconds) {
    throw new WebhookVerificationError('Webhook timestamp outside tolerance')
  }

  const body = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8')
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest()
  const ok = signatures.split(' ').some((sig) => {
    const [version, value] = sig.split(',', 2)
    if (version !== 'v1' || !value) return false
    const got = Buffer.from(value, 'base64')
    return got.length === expected.length && timingSafeEqual(got, expected)
  })
  if (!ok) throw new WebhookVerificationError('Invalid webhook signature')
  return JSON.parse(body) as T
}
