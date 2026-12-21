#!/usr/bin/env node
// A stand-in for the PostFast API and its upload storage, with demo accounts, to work on the
// plugin without a PostFast account: `npm run mock`, then
// `POSTFAST_API_URL=http://127.0.0.1:4010 npm run dev:harness` (or `npm run dev`).
// It answers the calls the plugin makes, roughly the way PostFast does; PostFast itself decides.
// Switches: POST /__control {"keyValid":false} | {"rateLimited":true} | {"status500":true},
// POST /__reset, GET /__state (the calls and posts it got).
import http from "node:http"
import { randomUUID } from "node:crypto"

const PORT = Number(process.env.MOCK_PORT || 4010)
const KEY = process.env.MOCK_KEY || "pf_demo_key_0123456789"
const BASE = `http://127.0.0.1:${PORT}`

const account = (n, platform, platformUsername, displayName, disabledReason = null) => ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    platform,
    platformUsername,
    displayName,
    connectionStatus: disabledReason ? "DISABLED" : "CONNECTED",
    disabledReason,
})

const ACCOUNTS = [
    account(1, "X", "acmestudio", "Acme Studio"),
    account(2, "LINKEDIN", null, "Acme Studio"),
    account(3, "FACEBOOK", null, "Acme Studio"),
    account(4, "INSTAGRAM", "acmestudio", null),
    account(5, "THREADS", "acmestudio", null),
    account(6, "TIKTOK", "acmestudio", "Acme Studio"),
    account(7, "YOUTUBE", null, "Acme Studio"),
    account(8, "PINTEREST", "acmestudio", "Acme Studio"),
    account(9, "BLUESKY", "acmestudio.bsky.social", "Acme Studio"),
    account(10, "TELEGRAM", null, "Acme Studio News"),
    account(11, "GOOGLE_BUSINESS_PROFILE", null, "Acme Studio"),
    account(12, "INSTAGRAM", "acme.archive", "Acme Archive", "TOKEN_REVOKED"),
    account(13, "X", "acmejobs", "Acme Jobs", "MANUAL"),
]
const byId = new Map(ACCOUNTS.map(item => [item.id, item]))
const PINTEREST_ID = ACCOUNTS[7].id
const GBP_ID = ACCOUNTS[10].id

const BOARDS = [
    { id: randomUUID(), boardId: "1000000000000000001", name: "Blog posts" },
    { id: randomUUID(), boardId: "1000000000000000002", name: "Design inspiration" },
]
const LOCATIONS = [
    { id: randomUUID(), locationId: "accounts/1000000001/locations/2000000001", title: "Acme Studio", address: "12 Market Street, Springfield" },
]

const NAMES = {
    X: "X",
    INSTAGRAM: "Instagram",
    TIKTOK: "TikTok",
    PINTEREST: "Pinterest",
    YOUTUBE: "YouTube",
    BLUESKY: "Bluesky",
    THREADS: "Threads",
}
const LIMITS = { BLUESKY: 300, THREADS: 500, INSTAGRAM: 2200, LINKEDIN: 3000, X: 4000 }
const NEEDS_MEDIA = new Set(["INSTAGRAM", "TIKTOK", "PINTEREST", "YOUTUBE"])

const state = { keyValid: true, rateLimited: false, status500: false, calls: [], uploads: {}, posts: {} }

const send = (response, status, body, headers = {}) => {
    response.writeHead(status, { "content-type": "application/json", ...headers })
    response.end(body === undefined ? "" : JSON.stringify(body))
}
const badRequest = (response, code, description) =>
    send(response, 400, { statusCode: 400, message: code, error: "Bad Request", description })

const readBody = request =>
    new Promise(resolve => {
        const chunks = []
        request.on("data", chunk => chunks.push(chunk))
        request.on("end", () => resolve(Buffer.concat(chunks)))
    })

const checkPost = (post, status, controls) => {
    const target = byId.get(post.socialMediaId)
    if (!target) return ["notFound.socialMediasNotFound", "This account is not in the workspace."]
    if (status !== "DRAFT" && target.connectionStatus !== "CONNECTED") {
        return ["socialMediaDisconnected", `This ${target.platform} account is disconnected. Reconnect it before scheduling posts.`]
    }
    const media = post.mediaItems ?? []
    if (NEEDS_MEDIA.has(target.platform) && !media.length) {
        return [`media.${target.platform.toLowerCase()}`, `${NAMES[target.platform]} posts require at least one video or image. Please add media to your post.`]
    }
    if (target.platform === "YOUTUBE" && !media.some(item => item.type === "VIDEO")) {
        return ["media.youtube", "YouTube posts require a video."]
    }
    const limit = LIMITS[target.platform]
    if (limit && (post.content ?? "").length > limit) {
        return [`contentLength.${target.platform.toLowerCase()}`, `Content exceeds ${target.platform} maximum of ${limit} characters (current: ${post.content.length})`]
    }
    if (target.platform === "PINTEREST" && status !== "DRAFT" && !controls?.pinterestBoardId) {
        return ["pinterest.boardRequired", "A Pinterest board must be selected before scheduling a post"]
    }
    if (target.platform === "GOOGLE_BUSINESS_PROFILE" && status !== "DRAFT" && !controls?.gbpLocationId) {
        return ["gbp.locationRequired", "A Google Business Profile location must be selected before scheduling a post"]
    }
    return null
}

