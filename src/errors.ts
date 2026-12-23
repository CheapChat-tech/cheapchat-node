export interface ErrorBody {
  type?: string
  code?: string
  message?: string
  param?: string
  details?: any
  request_id?: string
  doc_url?: string
}

/** Base class for every failure the client raises. */
export class CheapChatError extends Error {
  readonly status: number
  readonly type: string
  readonly code: string
  readonly param?: string
  readonly details?: any
  readonly requestId?: string
  readonly docUrl?: string
  readonly headers?: Headers

  constructor(status: number, body: ErrorBody, headers?: Headers) {
    super(body.message ?? `Request failed with status ${status}`)
    this.name = new.target.name
    this.status = status
    this.type = body.type ?? 'api_error'
    this.code = body.code ?? 'unknown_error'
    this.param = body.param
    this.details = body.details
    this.requestId = body.request_id ?? headers?.get('x-request-id') ?? undefined
    this.docUrl = body.doc_url
    this.headers = headers
  }
}

export class InvalidRequestError extends CheapChatError {}
export class AuthenticationError extends CheapChatError {}
export class PermissionError extends CheapChatError {}
export class NotFoundError extends CheapChatError {}
export class ConflictError extends CheapChatError {}
export class QuotaExceededError extends CheapChatError {}
export class RateLimitError extends CheapChatError {}
export class PlatformError extends CheapChatError {}
export class APIError extends CheapChatError {}

const BY_TYPE: Record<string, typeof CheapChatError> = {
  invalid_request: InvalidRequestError,
  authentication_error: AuthenticationError,
  permission_error: PermissionError,
  not_found: NotFoundError,
  conflict: ConflictError,
  quota_exceeded: QuotaExceededError,
  rate_limited: RateLimitError,
  platform_error: PlatformError,
  api_error: APIError,
}

export function errorFor(status: number, body: ErrorBody, headers?: Headers): CheapChatError {
  const Cls = (body.type && BY_TYPE[body.type]) || (status === 429 ? RateLimitError : APIError)
  return new Cls(status, body, headers)
}
