import { randomUUID } from 'node:crypto'
import { APIError, errorFor, type ErrorBody } from './errors.js'

export interface ClientOptions {
  /** Defaults to process.env.CHEAPCHAT_API_KEY. */
  apiKey?: string
  /** Defaults to https://api.cheapchat.tech/v1. */
  baseUrl?: string
  /** Per-attempt timeout in ms. Default 60 000. */
  timeout?: number
  /** Retries on 429, 5xx, 409 idempotency_in_progress and network errors. Default 2. */
  maxRetries?: number
  /** Custom fetch (tests, proxies). */
  fetch?: typeof fetch
}

export interface RequestOptions {
  /** Overrides the auto-generated key on writes. */
  idempotencyKey?: string
  timeout?: number
  maxRetries?: number
  signal?: AbortSignal
  headers?: Record<string, string>
}

export interface Route {
  method: string
  path: string
  pathParams: string[]
  write: boolean
}

const VERSION = '0.1.0'

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class Core {
  private readonly apiKey: string
  private readonly baseUrl: string
  private readonly timeout: number
  private readonly maxRetries: number
  private readonly fetchImpl: typeof fetch

  constructor(options: ClientOptions = {}) {
    const apiKey = options.apiKey ?? process.env.CHEAPCHAT_API_KEY
    if (!apiKey) {
      throw new Error(
        'Missing API key. Pass { apiKey } or set CHEAPCHAT_API_KEY. Create one at https://app.cheapchat.tech/settings/api-keys'
      )
    }
    this.apiKey = apiKey
    this.baseUrl = (options.baseUrl ?? process.env.CHEAPCHAT_BASE_URL ?? 'https://api.cheapchat.tech/v1').replace(/\/$/, '')
    this.timeout = options.timeout ?? 60_000
    this.maxRetries = options.maxRetries ?? 2
    this.fetchImpl = options.fetch ?? globalThis.fetch
  }

  async request<T>(route: Route, params: Record<string, any> | undefined, options: RequestOptions = {}): Promise<T> {
    const input = { ...(params ?? {}) }
    let path = route.path
    for (const name of route.pathParams) {
      if (input[name] === undefined) throw new TypeError(`Missing path parameter "${name}"`)
      path = path.replace(`{${name}}`, encodeURIComponent(String(input[name])))
      delete input[name]
    }
    const url = new URL(this.baseUrl + path)
    let body: string | undefined
    if (route.method === 'GET' || route.method === 'DELETE') {
      for (const [k, v] of Object.entries(input)) {
        if (v === undefined || v === null) continue
        url.searchParams.set(k, Array.isArray(v) ? v.join(',') : String(v))
      }
    } else {
      body = JSON.stringify(input)
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: 'application/json',
      'User-Agent': `cheapchat-node/${VERSION}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    }
    // One key for every attempt, so a retry after a lost response is a replay.
    if (route.write) headers['Idempotency-Key'] = options.idempotencyKey ?? randomUUID()

    const maxRetries = options.maxRetries ?? this.maxRetries
    for (let attempt = 0; ; attempt++) {
      let res: Response
      let text: string
      try {
        res = await this.fetchImpl(url, {
          method: route.method,
          headers,
          body,
          signal: AbortSignal.any([
            AbortSignal.timeout(options.timeout ?? this.timeout),
            ...(options.signal ? [options.signal] : []),
          ]),
        })
        text = await res.text()
      } catch (err) {
        if (options.signal?.aborted || attempt >= maxRetries) {
          throw new APIError(0, { type: 'api_error', code: 'connection_error', message: (err as Error).message })
        }
        await sleep(this.backoff(attempt))
        continue
      }

      let json: any = null
      try {
        json = text ? JSON.parse(text) : null
      } catch {
        json = null
      }
      if (res.ok) return (json?.data ?? null) as T

      const errBody: ErrorBody = json?.error ?? { message: text || res.statusText }
      // A platform_error is Meta's own answer (closed window, expired token,
      // throttled account). Sending it again only repeats the refusal.
      const retryable =
        res.status === 429 ||
        (res.status >= 500 && errBody.type !== 'platform_error') ||
        (res.status === 409 && errBody.code === 'idempotency_in_progress')
      if (retryable && attempt < maxRetries) {
        const retryAfter = Number(res.headers.get('retry-after'))
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : this.backoff(attempt))
        continue
      }
      throw errorFor(res.status, errBody, res.headers)
    }
  }

  private backoff(attempt: number) {
    return Math.min(8000, 500 * 2 ** attempt) * (0.75 + Math.random() * 0.5)
  }
}
