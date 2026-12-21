<p align="center">
  <img src="public/icon.svg" width="80" height="80" alt="PostFast logo" />
</p>

# PostFast for Framer

Share the items of your Framer CMS on social media with [PostFast](https://postfa.st): pick a collection, pick its items, and each one becomes a post on X, LinkedIn, Facebook, Instagram, Threads, TikTok, YouTube, Pinterest, Bluesky, Telegram and Google Business Profile. Post them as soon as possible, at a time you choose, as drafts, or held for approval in PostFast.

The plugin is free and open source (MIT).

![Picking the accounts to post to](docs/screenshots/2-accounts.png)

## What it does

- **Posts from your CMS.** The post text comes from a template over the item's fields, such as `{Title}` and `{Summary}`, with the item's link on your live site. Each network can have its own text.
- **Finds the item's link.** For a collection with a CMS page on your published site, the link (`https://your-site.com/blog/{slug}`) is filled in for you. You can change it.
- **Sends the item's image or video.** Pick an image field, or a file field for a video (YouTube, TikTok). Images PostFast can't take as they are (AVIF, SVG, over 10 MB) are converted to JPEG first.
- **All of PostFast's networks**, with the Pinterest board and the Google Business Profile location picked in the plugin.
- **Your call on timing.** As soon as possible (PostFast schedules a few minutes ahead), at a time, as drafts to finish in PostFast, or held until someone approves them in PostFast. Several items can go out spaced apart.
- **Shows what happened.** Each post's result, with PostFast's own words when a network refuses one; the other posts still go out.

## What you need

- **A PostFast account.** New accounts get a 7-day free trial on every plan, with no credit card. [Start at app.postfa.st](https://app.postfa.st).
- **A workspace API key.** In PostFast, open **API** in the side menu and click **Generate API Key**. Only workspace admins can create keys. A workspace has one key: if yours is already used by another app, use the same key, because generating a new one stops the old one.
- **Social accounts connected in PostFast.** The plugin posts to the accounts of the workspace the key belongs to.

## How to use it

1. In Framer, open the plugin from the Plugins menu, or from a CMS collection.
2. Paste your API key and click **Connect**. The plugin shows how many accounts it found.
3. **Items:** pick a collection and the items to share. Items you already sent from this browser say so.
4. **Accounts:** pick the accounts. Disconnected accounts are listed with the reason and can't be picked until you reconnect them in PostFast. A Pinterest account needs a board, a Google Business Profile account a location.
5. **Post:** pick the image or video field, check the item link and write the text. Click a network to give it its own text. A warning shows when a text is longer than a network takes.
6. **Send:** choose when, and whether the posts wait for approval in PostFast, then send. The results list every post.

To log out, use **Log out** at the top of the plugin or in the plugin's menu. It removes the key from this browser.

### Fields in templates

- Any text field of the collection, by its name in braces: `{Title}`, `{Summary}`, `{Short description}`. Case and extra spaces don't matter. Formatted text becomes plain text; dates, numbers, options and links work too.
- `{url}`: the item's link, from the **Item link** pattern. Without a pattern, a field named `URL` or `Link` that holds a web address.
- `{slug}`: the item's slug.

A name in braces that matches no field stays as written, and the plugin warns about it.

Pinterest pins and the Learn more button of Google Business Profile posts link to the item too.

### Limits

PostFast checks every post when it is created, and its answer is what counts: a post a network can't take (too long, no image for Instagram or TikTok, no video for YouTube) comes back with PostFast's reason, and the others still go out. The plugin copies only PostFast's upload sizes, to avoid sending a file PostFast would refuse: images up to 10 MB, videos up to 250 MB (MP4, MOV, WebM).

If PostFast asks the plugin to slow down (HTTP 429), the plugin waits and carries on by itself, showing a countdown.

## Privacy and security

- The API key is kept in your browser's storage for the plugin, not in the Framer project: other people in the project never see it, and Framer's plugin data, which they can read, never holds it.
- The plugin talks only to the PostFast API (`https://api.postfa.st`) and PostFast's upload storage. It sends the post text, the item's link and its media file, nothing else. It collects no usage data.
- Requests carry an `X-PostFast-Client: framer-plugin-postfast/<version>` header so PostFast support can tell where a request came from.
- The plugin only reads your project: it never changes your CMS or your canvas.

To report a vulnerability, see [SECURITY.md](./SECURITY.md).

## Development

```bash
git clone https://github.com/peturgeorgievv-factory/framer-plugin-postfast.git
cd framer-plugin-postfast
npm install
npm run dev
```

Then in Framer: open a project, choose **Plugins > Developer Tools** in the main menu, then **Plugins > Open Development Plugin**. The plugin loads from `https://localhost:5173`. An ad blocker may block localhost; allow framer.com if it does.

In development, the plugin calls PostFast through the dev server (`/__postfast/api` and `/__postfast/upload` in `vite.config.ts`), so nothing depends on PostFast's CORS rules. `POSTFAST_API_URL` points it at another API.

To work on the plugin without Framer, `npm run dev:harness` serves it at `http://localhost:5174/dev/harness.html` with a sample CMS (`dev/framer-mock.ts`), in light or dark mode. To work without a PostFast account too, start the stand-in API with demo accounts and point the harness at it:

```bash
npm run mock
POSTFAST_API_URL=http://127.0.0.1:4010 npm run dev:harness
```

The mock prints the key to paste. Its switches (an invalid key, a 429, an error) are listed at the top of `scripts/mock-postfast.mjs`.

| Command | What it does |
| --- | --- |
| `npm run check` | Typecheck, lint and unit tests. |
| `npm run build` | The production build in `dist/`. |
| `npm run pack` | Builds and packs `plugin.zip` for the Framer Marketplace. |
| `npm run mock` | The stand-in PostFast API, on port 4010. |
| `npm run check-cors` | Checks that PostFast's API and upload storage allow the plugin's origins. |

## License

[MIT](./LICENSE)
