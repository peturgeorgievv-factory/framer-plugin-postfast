import { describe, expect, it, vi } from "vitest"
import { PluginError } from "../src/lib/errors"
import { PostFastError, type CreatePostsBody, type PostFastClient } from "../src/lib/postfast"
import type { AccountTarget } from "../src/lib/requests"
import {
    DEFAULT_RETRY_AFTER_SECONDS,
    NOW_DELAY_MINUTES,
    scheduledAtFor,
    sendItems,
    STOPPED_TEXT,
    type SendItem,
    type SendOptions,
} from "../src/lib/send"

const NOW = Date.parse("2026-12-21T10:00:00.000Z")

const TARGETS: AccountTarget[] = [
    { id: "x", platform: "X" },
    { id: "ig", platform: "INSTAGRAM" },
    { id: "pin", platform: "PINTEREST", pinterestBoardId: "42" },
]

const item = (id: string, media = true): SendItem => ({
    id,
    title: `Item ${id}`,
    url: `https://example.com/blog/${id}`,
    textFor: platform => `${id} on ${platform}`,
    loadMedia: async () => (media ? { blob: new Blob(["img"]), contentType: "image/png", type: "IMAGE" } : null),
})

const fakeClient = (createPosts: (body: CreatePostsBody) => Promise<string[]>) => {
    let uploads = 0
    const client = {
        getSignedUpload: vi.fn(async () => ({ key: `image/key-${++uploads}.png`, signedUrl: `https://storage.example/${uploads}` })),
        uploadToSignedUrl: vi.fn(async () => undefined),
        createPosts: vi.fn(createPosts),
    }
    return client as typeof client & PostFastClient
}

let counter = 0
const ids = (body: CreatePostsBody) => body.posts.map(() => `post-${++counter}`)

const options = (patch: Partial<SendOptions> = {}): SendOptions => ({
    timing: { kind: "now" },
    holdForApproval: true,
    intervalMinutes: 0,
    ...patch,
})

const hooks = { now: () => NOW, sleep: vi.fn(async () => undefined) }

describe("scheduledAtFor", () => {
    it("puts 'as soon as possible' a few minutes ahead and spaces items", () => {
        expect(scheduledAtFor({ kind: "now" }, 0, 60, NOW, NOW)).toBe(new Date(NOW + NOW_DELAY_MINUTES * 60_000).toISOString())
        expect(scheduledAtFor({ kind: "now" }, 2, 60, NOW, NOW)).toBe(
            new Date(NOW + NOW_DELAY_MINUTES * 60_000 + 120 * 60_000).toISOString(),
        )
    })

    it("never schedules closer than a minute to now, however long the uploads took", () => {
        const later = NOW + 10 * 60_000
        expect(scheduledAtFor({ kind: "now" }, 0, 0, NOW, later)).toBe(new Date(later + 60_000).toISOString())
    })

    it("uses the chosen time, and none for drafts", () => {
        const at = new Date("2026-12-24T09:00:00.000Z")
        expect(scheduledAtFor({ kind: "at", at }, 1, 1440, NOW, NOW)).toBe("2026-12-25T09:00:00.000Z")
        expect(scheduledAtFor({ kind: "draft" }, 0, 0, NOW, NOW)).toBeUndefined()
    })
})

