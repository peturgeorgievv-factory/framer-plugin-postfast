/**
 * A small browser client for the PostFast REST API (https://postfa.st/docs.md). It only sends
 * requests: what to do with an error is up to the caller.
 */

export const PRODUCTION_API_URL = "https://api.postfa.st"

/** Same-origin paths of the dev server's proxy (vite.config.ts), so development needs no CORS rule. */
export const DEV_API_PATH = "/__postfast/api"
export const DEV_UPLOAD_PATH = "/__postfast/upload"
export const DEV_UPLOAD_URL_HEADER = "x-postfast-upload-url"

/** Sent as X-PostFast-Client, so PostFast support can tell this integration apart. */
export const CLIENT_NAME = `framer-plugin-postfast/${__APP_VERSION__}`

const REQUEST_TIMEOUT_MS = 30_000
const UPLOAD_TIMEOUT_MS = 5 * 60_000

export type SocialAccount = {
    id: string
    platform: string
    platformUsername: string | null
    displayName: string | null
    connectionStatus: "CONNECTED" | "DISABLED" | string
    disabledReason: string | null
}

export type PinterestBoard = { id: string; boardId: string; name: string }
export type GbpLocation = { id: string; locationId: string; title: string; address?: string | null }
export type SignedUpload = { key: string; signedUrl: string }

export type MediaItem = { key: string; type: "IMAGE" | "VIDEO"; sortOrder: number }

export type PostInput = {
    content: string
    socialMediaId: string
    scheduledAt?: string
    mediaItems?: MediaItem[]
}

export type PostStatus = "SCHEDULED" | "DRAFT"
export type ApprovalStatus = "APPROVED" | "PENDING_APPROVAL"

export type CreatePostsBody = {
    posts: PostInput[]
    status: PostStatus
    approvalStatus?: ApprovalStatus
    controls?: Record<string, string>
}

/** An API answer other than 2xx, or no answer at all. */
export class PostFastError extends Error {
    /** HTTP status, or 0 when PostFast could not be reached. */
    readonly status: number
    /** PostFast's error code, when its `message` is one (e.g. `subscription.required`). */
    readonly code: string | null
    /** Seconds to wait before calling again (429 only), or null when the answer doesn't say. */
    readonly retryAfterSeconds: number | null
    /** True when the request may have been carried out even though no answer came back. */
    readonly uncertain: boolean

    constructor(
        message: string,
        options: { status: number; code?: string | null; retryAfterSeconds?: number | null; uncertain?: boolean },
    ) {
        super(message)
        this.name = "PostFastError"
        this.status = options.status
        this.code = options.code ?? null
        this.retryAfterSeconds = options.retryAfterSeconds ?? null
        this.uncertain = options.uncertain ?? false
    }
}

// PostFast puts the status text ("Bad Request") in `description` when it has no sentence.
const STATUS_TEXTS: Record<number, string> = {
    400: "Bad Request",
    401: "Unauthorized",
    402: "Payment Required",
    403: "Forbidden",
    404: "Not Found",
    409: "Conflict",
    413: "Payload Too Large",
    422: "Unprocessable Entity",
    429: "Too Many Requests",
    500: "Internal Server Error",
    502: "Bad Gateway",
    503: "Service Unavailable",
    504: "Gateway Timeout",
}
const STATUS_TEXT_SET = new Set(Object.values(STATUS_TEXTS))

const parseJson = (text: string): unknown => {
    try {
        return JSON.parse(text)
    } catch {
        return undefined
    }
}

/** PostFast's own words for an error: its description, else its message, else the status. */
export const describeErrorBody = (status: number, body: unknown): { text: string; code: string | null } => {
    const { message, description } = (body && typeof body === "object" ? body : {}) as {
        message?: unknown
        description?: unknown
    }
    const messageText = Array.isArray(message)
        ? message.filter((item): item is string => typeof item === "string").join("; ")
        : typeof message === "string"
          ? message.trim()
          : ""
    const code = typeof message === "string" && /^[A-Za-z][\w-]*(\.[\w-]+)+$/.test(message) ? message : null
    const descriptionText = typeof description === "string" ? description.trim() : ""
    const text =
        (descriptionText && !STATUS_TEXT_SET.has(descriptionText) ? descriptionText : "") ||
        messageText ||
        `HTTP ${status}${STATUS_TEXTS[status] ? ` ${STATUS_TEXTS[status]}` : ""}`
    return { text, code }
}

export const parseRetryAfter = (value: string | null): number | null => {
    if (!value) return null
    const seconds = Number(value)
    if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds)
    const date = Date.parse(value)
    return Number.isNaN(date) ? null : Math.max(0, Math.ceil((date - Date.now()) / 1000))
}

const reachError = (error: unknown, uncertain: boolean): PostFastError => {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
    const reason = timedOut ? "PostFast did not answer in time" : "PostFast could not be reached"
    return new PostFastError(`${reason}. Check your connection and try again.`, { status: 0, uncertain })
}

export type PostFastClientOptions = {
    apiKey: string
    /** `DEV_API_PATH` in development, `PRODUCTION_API_URL` in the built plugin. */
    baseUrl: string
    /** Development only: send uploads through the dev server instead of straight to storage. */
    proxyUploads?: boolean
    fetch?: typeof fetch
}

