# @cheapchat/node

Official Node.js client for the [cheapChat API](https://developers.cheapchat.tech): read and send Instagram & Facebook DMs, reply to comments, run comment→DM automations and publish posts.

```bash
npm install github:CheapChat-tech/cheapchat-node
```

The npm release (`@cheapchat/node`) is not published yet, so install from GitHub for now.

```ts
import CheapChat from '@cheapchat/node'

const client = new CheapChat() // reads CHEAPCHAT_API_KEY

const [account] = await client.accounts.list()
const conversations = await client.conversations.list({ account_id: account.id })
await client.conversations.send({ id: conversations[0].id, text: 'Hi there 👋' })
```

- Fully typed from the OpenAPI spec — one object per call (path, query and body fields together), resolves to `data`.
- Automatic retries on 429/5xx honouring `Retry-After`, with an `Idempotency-Key` reused across attempts. A `platform_error` (Meta refused the call) is not retried.
- Typed errors (`RateLimitError`, `QuotaExceededError`, `PermissionError`, …) carrying `code`, `param` and `requestId`.
- `verifyWebhook(rawBody, headers, secret)` for Standard Webhooks signatures.

Docs: https://developers.cheapchat.tech/docs/ai/node-sdk

## Development

```bash
pnpm install
pnpm gen     # openapi.json → src/openapi.ts + src/resources.ts
pnpm build
pnpm test
```