describe("sendItems", () => {
    it("uploads each item's media once and creates held posts, the Pinterest one apart", async () => {
        const client = fakeClient(async body => ids(body))
        const outcomes = await sendItems(client, [item("a"), item("b")], TARGETS, options(), hooks)

        expect(client.getSignedUpload).toHaveBeenCalledTimes(2)
        expect(client.uploadToSignedUrl).toHaveBeenCalledTimes(2)
        expect(client.createPosts).toHaveBeenCalledTimes(4)
        const [first, second] = client.createPosts.mock.calls.map(call => call[0])
        expect(first).toMatchObject({ status: "SCHEDULED", approvalStatus: "PENDING_APPROVAL" })
        expect(first?.posts.map(post => post.socialMediaId)).toEqual(["x", "ig"])
        expect(first?.posts[0]).toMatchObject({
            content: "a on X",
            mediaItems: [{ key: "image/key-1.png", type: "IMAGE", sortOrder: 0 }],
            scheduledAt: new Date(NOW + NOW_DELAY_MINUTES * 60_000).toISOString(),
        })
        expect(second?.controls).toEqual({ pinterestBoardId: "42", pinterestLink: "https://example.com/blog/a" })
        expect(outcomes).toHaveLength(6)
        expect(outcomes.every(outcome => outcome.postId && !outcome.error)).toBe(true)
    })

    it("saves drafts without a time or an approval status", async () => {
        const client = fakeClient(async body => ids(body))
        await sendItems(client, [item("a", false)], [{ id: "x", platform: "X" }], options({ timing: { kind: "draft" } }), hooks)
        const body = client.createPosts.mock.calls[0]?.[0]
        expect(body?.status).toBe("DRAFT")
        expect(body).not.toHaveProperty("approvalStatus")
        expect(body?.posts[0]).not.toHaveProperty("scheduledAt")
        expect(body?.posts[0]).not.toHaveProperty("mediaItems")
    })

    it("sends approved posts when nothing is held", async () => {
        const client = fakeClient(async body => ids(body))
        await sendItems(client, [item("a")], [{ id: "x", platform: "X" }], options({ holdForApproval: false }), hooks)
        expect(client.createPosts.mock.calls[0]?.[0].approvalStatus).toBe("APPROVED")
    })

    it("retries one by one when PostFast refuses a request, so the others still go out", async () => {
        const client = fakeClient(async body => {
            if (body.posts.some(post => post.socialMediaId === "ig" && !post.mediaItems)) {
                throw new PostFastError("Instagram requires at least one image or video.", { status: 400 })
            }
            return ids(body)
        })
        const outcomes = await sendItems(client, [item("a", false)], TARGETS.slice(0, 2), options(), hooks)
        expect(outcomes.find(outcome => outcome.accountId === "x")?.postId).toBeTruthy()
        expect(outcomes.find(outcome => outcome.accountId === "ig")?.error).toBe("Instagram requires at least one image or video.")
    })

    it("waits longer each time when PostFast's wait can't be read", async () => {
        let calls = 0
        const client = fakeClient(async body => {
            calls += 1
            if (calls <= 3) throw new PostFastError("Too many requests. Please try again later.", { status: 429 })
            return ids(body)
        })
        const sleep = vi.fn<(ms: number, signal?: AbortSignal) => Promise<void>>(async () => undefined)
        const [outcome] = await sendItems(client, [item("a", false)], [{ id: "x", platform: "X" }], options(), { ...hooks, sleep })
        expect(sleep.mock.calls.map(call => call[0])).toEqual([60_000, 120_000, 180_000])
        expect(outcome?.postId).toBeTruthy()
    })

    it("waits out a 429 and tries again", async () => {
        let calls = 0
        const client = fakeClient(async body => {
            calls += 1
            if (calls === 1) throw new PostFastError("Too many requests. Please try again later.", { status: 429, retryAfterSeconds: null })
            return ids(body)
        })
        const sleep = vi.fn<(ms: number, signal?: AbortSignal) => Promise<void>>(async () => undefined)
        const onProgress = vi.fn()
        const outcomes = await sendItems(client, [item("a")], [{ id: "x", platform: "X" }], options(), {
            ...hooks,
            sleep,
            onProgress,
        })
        expect(sleep).toHaveBeenCalledWith(DEFAULT_RETRY_AFTER_SECONDS * 1000, undefined)
        expect(onProgress).toHaveBeenCalledWith(expect.objectContaining({ kind: "waiting" }))
        expect(outcomes[0]?.postId).toBeTruthy()
    })

    it("stops when PostFast's limit resets too late to wait", async () => {
        const client = fakeClient(async () => {
            throw new PostFastError("Too many requests. Please try again later.", { status: 429, retryAfterSeconds: 3600 })
        })
        const outcomes = await sendItems(client, [item("a"), item("b")], [{ id: "x", platform: "X" }], options(), hooks)
        expect(client.createPosts).toHaveBeenCalledTimes(1)
        expect(outcomes.map(outcome => outcome.error)).toEqual([
            "Too many requests. Please try again later. PostFast takes new requests again in about 60 minutes.",
            "Too many requests. Please try again later. PostFast takes new requests again in about 60 minutes.",
        ])
    })

    it("stops after a refused key instead of trying every post", async () => {
        const client = fakeClient(async () => {
            throw new PostFastError("Invalid API key.", { status: 403 })
        })
        const outcomes = await sendItems(client, [item("a"), item("b")], TARGETS, options(), hooks)
        expect(client.createPosts).toHaveBeenCalledTimes(1)
        expect(outcomes).toHaveLength(6)
        expect(new Set(outcomes.map(outcome => outcome.error))).toEqual(new Set(["Invalid API key."]))
    })

    it("fails an item whose media can't be read and goes on with the next", async () => {
        const client = fakeClient(async body => ids(body))
        const broken: SendItem = {
            ...item("a"),
            loadMedia: async () => {
                throw new PluginError("media.size", "The image is 40 MB and couldn't be made smaller than 10 MB.")
            },
        }
        const outcomes = await sendItems(client, [broken, item("b")], [{ id: "x", platform: "X" }], options(), hooks)
        expect(outcomes[0]).toMatchObject({ itemId: "a", error: "The image is 40 MB and couldn't be made smaller than 10 MB." })
        expect(outcomes[1]).toMatchObject({ itemId: "b" })
        expect(outcomes[1]?.postId).toBeTruthy()
    })

    it("adds a note when a post may have been created anyway", async () => {
        const client = fakeClient(async () => {
            throw new PostFastError("PostFast had a problem (HTTP 502). Try again later.", { status: 502, uncertain: true })
        })
        const [outcome] = await sendItems(client, [item("a")], [{ id: "x", platform: "X" }], options(), hooks)
        expect(outcome?.error).toBe(
            "PostFast had a problem (HTTP 502). Try again later. PostFast may have created the post anyway, so check PostFast before you send again.",
        )
    })

    it("stops when the user stops it", async () => {
        const controller = new AbortController()
        const client = fakeClient(async body => {
            controller.abort()
            return ids(body)
        })
        const outcomes = await sendItems(client, [item("a"), item("b")], [{ id: "x", platform: "X" }], options(), {
            ...hooks,
            signal: controller.signal,
        })
        expect(outcomes[0]?.postId).toBeTruthy()
        expect(outcomes[1]?.error).toBe(STOPPED_TEXT)
    })
})