export const createPostFastClient = ({ apiKey, baseUrl, proxyUploads = false, fetch: fetchImpl }: PostFastClientOptions) => {
    const root = baseUrl.replace(/\/+$/, "")
    // A bare `fetch` reference loses its `window` binding in some browsers.
    const send: typeof fetch = fetchImpl ?? ((input, init) => globalThis.fetch(input, init))

    const request = async <T>(
        method: "GET" | "POST",
        path: string,
        { body, query }: { body?: unknown; query?: Record<string, string> } = {},
    ): Promise<T> => {
        const search = query ? `?${new URLSearchParams(query).toString()}` : ""
        let response: Response
        try {
            response = await send(`${root}${path}${search}`, {
                method,
                headers: {
                    "pf-api-key": apiKey,
                    "x-postfast-client": CLIENT_NAME,
                    accept: "application/json",
                    ...(body === undefined ? {} : { "content-type": "application/json" }),
                },
                body: body === undefined ? undefined : JSON.stringify(body),
                // A redirect would carry the key to another host.
                redirect: "error",
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            })
        } catch (error) {
            // Without an answer, a POST may still have been carried out.
            throw reachError(error, method === "POST")
        }
        let text = ""
        try {
            text = await response.text()
        } catch {
            // A body cut off mid-way reads as empty; the status still says what happened.
        }
        if (!response.ok) {
            const { text: described, code } = describeErrorBody(response.status, parseJson(text))
            // A 5xx body holds no sentence for people.
            const message =
                response.status >= 500 ? `PostFast had a problem (HTTP ${response.status}). Try again later.` : described
            throw new PostFastError(message, {
                status: response.status,
                code,
                // Readable cross-origin only when PostFast exposes the header.
                retryAfterSeconds: response.status === 429 ? parseRetryAfter(response.headers.get("retry-after")) : null,
                // A 5xx can come after the posts were saved.
                uncertain: method === "POST" && response.status >= 500,
            })
        }
        return (text ? parseJson(text) : undefined) as T
    }

    return {
        listAccounts: async (): Promise<SocialAccount[]> => {
            const accounts = await request<unknown>("GET", "/social-media/my-social-accounts")
            return Array.isArray(accounts) ? (accounts as SocialAccount[]) : []
        },

        listPinterestBoards: async (accountId: string): Promise<PinterestBoard[]> => {
            const boards = await request<unknown>(
                "GET",
                `/social-media/${encodeURIComponent(accountId)}/pinterest-boards`,
            )
            return Array.isArray(boards) ? (boards as PinterestBoard[]) : []
        },

        listGbpLocations: async (accountId: string): Promise<GbpLocation[]> => {
            const locations = await request<unknown>("GET", `/social-media/${encodeURIComponent(accountId)}/gbp-locations`)
            return Array.isArray(locations) ? (locations as GbpLocation[]) : []
        },

        getSignedUpload: async (contentType: string): Promise<SignedUpload> => {
            const uploads = await request<SignedUpload[]>("POST", "/file/get-signed-upload-urls", {
                body: { contentType, count: 1 },
            })
            const upload = Array.isArray(uploads) ? uploads[0] : undefined
            if (!upload?.key || !upload.signedUrl) {
                throw new PostFastError("PostFast returned no upload URL.", { status: 502 })
            }
            return upload
        },

        /** PUTs the file to a signed upload URL. The URL is a credential, so it is never logged. */
        uploadToSignedUrl: async (signedUrl: string, contentType: string, body: Blob): Promise<void> => {
            let response: Response
            try {
                response = proxyUploads
                    ? await send(DEV_UPLOAD_PATH, {
                          method: "PUT",
                          headers: { "content-type": contentType, [DEV_UPLOAD_URL_HEADER]: signedUrl },
                          body,
                          signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
                      })
                    : await send(signedUrl, {
                          method: "PUT",
                          headers: { "content-type": contentType },
                          body,
                          redirect: "error",
                          signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
                      })
            } catch (error) {
                throw reachError(error, false)
            }
            if (!response.ok) {
                throw new PostFastError(`PostFast's storage refused the file (HTTP ${response.status}).`, {
                    status: response.status,
                })
            }
        },

        createPosts: async (body: CreatePostsBody): Promise<string[]> => {
            const result = await request<{ postIds?: unknown }>("POST", "/social-posts", { body })
            const ids = result?.postIds
            if (!Array.isArray(ids) || ids.length !== body.posts.length || ids.some(id => typeof id !== "string")) {
                throw new PostFastError("PostFast answered without the ids of the new posts.", {
                    status: 502,
                    uncertain: true,
                })
            }
            return ids as string[]
        },
    }
}

export type PostFastClient = ReturnType<typeof createPostFastClient>

/** The client for where the plugin runs: the dev server's proxy in development, PostFast itself once built. */
export const clientFor = (apiKey: string): PostFastClient =>
    import.meta.env.DEV
        ? createPostFastClient({ apiKey, baseUrl: DEV_API_PATH, proxyUploads: true })
        : createPostFastClient({ apiKey, baseUrl: PRODUCTION_API_URL })
