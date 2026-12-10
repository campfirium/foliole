# Cloud fetching (Cloudflare Worker + D1)

Foliole fetches your feed subscriptions on one computer. When that computer is off for a few days, busy feeds can publish more posts than they list, and the older ones slide out before Foliole sees them. Cloud fetching is a small Worker you deploy to **your own** Cloudflare account. It keeps fetching while your computer is off and holds new posts until Foliole collects them.

What it does and does not do:

- It fetches the subscriptions Foliole sends it, each at its own pace: a feed is fetched about twice in the time its list covers, from every 5 minutes for busy feeds to every 6 hours for quiet ones, and at once more often when a fetch finds many new posts. A failing feed is retried less and less often, at most a day apart. Every 5 minutes it fetches up to 12 feeds that are due, the most overdue first.
- It stores only new posts, one per entry, as the raw feed text (gzip). Once Foliole confirms it has stored them, their text is cleared and only a short key stays, so the same post is not stored again. Posts Foliole never collects are deleted after 365 days, and so are the keys. It does not parse or clean article bodies and never learns what you have read or saved.
- Feeds that are not UTF-8, or that it cannot split cleanly into posts, are kept as a whole copy whenever they change; Foliole parses those itself.
- A post larger than 1.8 MB after compression is not kept, and the feed shows as failing. When the database nears 400 MB (the free plan allows 500 MB), it stops storing new posts until Foliole collects; `GET /v1/status` reports `storageFull`.
- Subscriptions you mark **Fetch on this computer only** in Foliole are never sent to the Worker. Mark feeds whose address contains a private token, or that block automated requests, this way.
- Everything is protected by a token only you know. It is off until you turn it on in Foliole.

## Before you start

- **One Cloudflare account.** Start with the account where you want to run the service. The free plan can be used for personal subscriptions.
- **Cost.** On Workers Free, Cloudflare rejects requests or D1 queries that exceed daily limits until those limits reset at midnight UTC. On Workers Paid, Cloudflare can bill for usage above the included allowances. See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).

## Connect Cloudflare in Foliole

1. On the desktop that fetches your subscriptions, go to **Settings → Feed → Cloud fetching** and choose **Connect Cloudflare**.
2. Sign in to Cloudflare and authorize Foliole in your browser. If Cloudflare lists multiple accounts, select the account you want to use in Foliole. If it has no Workers subdomain, choose a name in Foliole.
3. Foliole creates and checks the service in your account, then starts syncing. The Cloudflare authorization is temporary. Foliole uses a separate service token for ongoing sync.

The Worker creates its tables on first use.

## How collection works

Turn it on only on the computer that fetches your subscriptions. On every refresh Foliole first collects what the Worker stored and confirms it, then sends the list of subscriptions (without the ones fetched on this computer only), and only then fetches the feeds itself. Posts it already has are skipped. When a long time off left more than one refresh can collect, Foliole keeps collecting on the next refreshes before it fetches the feeds itself again.

## Updating

In **Settings → Feed → Cloud fetching**, choose **Update cloud service** and authorize the same Cloudflare account. The update keeps the address, access token, and posts that have yet to sync. For a manually deployed Worker, update the Worker with Wrangler using the same database binding and token.

## Deploy with Wrangler (developer alternative)

You need Node.js and the Wrangler CLI (`npm install -g wrangler`).

1. Copy this folder (`worker.js`, `wrangler.toml`) somewhere and open a terminal there.
2. Sign in: `wrangler login`.
3. Store the token: run `openssl rand -hex 24`, then run `wrangler secret put BUFFER_TOKEN` and paste it.
4. Deploy: `wrangler deploy`. It creates the D1 database on the first deploy.
5. In Foliole, expand **Manual connection (advanced)**. Enter the Worker address and the access token, then choose **Save**. Use the address printed by Wrangler or the loopback address from `wrangler dev`.

## API (for reference)

All requests need `Authorization: Bearer <token>`.

| Request | Purpose |
| --- | --- |
| `GET /v1/status` | `protocol` (Foliole asks for a new deploy when it is older than it speaks), counts, last run time, per-feed failures, subscription list version, `storageFull`. |
| `PUT /v1/subscriptions` | `{ "version": n, "subscriptions": [{ "id", "url" }] }`. Replaces the list; accepted only when `version` is higher than the stored one (otherwise `409` with the stored version). Removed subscriptions lose their stored posts. |
| `GET /v1/entries?after=<cursor>&limit=<n>` | Entries after the cursor, oldest first: `{ entries: [{ seq, sourceId, kind, contentType, fetchedAt, body }], cursor, hasMore }`. `body` is base64 of gzip. `kind` is `rss`, `atom` or `json` for one-post feed documents, or `snapshot` for a whole feed. Pages hold at most 200 entries or about 4 MB. |
| `POST /v1/ack` | `{ "upToSeq": n }`: Foliole has stored every entry up to `n`; their text is cleared (`{ cleared, upToSeq }`). Cumulative, so sending it again is harmless. |
| `POST /v1/run` | Fetch now (up to 12 feeds, due or not) instead of waiting for the schedule. |

## Remove

Choose **Remove cloud service**. **Disconnect** clears the connection on this computer and leaves the service in your Cloudflare account. To delete the Worker and D1 database, explicitly select **Also delete the service and its storage in Cloudflare**. Deleting the database permanently removes posts that have yet to sync.

For a manually deployed Worker, turn off cloud fetching in Foliole, then remove the Worker and D1 database in Cloudflare or with Wrangler.
