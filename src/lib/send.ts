import { PluginError, describeError } from "./errors"
import type { PreparedMedia } from "./media"
import { PostFastError, type ApprovalStatus, type MediaItem, type PostFastClient, type PostStatus } from "./postfast"
import { controlsFor, planRequests, type AccountTarget, type PlannedPost, type PlannedRequest } from "./requests"

export type Timing = { kind: "now" } | { kind: "at"; at: Date } | { kind: "draft" }

export type SendOptions = {
    timing: Timing
    /** Posts wait in PostFast until someone approves them there. Drafts ignore it. */
    holdForApproval: boolean
    /** Minutes between one item's posts and the next item's. */
    intervalMinutes: number
}

export type SendItem = {
    id: string
    title: string
    /** The item's address on the live site, '' when unknown. */
    url: string
    /** The post text for a network: the network's own text, else the main one. */
    textFor: (platform: string) => string
    /** The item's image or video, or null when it has none. Throws a PluginError the user can act on. */
    loadMedia: () => Promise<PreparedMedia | null>
}

export type PostOutcome = {
    itemId: string
    accountId: string
    postId?: string
    /** ISO time the post is scheduled for (none for drafts). */
    scheduledAt?: string
    error?: string
}

export type Progress =
    | { kind: "working"; message: string; done: number; total: number }
    | { kind: "waiting"; message: string; until: number; done: number; total: number }

/** PostFast has no instant publish: "as soon as possible" is this many minutes ahead. */
export const NOW_DELAY_MINUTES = 3
/** When PostFast's Retry-After can't be read (cross-origin): one minute, then two, then three. */
export const DEFAULT_RETRY_AFTER_SECONDS = 60
/** A longer wait means an hourly or daily budget is spent: stop instead of waiting. */
export const MAX_RETRY_AFTER_SECONDS = 5 * 60
const MAX_RATE_LIMIT_RETRIES = 3

export const STOPPED_TEXT = "Not sent: you stopped sending."

/** Errors after which no further request can succeed: stop instead of trying the rest. */
const stopsEverything = (error: unknown): boolean =>
    (error instanceof PluginError && error.code === "stopped") ||
    (error instanceof PostFastError &&
        (error.status === 0 ||
            error.status === 401 ||
            error.status === 403 ||
            error.status === 429 ||
            error.status >= 500 ||
            error.uncertain))

export const statusFor = (timing: Timing): { status: PostStatus; approval: (hold: boolean) => ApprovalStatus | undefined } =>
    timing.kind === "draft"
        ? { status: "DRAFT", approval: () => undefined }
        : { status: "SCHEDULED", approval: hold => (hold ? "PENDING_APPROVAL" : "APPROVED") }

/**
 * When the posts of the item at `index` go out. "As soon as possible" never falls closer than a
 * minute to the moment the posts are created, however long the uploads before took.
 */
export const scheduledAtFor = (
    timing: Timing,
    index: number,
    intervalMinutes: number,
    startedAt: number,
    now: number,
): string | undefined => {
    const offset = index * intervalMinutes * 60_000
    if (timing.kind === "draft") return undefined
    if (timing.kind === "at") return new Date(timing.at.getTime() + offset).toISOString()
    const planned = startedAt + NOW_DELAY_MINUTES * 60_000 + offset
    return new Date(Math.max(planned, now + 60_000)).toISOString()
}

export type SendHooks = {
    onProgress?: (progress: Progress) => void
    signal?: AbortSignal
    now?: () => number
    sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
}

const defaultSleep = (ms: number, signal?: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
            reject(new PluginError("stopped", STOPPED_TEXT))
            return
        }
        const timer = setTimeout(resolve, ms)
        signal?.addEventListener(
            "abort",
            () => {
                clearTimeout(timer)
                reject(new PluginError("stopped", STOPPED_TEXT))
            },
            { once: true },
        )
    })

/**
 * Creates one post per item and account: uploads each item's media once, then creates its posts
 * request by request. Every post gets an outcome; nothing is thrown.
 */
