# Feed buffer (Cloudflare Worker + D1)

Foliole fetches your feed subscriptions on one computer. When that computer is off for a few days, busy feeds can publish more posts than they list, and the older ones slide out before Foliole sees them. The Feed buffer is a small Worker you deploy to **your own** Cloudflare account. It keeps fetching while your computer is off and holds new posts until Foliole collects them.

What it does and does not do:

- It fetches the subscriptions Foliole sends it, each at its own pace: a feed is fetched about twice in the time its list covers, from every 5 minutes for busy feeds to every 6 hours for quiet ones, and at once more often when a fetch finds many new posts. A failing feed is retried less and less often, at most a day apart. Every 5 minutes it fetches up to 12 feeds that are due, the most overdue first.
- It stores only new posts, one per entry, as the raw feed text (gzip). Once Foliole confirms it has stored them, their text is cleared and only a short key stays, so the same post is not stored again. Posts Foliole never collects are deleted after 365 days, and so are the keys. It does not parse or clean article bodies and never learns what you have read or saved.
- Feeds that are not UTF-8, or that it cannot split cleanly into posts, are kept as a whole copy whenever they change; Foliole parses those itself.
- A post larger than 1.8 MB after compression is not kept, and the feed shows as failing. When the database nears 400 MB (the free plan allows 500 MB), it stops storing new posts until Foliole collects; `GET /v1/status` reports `storageFull`.
- Subscriptions you mark **Fetch on this computer only** in Foliole are never sent to the Worker. Mark feeds whose address contains a private token, or that block automated requests, this way.
- Everything is protected by a token only you know. It is off until you turn it on in Foliole.

The free Workers and D1 plans are enough for personal use and need no card.

## Deploy

You need Node.js and the Wrangler CLI (`npm install -g wrangler`), and a Cloudflare account.

1. Copy this folder (`worker.js`, `wrangler.toml`) somewhere and open a terminal there.
2. Sign in: `wrangler login`.
3. Create the database: `wrangler d1 create foliole-feed-buffer`. Copy the `database_id` it prints into `wrangler.toml`.
4. Choose a long random token (at least 16 characters, e.g. `openssl rand -hex 24`) and store it as a secret: `wrangler secret put BUFFER_TOKEN`.
5. Deploy: `wrangler deploy`. Note the address it prints, e.g. `https://foliole-feed-buffer.<you>.workers.dev`.

The Worker creates its tables on first use.

## Connect Foliole

On the computer that fetches your subscriptions, open **Feed → Manage subscriptions → Cloud buffer**, enter the Worker address and the token, and turn it on. On every refresh Foliole first collects what the buffer stored and confirms it, then sends the list of subscriptions (without the ones fetched on this computer only), and only then fetches the feeds itself. Posts it already has are skipped. When a long time off left more than one refresh can collect, Foliole keeps collecting on the next refreshes before it fetches the feeds itself again.

## API (for reference)

All requests need `Authorization: Bearer <token>`.

| Request | Purpose |
| --- | --- |
| `GET /v1/status` | Counts, last run time, subscription list version, `storageFull`. |
| `PUT /v1/subscriptions` | `{ "version": n, "subscriptions": [{ "id", "url" }] }`. Replaces the list; accepted only when `version` is higher than the stored one (otherwise `409` with the stored version). Removed subscriptions lose their stored posts. |
| `GET /v1/entries?after=<cursor>&limit=<n>` | Entries after the cursor, oldest first: `{ entries: [{ seq, sourceId, kind, contentType, fetchedAt, body }], cursor, hasMore }`. `body` is base64 of gzip. `kind` is `rss`, `atom` or `json` for one-post feed documents, or `snapshot` for a whole feed. Pages hold at most 200 entries or about 4 MB. |
| `POST /v1/ack` | `{ "upToSeq": n }`: Foliole has stored every entry up to `n`; their text is cleared (`{ cleared, upToSeq }`). Cumulative, so sending it again is harmless. |
| `POST /v1/run` | Fetch now (up to 12 feeds, due or not) instead of waiting for the schedule. |

## Remove

`wrangler delete` removes the Worker; `wrangler d1 delete foliole-feed-buffer` removes the stored posts. Turn the buffer off in Foliole first.
