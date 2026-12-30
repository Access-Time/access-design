# Proposal: share a snapshot

Status: built. The build follows the spec decisions, which this document now matches. The share server is in `apps/share-server`. The README section [Share screens with a link](../../README.md#share-screens-with-a-link) describes the delivered behavior.

## Problem

A designer wants a team member's opinion on some screens. Today they run `access-design export`, then upload the file somewhere, such as a Notion HTML block. That takes several steps, and the team member needs access to the place where the file is.

## Summary

`access-design share` exports the selected screens, uploads the export to a **share server**, and prints a public link. The link works for 10 minutes on the public share server, and then the share is deleted. A share is a snapshot: to share changes, run the command again. See the **Share** and **Share server** terms in [GLOSSARY.md](../../GLOSSARY.md), and [ADR 0002](../adr/0002-share-server-serves-the-export-as-uploaded.md).

## CLI

```sh
access-design share "Sign in · Mobile" screens/sign-in/desktop.html
```

```text
Shared 2 screens. Anyone with the link can open it until 14:32 (10 minutes).
https://<deployment>.convex.site/s/<id>
Do not share confidential work.
```

1. The command selects screens exactly as `access-design export` does, and accepts `--design-folder`.
2. It makes the same self-contained entry document as `export`, in memory. It writes no local file and has no `--output`.
3. If the document is larger than 10 MB, it stops before it uploads.
4. It sends the document to the share server and prints the link and the expiry time from the answer.

The CLI picks the share server in this order:

1. `--server <url>`.
2. The `ACCESS_DESIGN_SHARE_URL` environment variable.
3. The public share server URL built into the CLI.

The CLI sends nothing that identifies the user. It talks to the share server only over HTTP and has no Convex dependency.

Each failure prints one line and exits with code 1:

| Answer | Message |
| --- | --- |
| 413 | The export is larger than 10 MB. Share fewer screens. |
| 429 | Too many shares, try again later. |
| 400 | The share server accepts only files from access-design export. |
| Network failure, 5xx, or an answer that is not the expected JSON | The share server is not available. Try again later, or use --server. |
| The upload does not finish in 10 minutes | The upload took too long. Check your connection, or share fewer screens. |

## Share server

The code is in `apps/share-server`, a private workspace package with the dependencies `convex` and `@convex-dev/rate-limiter`, and `convex-test` for tests. It is not part of the published npm package. It has the same MIT licence as the rest of the repository.

### Upload: `POST /shares`

- The body is the raw HTML, with `Content-Type: text/html`. It is not multipart, because Convex limits multipart bodies to 20 MiB.
- The server checks, in this order, and rejects:
  - a body over 10 MB, with 413;
  - more than 10 shares an hour from one IP address, or more than 200 shares a day in total, with 429. The IP address comes from `x-forwarded-for`;
  - a body without the export's generated marker, with 400.
- The server stores the body in Convex file storage. It saves a row with the share id, the storage id, and `expiresAt`. In the same mutation, it schedules the deletion mutation at `expiresAt`.
- The answer is 201 with JSON: `{ "url": "...", "expiresAt": "..." }`. `url` is the full share link, and `expiresAt` is an ISO 8601 time.

The share id has 16 URL-safe characters from a cryptographic random source.

### Lifetime

Each share server reads its lifetime from the Convex environment variable `SHARE_LIFETIME_MINUTES`. The default is 10. The timer starts at upload. The CLI never chooses the lifetime. A self-hosted share server can set a longer one.

### Serve: `GET /s/<id>`

The server serves the stored document unchanged, with these headers:

```text
Content-Type: text/html; charset=utf-8
Content-Security-Policy: sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; connect-src data:; form-action 'none'
Cache-Control: no-store
```

If the share does not exist, or `expiresAt` has passed, the server answers 404 with one short page: "This share has expired or does not exist." It sends the same Content Security Policy and `Cache-Control: no-store`, and does not tell an expired share from an unknown one.

### Deletion

1. A scheduled mutation deletes the file and the row at `expiresAt`. Convex runs a scheduled mutation exactly once and retries it after internal errors.
2. The serve route refuses a share after `expiresAt`, even if the deletion is late.
3. A cron job sweeps expired shares every 5 minutes, as a backup.
4. A cron job deletes, every hour, each stored file that is older than one hour and has no share row. This covers an upload that stopped after it stored the file and before it saved the row.

### Viewer notice

The server serves the document unchanged, so shared pages show no banner in v1. The CLI tells the sharer that the link is public and when it expires.

## Public share server

- It runs in a separate Convex project, `access-design-share`, in the team's existing Convex team, on the Starter (pay-as-you-go) plan.
- It uses the default `<deployment>.convex.site` address. Custom domains need the Pro plan.
- The production deployment has a per-deployment usage limit: a monthly egress disable limit of 20 GB, with an email warning at 10 GB. The team spending limit is not used, because it would pause every project in the team.
- The `Share server` GitHub workflow deploys the production deployment when a change to `apps/share-server` reaches `main`. It runs the share server's typecheck and tests first. It uses a production deploy key in the `CONVEX_DEPLOY_KEY` repository secret. A maintainer can also run the workflow by hand, or deploy with `npx convex deploy` from `apps/share-server`.
- Known risk: a share can navigate the viewer's tab to another site, because no Content Security Policy directive blocks navigation of a top-level page. ADR 0002 records why we accept this.
- Known risk: Convex terms §9.3(iv) say that only the customer's users may access the platform. This fits poorly with anonymous uploads. We accept the risk for now and will review it if use grows.

## Tests

1. Share server: unit tests with `convex-test` for upload, the size and marker checks, the rate limits, serving and its headers, expiry, and deletion.
2. CLI: `shareCommand.spec.ts` against a local fake HTTP server. It covers the upload body, the share server order, and each error message.
3. Manual check on a real deployment, outside `pnpm verify`. Results on the dev deployment on 2026-12-30: the 404 page has the Content Security Policy, `Cache-Control` and `Content-Type` headers unchanged, and Convex replaces any `x-forwarded-for` value from the client with the one address it saw, so the first entry is the client. The lost-file sweep runs on the dev deployment and keeps the file of a live share. The other items wait for the production deployment.
   - the `Content-Security-Policy` header reaches the browser unchanged;
   - `x-forwarded-for` gives the client IP address;
   - the cron job runs;
   - a share made with the released CLI works in a browser, and answers 404 after 10 minutes;
   - the per-deployment egress limit and its warning are set.
4. Browser: the export canvas Playwright test also serves the export over plain HTTP with the share headers, and checks pages, screens, screen links, images, and fonts in the opaque sandbox origin.

## Docs

1. A README section on sharing: the link is public, it lasts 10 minutes on the public share server, do not share confidential work, and report abuse with a GitHub issue.
2. Self-hosting steps in that section: deploy `apps/share-server`, set `SHARE_LIFETIME_MINUTES`, and use `--server` or `ACCESS_DESIGN_SHARE_URL`.
3. A `share` row in the README command table.

## Out of scope for v1

- Early delete (`--delete`) and delete tokens.
- Accounts, sign-in, and passwords.
- A banner in the shared page.
- Comments, versions, and live updates.
- A takedown endpoint.
