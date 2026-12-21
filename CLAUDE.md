# CLAUDE.md

Public Framer plugin "PostFast" (plugin id `39482d` in `framer.json`): a Framer user picks CMS items
and each one becomes a post on their PostFast accounts through the PostFast REST API
(`pf-api-key` header), as soon as possible, at a time, as a draft or held for approval.

This repository is public: name no private repository, internal file, host, environment or
person in code, comments, docs, tests, fixtures or commit messages.

## API

- The public contract is https://postfa.st/docs.md (there is no OpenAPI spec).
- Calls used: `GET /social-media/my-social-accounts`, `GET /social-media/:id/pinterest-boards`,
  `GET /social-media/:id/gbp-locations`, `POST /file/get-signed-upload-urls` + PUT to the signed
  URL, `POST /social-posts`. When PostFast changes one of these (fields, errors, limits), update
  `src/lib/postfast.ts` and its tests.

## Origins and CORS (the plugin runs in the browser)

- The built plugin calls `https://api.postfa.st` and PUTs uploads to PostFast's storage straight
  from its own origin: `https://39482d.plugins.framercdn.com`, and during Framer's review and
  testing `https://39482d-<versionId>.plugins.framercdn.com`. PostFast's API and its upload
  storage must both allow both, for this plugin id only: a rule for every Framer plugin would let
  any plugin call PostFast from the browser. `npm run check-cors` checks them.
- Cross-origin, the browser hides `Retry-After` unless the API exposes it
  (`Access-Control-Expose-Headers`); without it the plugin waits 1, 2, then 3 minutes after a 429.
- Development never depends on those rules: `vite.config.ts` proxies `/__postfast/api` to
  `POSTFAST_API_URL` (default `https://api.postfa.st`) and forwards `/__postfast/upload` to the
  signed URL, for the dev server's own pages only. `import.meta.env.DEV` picks the route in
  `clientFor`.

## Rules

- Network rules stay in PostFast (media required, character limits, boards): the plugin sends what
  the user set up and shows PostFast's own error text. Copied here only: the upload sizes and MIME
  types (`src/lib/media.ts`) and the character limits for warnings (`src/lib/limits.ts`, never a
  block).
- The API key lives in `localStorage` of the plugin's origin only (Framer: plugin data is shared
  with the project, "Don't use this API to store sensitive data"). Never log it, never put it in a
  URL, never in plugin data. Logging out forgets the key and the picked accounts.
- The plugin only reads the project (no protected Framer methods), so it asks for no permissions.
- `controls` apply to every post of a `POST /social-posts` request, so Pinterest and Google
  Business Profile posts (board, location, the item's link) go in their own requests
  (`src/lib/requests.ts`). A 400 on a request of several posts is retried post by post, so one
  refused post doesn't stop the others; 401, 403, 5xx and no answer stop the whole send.
- "As soon as possible" is `scheduledAt` 3 minutes ahead (PostFast has no instant publish) and
  never closer than a minute to the moment of the request.
- User-facing text: plain English, no em dashes, no claim PostFast can't back. "TikTok" only,
  never a connection type.
- Runtime dependencies: React and `@framer/plugin` only. `npm audit --omit=dev` stays clean.

## Commands

- `npm run dev`: the plugin for Framer's development mode (`https://localhost:5173`); in Framer,
  Plugins > Developer Tools, then Open Development Plugin.
- `npm run dev:harness`: the plugin outside Framer at `http://localhost:5174/dev/harness.html`,
  against `dev/framer-mock.ts` (theme, mode and an unpublished site via the page's controls).
- `npm run mock`: a stand-in for the PostFast API with demo accounts (`scripts/mock-postfast.mjs`);
  `POSTFAST_API_URL=http://127.0.0.1:4010 npm run dev:harness` uses it. Its key is printed when it
  starts.
- `npm run check` (typecheck, lint, vitest), `npm run build`, `npm run pack` (`plugin.zip`).

## Testing against a real workspace

Create posts held for approval only (`PENDING_APPROVAL`), delete them afterwards
(`DELETE /social-posts/:id`), and check that none published. Never commit a key: `.env*` files
are ignored. Screenshots for the listing come from `npm run mock`, never from a real workspace.

## Release

Framer has no upload API: run `npm run pack`, then on the plugin's Marketplace page use the
three-dot menu next to the profile card, **New Version**, and upload `plugin.zip`. Bump
`version` in `package.json` and add a `CHANGELOG.md` entry first. The first version goes through
https://www.framer.com/marketplace?new=plugin (account and creator profile at least 7 days old,
one new plugin per 24 hours).

Never commit with AI attribution or `Co-Authored-By` trailers.
