# Cloud fetching (Cloudflare Worker + D1)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/campfirium/foliole/tree/dev/docs/feed-buffer)

Foliole fetches your feed subscriptions on one computer. When that computer is off for a few days, busy feeds can publish more posts than they list, and the older ones slide out before Foliole sees them. Cloud fetching is a small Worker you deploy to **your own** Cloudflare account. It keeps fetching while your computer is off and holds new posts until Foliole collects them.

What it does and does not do:

- It fetches the subscriptions Foliole sends it, each at its own pace: a feed is fetched about twice in the time its list covers, from every 5 minutes for busy feeds to every 6 hours for quiet ones, and at once more often when a fetch finds many new posts. A failing feed is retried less and less often, at most a day apart. Every 5 minutes it fetches up to 12 feeds that are due, the most overdue first.
- It stores only new posts, one per entry, as the raw feed text (gzip). Once Foliole confirms it has stored them, their text is cleared and only a short key stays, so the same post is not stored again. Posts Foliole never collects are deleted after 365 days, and so are the keys. It does not parse or clean article bodies and never learns what you have read or saved.
- Feeds that are not UTF-8, or that it cannot split cleanly into posts, are kept as a whole copy whenever they change; Foliole parses those itself.
- A post larger than 1.8 MB after compression is not kept, and the feed shows as failing. When the database nears 400 MB (the free plan allows 500 MB), it stops storing new posts until Foliole collects; `GET /v1/status` reports `storageFull`.
- Subscriptions you mark **Fetch on this computer only** in Foliole are never sent to the Worker. Mark feeds whose address contains a private token, or that block automated requests, this way.
- Everything is protected by a token only you know. It is off until you turn it on in Foliole.

## Before you start

- **A GitHub account.** The deploy button copies this folder into a new repository in your own GitHub account, and Cloudflare deploys from that copy. Sign up at github.com first if you have none; it is free.
- **A Cloudflare account.** The free plan is enough for personal use and needs no card.
- **Cost.** On a free account (no Workers Paid plan), nothing is ever charged: when a daily limit is used up, the Worker simply pauses until the next day and Foliole tells you. If your account is on **Workers Paid**, use beyond the plan's allowance is billed, so check your usage there.

## Deploy (no terminal)

1. In Foliole, open **Settings → Feed → Cloud fetching** and click **Generate token**. The token is copied for you and shown in the Token field.
2. Click **Deploy to Cloudflare** (in Foliole, or the button above) and sign in to Cloudflare and GitHub when asked.
3. On the deploy page, keep the suggested names, paste the token into **BUFFER_TOKEN**, and deploy. Cloudflare creates the D1 database, the schedule and the Worker for you.
4. When it is done, copy the Worker address, e.g. `https://foliole-feed-buffer.<you>.workers.dev`.
5. Back in Foliole, enter the address (the generated token is still in the Token field) and turn on **Collect from cloud fetching**. Foliole checks that the Worker answers before it saves anything.

The Worker creates its tables on first use.

## Connect Foliole

Turn it on only on the computer that fetches your subscriptions. On every refresh Foliole first collects what the Worker stored and confirms it, then sends the list of subscriptions (without the ones fetched on this computer only), and only then fetches the feeds itself. Posts it already has are skipped. When a long time off left more than one refresh can collect, Foliole keeps collecting on the next refreshes before it fetches the feeds itself again.

## Updating

Your copy does not update itself. When a new Foliole needs a newer Worker, **Settings → Feed → Cloud fetching** says the Worker is an older version and stops collecting until it is updated:

- In the repository the button made in your GitHub account, replace `worker.js` and `wrangler.toml` with the ones in this folder (edit them on github.com and commit). Cloudflare deploys the change on its own, and the address and token stay the same.
- Or deploy again with the button, then enter the new address and token in Foliole and delete the old Worker.

## Deploy with the terminal (alternative)

You need Node.js and the Wrangler CLI (`npm install -g wrangler`).

1. Copy this folder (`worker.js`, `wrangler.toml`) somewhere and open a terminal there.
2. Sign in: `wrangler login`.
3. Store the token: generate one in Foliole (or run `openssl rand -hex 24`), then `wrangler secret put BUFFER_TOKEN` and paste it.
4. Deploy: `wrangler deploy`. It creates the D1 database on the first deploy. Note the address it prints.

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

Turn cloud fetching off in Foliole first. Then delete the Worker and the `foliole-feed-buffer` D1 database in the Cloudflare dashboard (or `wrangler delete` and `wrangler d1 delete foliole-feed-buffer`), and the repository the button made in your GitHub account if you no longer want it.
