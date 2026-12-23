import { Core, type ClientOptions } from './core.js'
import { createResources } from './resources.js'

export type { ClientOptions, RequestOptions } from './core.js'
export type { Params, Result } from './resources.js'
export type { components, operations } from './openapi.js'
export * from './errors.js'
export { verifyWebhook, WebhookVerificationError } from './webhooks.js'

export interface CheapChat extends ReturnType<typeof createResources> {}

/**
 * cheapChat API client.
 *
 * ```ts
 * const client = new CheapChat() // reads CHEAPCHAT_API_KEY
 * await client.conversations.send({ id: 123, text: 'Hi!' })
 * ```
 */
export class CheapChat {
  constructor(options: ClientOptions = {}) {
    Object.assign(this, createResources(new Core(options)))
  }
}

export default CheapChat
