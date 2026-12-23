import CheapChat, { type Result } from '../src/index.js'

const client = new CheapChat({ apiKey: 'cc_live_x' })
async function check() {
  const post = await client.posts.create({ kind: 'reel', asset_ids: [1], account_ids: [41] })
  const id: number = post.id
  const accounts = await client.accounts.list()
  const platform: 'instagram' | 'facebook' = accounts[0].platform
  await client.conversations.send({ id: 1, text: 'hi' })
  const me: Result<'getMe'> = await client.account.me()
  me.api_key.scopes satisfies string[]
  // @ts-expect-error text is required
  await client.conversations.send({ id: 1 })
  // @ts-expect-error kind must be a known value
  await client.posts.create({ kind: 'tweet', asset_ids: [1], account_ids: [1] })
  return [id, platform]
}
void check
