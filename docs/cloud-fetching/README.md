# Cloud Fetching

Some feeds only list their most recent posts. If a feed publishes quickly or too much time passes between fetches, posts can drop off the list before Foliole sees them. With Cloud Fetching, Foliole sets up a Worker and a D1 database in **your own** Cloudflare account. The service checks eligible subscriptions while your computer is off and temporarily stores new posts for Foliole to collect when it syncs again.

What it does and does not do:

- It fetches the subscriptions Foliole sends it, each at its own pace: a feed is fetched about twice in the time its list covers, from every 5 minutes for busy feeds to every 6 hours for quiet ones, and at once more often when a fetch finds many new posts. A failing feed is retried less and less often, at most a day apart. Every 5 minutes it fetches up to 12 feeds that are due, the most overdue first.
- It stores only new posts, one per entry, as the raw feed text (gzip). Once Foliole confirms it has stored them, their text is cleared and only a short key stays, so the same post is not stored again. Posts Foliole never collects are deleted after 365 days, and so are the keys. It does not parse or clean article bodies and never learns what you have read or saved.
- Feeds that are not UTF-8, or that it cannot split cleanly into posts, are kept as a whole copy whenever they change; Foliole parses those itself.
- A post larger than 1.8 MB after compression is not kept, and the feed shows as failing. When the database nears 400 MB (the free plan allows 500 MB), it stops storing new posts until Foliole collects; `GET /v1/status` reports `storageFull`.
- Subscriptions you mark **Fetch on this computer only** in Foliole are never sent to the Worker. Mark feeds whose address contains a private token, or that block automated requests, this way.
- The service requires an access token for sync. Foliole generates it when you connect through Cloudflare.

## Before you start

- **One Cloudflare account.** Start with the account where you want to run the service. The free plan can be used for personal subscriptions.
- **Cost.** On Workers Free, Cloudflare rejects requests or D1 queries that exceed daily limits until those limits reset at midnight UTC. On Workers Paid, Cloudflare can bill for usage above the included allowances. See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).

## Connect Cloudflare in Foliole

1. On the desktop that fetches your subscriptions, go to **Settings → Feed → Cloud Fetching** and choose **Connect Cloudflare**.
2. In your system browser, sign in to Cloudflare and authorize Foliole for the account where you want the service to run. If you authorized more than one account, choose one when Foliole prompts you.
3. If the account has no Workers subdomain, choose a name in Foliole. If prompted, open Workers & Pages, accept the Workers terms for that account, then continue in Foliole.
4. Foliole sets up the Worker and database, checks the connection, then starts syncing. Foliole requests revocation of temporary Cloudflare authorization when setup, an update, or deletion ends. Ongoing sync uses the separate access token.

If Foliole cannot verify the service, check your network and try connecting again with the same Cloudflare account. Cloudflare resources may already exist even if Foliole could not save the connection.

For details about how Foliole handles Cloud Fetching data, see the [Privacy Policy](https://foliole.app/privacy/).

## How collection works

On the computer that fetches your subscriptions, **Sync now** collects waiting posts and sends changes to the list of eligible subscriptions. During a refresh, Foliole collects from the cloud before fetching feeds directly. If posts are still waiting, Foliole continues collecting on later refreshes before resuming direct fetching. Posts it already has are skipped. Turning off **Collect posts from the cloud** pauses sync on this computer. The Cloudflare service keeps fetching.

## Updating

In **Settings → Feed → Cloud Fetching**, choose **Update cloud service** and authorize the same Cloudflare account. The update keeps the address, access token, and posts that have yet to sync. Existing managed connections use their original Cloudflare resource names. New services use `foliole-cloud-fetching` for the Worker and D1 database.

For a manually deployed Worker, keep the original Worker name, database ID, and token value when updating in place. If the previous deployment used `BUFFER_TOKEN`, set the same token as `CLOUD_FETCH_TOKEN` before uploading the new Worker.

## Deploy with Wrangler (developer alternative)

You need Node.js and the Wrangler CLI (`npm install -g wrangler`).

1. Copy this folder (`worker.js`, `wrangler.toml`) somewhere and open a terminal there.
2. Sign in: `wrangler login`.
3. Store the token: run `openssl rand -hex 24`, then run `wrangler secret put CLOUD_FETCH_TOKEN` and paste it.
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

Choose **Remove cloud service**. **Disconnect** clears the connection on this computer and leaves the service running in your Cloudflare account. To delete the Worker and D1 database, select **Also delete the service and its storage in Cloudflare**, choose **Delete service and disconnect**, and authorize Foliole for the same account. Deleting the database permanently removes posts still waiting in the cloud. Posts already collected stay in Feed.

For a manually deployed Worker, turn off Cloud Fetching in Foliole, then remove the Worker and D1 database in Cloudflare or with Wrangler.
