# Security policy

## Reporting a vulnerability

Please don't open a public issue for a security problem. Report it privately, either through
[GitHub's private vulnerability reporting](https://github.com/peturgeorgievv-factory/framer-plugin-postfast/security/advisories/new)
or by email to [support@postfa.st](mailto:support@postfa.st), with the steps to reproduce it and
the version of the plugin you use.

We answer within a few working days and publish a fixed version as soon as it is ready.

## Supported versions

Only the latest version in the Framer Marketplace gets fixes.

## What the plugin does with your data

- The PostFast API key is kept in the browser's storage for the plugin's own origin. It is not
  stored in the Framer project, so other people in the project never see it, and it is never
  logged or put in a URL.
- The plugin calls only the PostFast API (`https://api.postfa.st`) and PostFast's upload storage.
  It sends PostFast the post text, the item's link and its media file, nothing else.
- The plugin only reads the Framer project. It asks for no permission to change it.
