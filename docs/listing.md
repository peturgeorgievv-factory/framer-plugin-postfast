# Framer Marketplace listing

Texts for the plugin composer (https://www.framer.com/marketplace?new=plugin). Every claim here is
backed by the plugin or by PostFast's own pages; keep it that way when you edit.

## Name

PostFast

## Category

Integrations (CMS as the second choice if the composer asks for one more)

## Tags

social media, CMS, scheduling, Instagram, LinkedIn, X, TikTok, Pinterest

## Tagline

Share your CMS items on 11 social networks.

## Description

Turn your CMS items into social posts without leaving Framer. Pick a collection and its items, and PostFast posts each one to X, LinkedIn, Facebook, Instagram, Threads, TikTok, YouTube, Pinterest, Bluesky, Telegram and Google Business Profile.

- Write the post once from your item's fields, such as `{Title}` and `{Summary}`, and give any network its own text.
- The link to the item on your live site is filled in from your published CMS page.
- The item's image goes with every post. A file field can send a video to YouTube or TikTok.
- Post as soon as possible, schedule for later, save drafts, or hold posts until someone approves them in PostFast.
- Pick the Pinterest board and the Google Business Profile location right in the plugin.
- See the result of every post. When a network refuses one, you get the reason and the other posts still go out.

The plugin is free. It needs a PostFast account: new accounts get a 7-day free trial with no credit card. The same PostFast account also works with PostFast's API and its connectors for Claude and ChatGPT.

## Byline / support

- Website: https://postfa.st
- Support: support@postfa.st
- Source: https://github.com/peturgeorgievv-factory/framer-plugin-postfast

## Screenshots

In `docs/screenshots/`, from the plugin with sample content and demo accounts (`npm run mock` and
`npm run dev:harness`), 760 x 1280 pixels:

1. `1-items.png`: picking CMS items.
2. `2-accounts.png`: picking accounts, with a disconnected one and its reason.
3. `3-post.png`: the text with fields and X's own text; `3b-preview.png`: the preview with each network's count.
4. `4-send.png`: a time, items an hour apart, held for approval.
5. `5-results.png`: the result of every post.

`dark/` has the accounts, post and results screens in dark mode. Retake them inside Framer if the
composer wants the Framer window around them.