export const sendItems = async (
    client: PostFastClient,
    items: SendItem[],
    targets: AccountTarget[],
    options: SendOptions,
    { onProgress, signal, now = Date.now, sleep = defaultSleep }: SendHooks = {},
): Promise<PostOutcome[]> => {
    const total = items.length * targets.length
    const outcomes: PostOutcome[] = []
    const { status, approval } = statusFor(options.timing)
    const approvalStatus = approval(options.holdForApproval)
    const startedAt = now()
    let stop: string | null = null

    const done = () => outcomes.length
    const report = (message: string) => onProgress?.({ kind: "working", message, done: done(), total })

    /** Runs a call again after a 429, waiting out PostFast's Retry-After (or a minute when it can't be read). */
    const withRateLimit = async <T>(call: () => Promise<T>): Promise<T> => {
        for (let attempt = 0; ; attempt++) {
            try {
                return await call()
            } catch (error) {
                if (!(error instanceof PostFastError) || error.status !== 429 || attempt >= MAX_RATE_LIMIT_RETRIES) {
                    throw error
                }
                const seconds = error.retryAfterSeconds ?? DEFAULT_RETRY_AFTER_SECONDS * (attempt + 1)
                if (seconds > MAX_RETRY_AFTER_SECONDS) throw error
                onProgress?.({
                    kind: "waiting",
                    message: "PostFast asked to slow down.",
                    until: now() + seconds * 1000,
                    done: done(),
                    total,
                })
                await sleep(seconds * 1000, signal)
            }
        }
    }

    const fail = (itemId: string, accountIds: string[], error: string) => {
        for (const accountId of accountIds) outcomes.push({ itemId, accountId, error })
    }

    const createRequest = async (itemId: string, request: PlannedRequest<string>, scheduledAt: string | undefined) => {
        const created = (accountId: string, postId: string | undefined) =>
            outcomes.push({ itemId, accountId, postId, ...(scheduledAt ? { scheduledAt } : {}) })
        try {
            const ids = await withRateLimit(() => client.createPosts(request.body))
            request.tags.forEach((accountId, index) => created(accountId, ids[index]))
            return
        } catch (error) {
            const oneByOne = error instanceof PostFastError && error.status === 400 && request.body.posts.length > 1
            if (!oneByOne) {
                const text = describeError(error)
                fail(itemId, request.tags, text)
                if (stopsEverything(error)) stop = text
                return
            }
        }
        // PostFast refuses a whole request when one post is refused: send each alone so the others go out.
        for (const [index, accountId] of request.tags.entries()) {
            const post = request.body.posts[index]
            if (stop || !post) {
                fail(itemId, [accountId], stop ?? describeError(null))
                continue
            }
            report(`Creating posts (${done() + 1} of ${total})`)
            try {
                const [postId] = await withRateLimit(() => client.createPosts({ ...request.body, posts: [post] }))
                created(accountId, postId)
            } catch (error) {
                const text = describeError(error)
                fail(itemId, [accountId], text)
                if (stopsEverything(error)) stop = text
            }
        }
    }

    for (const [index, item] of items.entries()) {
        const accountIds = targets.map(target => target.id)
        if (!stop && signal?.aborted) stop = STOPPED_TEXT
        if (stop) {
            fail(item.id, accountIds, stop)
            continue
        }

        let mediaItems: MediaItem[] = []
        try {
            report(`Preparing “${item.title}”`)
            const media = await item.loadMedia()
            if (media) {
                report(`Uploading the ${media.type === "VIDEO" ? "video" : "image"} of “${item.title}”`)
                const upload = await withRateLimit(() => client.getSignedUpload(media.contentType))
                await client.uploadToSignedUrl(upload.signedUrl, media.contentType, media.blob)
                mediaItems = [{ key: upload.key, type: media.type, sortOrder: 0 }]
            }
        } catch (error) {
            const text = describeError(error)
            fail(item.id, accountIds, text)
            if (stopsEverything(error)) stop = text
            continue
        }

        const scheduledAt = scheduledAtFor(options.timing, index, options.intervalMinutes, startedAt, now())
        const planned: PlannedPost<string>[] = targets.map(target => {
            const controls = controlsFor(target, item.url)
            return {
                tag: target.id,
                input: {
                    content: item.textFor(target.platform),
                    socialMediaId: target.id,
                    ...(scheduledAt ? { scheduledAt } : {}),
                    ...(mediaItems.length ? { mediaItems } : {}),
                },
                ...(controls ? { controls } : {}),
            }
        })

        for (const request of planRequests(planned, status, approvalStatus)) {
            if (!stop && signal?.aborted) stop = STOPPED_TEXT
            if (stop) {
                fail(item.id, request.tags, stop)
                continue
            }
            report(`Creating posts (${done() + 1} of ${total})`)
            await createRequest(item.id, request, scheduledAt)
        }
    }
    return outcomes
}