const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, BASE)
    const path = url.pathname
    if (!path.startsWith("/__")) state.calls.push(`${request.method} ${path}`)

    // Switches
    if (path === "/__control" && request.method === "POST") {
        Object.assign(state, JSON.parse((await readBody(request)).toString() || "{}"))
        return send(response, 200, { keyValid: state.keyValid, rateLimited: state.rateLimited, status500: state.status500 })
    }
    if (path === "/__reset" && request.method === "POST") {
        Object.assign(state, { keyValid: true, rateLimited: false, status500: false, calls: [], uploads: {}, posts: {} })
        return send(response, 200, { ok: true })
    }
    if (path === "/__state") return send(response, 200, state)

    // Upload storage: a signed PUT, no key.
    if (path.startsWith("/__upload/") && request.method === "PUT") {
        const body = await readBody(request)
        state.uploads[decodeURIComponent(path.slice("/__upload/".length))] = {
            bytes: body.length,
            contentType: request.headers["content-type"],
        }
        return send(response, 200)
    }

    if (request.headers["pf-api-key"] !== KEY || !state.keyValid) {
        return send(response, 403, {
            statusCode: 403,
            message:
                "Invalid API key. The provided key does not match any workspace. Make sure you are using the key from Workspace Settings, not a placeholder or key from another service.",
            error: "Forbidden",
        })
    }
    if (state.rateLimited) {
        return send(response, 429, { statusCode: 429, message: "Too many requests. Please try again later.", error: "Too Many Requests" }, { "retry-after": "30" })
    }
    if (state.status500) return send(response, 500, { statusCode: 500, message: "Internal server error", error: "Internal Server Error" })

    if (request.method === "GET" && path === "/social-media/my-social-accounts") return send(response, 200, ACCOUNTS)
    const boards = path.match(/^\/social-media\/([^/]+)\/pinterest-boards$/)
    if (request.method === "GET" && boards) return send(response, 200, boards[1] === PINTEREST_ID ? BOARDS : [])
    const locations = path.match(/^\/social-media\/([^/]+)\/gbp-locations$/)
    if (request.method === "GET" && locations) return send(response, 200, locations[1] === GBP_ID ? LOCATIONS : [])

    if (request.method === "POST" && path === "/file/get-signed-upload-urls") {
        const { contentType, count = 1 } = JSON.parse((await readBody(request)).toString() || "{}")
        const prefix = contentType?.startsWith("image/") ? "image" : "video"
        const extension = (contentType?.split("/")[1] ?? "bin").replace("quicktime", "mov").replace("jpeg", "jpg")
        return send(
            response,
            201,
            Array.from({ length: count }, () => {
                const key = `${prefix}/${randomUUID()}.${extension}`
                return { key, signedUrl: `${BASE}/__upload/${encodeURIComponent(key)}?signature=demo` }
            }),
        )
    }

    if (request.method === "POST" && path === "/social-posts") {
        const body = JSON.parse((await readBody(request)).toString() || "{}")
        const posts = Array.isArray(body.posts) ? body.posts : []
        const status = body.status ?? "SCHEDULED"
        if (!posts.length || posts.length > 15) return badRequest(response, "badRequest", "Send 1 to 15 posts per request.")
        for (const post of posts) {
            if (status === "DRAFT" && post.scheduledAt) return badRequest(response, "badRequest", "ScheduledAt is not allowed for DRAFT status")
            if (status !== "DRAFT" && !post.scheduledAt) return badRequest(response, "badRequest", "All posts must have scheduledAt when status is SCHEDULED")
            const problem = checkPost(post, status, body.controls)
            if (problem) return badRequest(response, problem[0], problem[1])
        }
        const postIds = posts.map(post => {
            const id = randomUUID()
            state.posts[id] = { ...post, id, status, approvalStatus: body.approvalStatus ?? "APPROVED", controls: body.controls ?? null }
            return id
        })
        return send(response, 201, { postIds })
    }

    const one = path.match(/^\/social-posts\/([^/]+)$/)
    if (request.method === "DELETE" && one) {
        const deleted = Boolean(state.posts[one[1]])
        delete state.posts[one[1]]
        return send(response, deleted ? 200 : 404, deleted ? { deleted } : { statusCode: 404, message: "notFound", error: "Not Found" })
    }

    return send(response, 404, { statusCode: 404, message: `Cannot ${request.method} ${path}`, error: "Not Found" })
})

server.listen(PORT, "127.0.0.1", () => {
    console.log(`Mock PostFast API on ${BASE}`)
    console.log(`API key: ${KEY}`)
    console.log(`Run the plugin against it: POSTFAST_API_URL=${BASE} npm run dev:harness`)
})
