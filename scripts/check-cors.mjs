#!/usr/bin/env node
// Checks that PostFast's API and its upload storage let this plugin call them from Framer:
// the production origin, a version origin (as during Framer's review), and never another plugin.
//   npm run check-cors                        the API only
//   POSTFAST_API_KEY=... npm run check-cors   the API and the upload storage
// POSTFAST_API_URL points it at another API. The key is never printed.
import { readFileSync } from "node:fs"

const { id } = JSON.parse(readFileSync(new URL("../framer.json", import.meta.url), "utf8"))
const apiUrl = (process.env.POSTFAST_API_URL || "https://api.postfa.st").replace(/\/+$/, "")
const apiKey = process.env.POSTFAST_API_KEY

const origins = [
    { origin: `https://${id}.plugins.framercdn.com`, allowed: true, label: "production" },
    { origin: `https://${id}-a1b2c3d4.plugins.framercdn.com`, allowed: true, label: "a version (review)" },
    { origin: "https://ffffff.plugins.framercdn.com", allowed: false, label: "another plugin" },
]

let failures = 0
const report = (ok, text) => {
    if (!ok) failures += 1
    console.log(`${ok ? "ok  " : "FAIL"} ${text}`)
}

const preflight = async (url, origin, method, headers) => {
    const response = await fetch(url, {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": method, "Access-Control-Request-Headers": headers },
    })
    return {
        status: response.status,
        allowOrigin: response.headers.get("access-control-allow-origin"),
        allowHeaders: (response.headers.get("access-control-allow-headers") || "").toLowerCase(),
    }
}

const exposedHeaders = async (url, origin) => {
    const response = await fetch(url, { headers: { Origin: origin } })
    await response.arrayBuffer()
    return (response.headers.get("access-control-expose-headers") || "").toLowerCase()
}

console.log(`Plugin ${id}, API ${apiUrl}\n`)

for (const { origin, allowed, label } of origins) {
    const result = await preflight(`${apiUrl}/social-posts`, origin, "POST", "pf-api-key,x-postfast-client,content-type")
    const passes = result.allowOrigin === origin && ["pf-api-key", "x-postfast-client", "content-type"].every(h => result.allowHeaders.includes(h))
    report(
        passes === allowed,
        `API, ${label}: ${passes ? "allowed" : `not allowed (HTTP ${result.status}, Allow-Origin ${result.allowOrigin ?? "none"})`}`,
    )
}

const exposed = await exposedHeaders(`${apiUrl}/social-media/my-social-accounts`, origins[0].origin)
console.log(
    `${exposed.includes("retry-after") ? "ok  " : "note"} API exposes Retry-After: ${exposed.includes("retry-after") ? "yes" : "no (after a 429 the plugin waits 1, 2, then 3 minutes)"}`,
)

if (!apiKey) {
    console.log("\nSkipped the upload storage: set POSTFAST_API_KEY to check it.")
} else {
    // The check asks PostFast for one signed upload URL: it creates no post and uploads nothing.
    console.log("\nUsing POSTFAST_API_KEY from the environment to check the upload storage.")
    const response = await fetch(`${apiUrl}/file/get-signed-upload-urls`, {
        method: "POST",
        headers: { "pf-api-key": apiKey, "content-type": "application/json" },
        body: JSON.stringify({ contentType: "image/png", count: 1 }),
    })
    if (!response.ok) {
        report(false, `Storage: PostFast refused the upload URL request (HTTP ${response.status})`)
    } else {
        const [upload] = await response.json()
        const target = new URL(upload.signedUrl)
        // A preflight carries no signature: the object URL without its query is enough.
        const objectUrl = `${target.origin}${target.pathname}`
        for (const { origin, allowed, label } of origins) {
            const result = await preflight(objectUrl, origin, "PUT", "content-type")
            const passes = result.allowOrigin === origin || result.allowOrigin === "*"
            report(passes === allowed, `Storage, ${label}: ${passes ? "allowed" : `not allowed (HTTP ${result.status})`}`)
        }
    }
}

console.log(failures ? `\n${failures} check(s) failed.` : "\nAll checks passed.")
process.exitCode = failures ? 1 : 0
