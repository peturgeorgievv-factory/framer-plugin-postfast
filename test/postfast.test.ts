import { describe, expect, it, vi } from "vitest"
import {
    CLIENT_NAME,
    createPostFastClient,
    describeErrorBody,
    DEV_UPLOAD_PATH,
    DEV_UPLOAD_URL_HEADER,
    parseRetryAfter,
    PostFastError,
} from "../src/lib/postfast"

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } })

const clientWith = (fetch: typeof globalThis.fetch, proxyUploads = false) =>
    createPostFastClient({ apiKey: "test-key", baseUrl: "https://api.example.test/", fetch, proxyUploads })

describe("describeErrorBody", () => {
    it("prefers PostFast's description over a code", () => {
        expect(
            describeErrorBody(400, {
                message: "socialMediaDisconnected",
                description: "This X account is disconnected. Reconnect it before scheduling posts.",
            }).text,
        ).toBe("This X account is disconnected. Reconnect it before scheduling posts.")
    })

    it("uses the message when the description is only a status text", () => {
        const described = describeErrorBody(403, {
            message: "Invalid API key. The provided key does not match any workspace.",
            description: "Forbidden",
        })
        expect(described.text).toBe("Invalid API key. The provided key does not match any workspace.")
        expect(described.code).toBeNull()
    })

    it("reads a dotted message as a code", () => {
        expect(describeErrorBody(403, { message: "subscription.required", description: "Your plan isn't active." })).toEqual({
            text: "Your plan isn't active.",
            code: "subscription.required",
        })
    })

    it("joins validation messages", () => {
        expect(describeErrorBody(400, { message: ["posts must be an array", "status is invalid"] }).text).toBe(
            "posts must be an array; status is invalid",
        )
    })

    it("falls back to the status", () => {
        expect(describeErrorBody(404, undefined).text).toBe("HTTP 404 Not Found")
    })
})

describe("parseRetryAfter", () => {
    it("reads seconds and dates", () => {
        expect(parseRetryAfter("42")).toBe(42)
        expect(parseRetryAfter(null)).toBeNull()
        expect(parseRetryAfter("soon")).toBeNull()
        const inTenSeconds = new Date(Date.now() + 10_000).toUTCString()
        expect(parseRetryAfter(inTenSeconds)).toBeGreaterThanOrEqual(9)
    })
})

describe("createPostFastClient", () => {
    it("sends the key, the client name and refuses redirects", async () => {
        const fetch = vi.fn(async () => json(200, [{ id: "a", platform: "X" }]))
        const accounts = await clientWith(fetch).listAccounts()
        expect(accounts).toEqual([{ id: "a", platform: "X" }])
        const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
        expect(url).toBe("https://api.example.test/social-media/my-social-accounts")
        const headers = init.headers as Record<string, string>
        expect(headers["pf-api-key"]).toBe("test-key")
        expect(headers["x-postfast-client"]).toBe(CLIENT_NAME)
        expect(init.redirect).toBe("error")
    })

    it("turns a refused key into PostFast's own sentence", async () => {
        const fetch = vi.fn(async () =>
            json(403, { statusCode: 403, message: "Invalid API key. The provided key does not match any workspace.", error: "Forbidden" }),
        )
        const error = await clientWith(fetch)
            .listAccounts()
            .catch((caught: unknown) => caught)
        expect(error).toBeInstanceOf(PostFastError)
        expect((error as PostFastError).status).toBe(403)
        expect((error as PostFastError).message).toBe("Invalid API key. The provided key does not match any workspace.")
    })

    it("reads Retry-After on a 429 when it is readable", async () => {
        const fetch = vi.fn(async () => json(429, { message: "Too many requests. Please try again later." }, { "retry-after": "17" }))
        const error = (await clientWith(fetch)
            .createPosts({ posts: [{ content: "x", socialMediaId: "a" }], status: "DRAFT" })
            .catch((caught: unknown) => caught)) as PostFastError
        expect(error.status).toBe(429)
        expect(error.retryAfterSeconds).toBe(17)
        expect(error.uncertain).toBe(false)
    })

    it("leaves the wait unknown when Retry-After can't be read (cross-origin)", async () => {
        const fetch = vi.fn(async () => json(429, { message: "Too many requests. Please try again later." }))
        const error = (await clientWith(fetch)
            .listAccounts()
            .catch((caught: unknown) => caught)) as PostFastError
        expect(error.retryAfterSeconds).toBeNull()
    })

    it("marks a 5xx on a POST as uncertain, with a sentence for people", async () => {
        const fetch = vi.fn(async () => json(500, { message: "Internal server error" }))
        const error = (await clientWith(fetch)
            .createPosts({ posts: [{ content: "x", socialMediaId: "a" }], status: "DRAFT" })
            .catch((caught: unknown) => caught)) as PostFastError
        expect(error.uncertain).toBe(true)
        expect(error.message).toBe("PostFast had a problem (HTTP 500). Try again later.")
    })

    it("marks a POST that got no answer as uncertain", async () => {
        const fetch = vi.fn(async () => {
            throw new TypeError("Failed to fetch")
        })
        const error = (await clientWith(fetch)
            .createPosts({ posts: [{ content: "x", socialMediaId: "a" }], status: "DRAFT" })
            .catch((caught: unknown) => caught)) as PostFastError
        expect(error.status).toBe(0)
        expect(error.uncertain).toBe(true)
        expect(error.message).toBe("PostFast could not be reached. Check your connection and try again.")
    })

    it("checks that every new post got an id", async () => {
        const fetch = vi.fn(async () => json(201, { postIds: ["one"] }))
        await expect(
            clientWith(fetch).createPosts({
                posts: [
                    { content: "a", socialMediaId: "1" },
                    { content: "b", socialMediaId: "2" },
                ],
                status: "DRAFT",
            }),
        ).rejects.toMatchObject({ uncertain: true })
    })

    it("uploads straight to the signed URL once built", async () => {
        const fetch = vi.fn(async () => new Response(null, { status: 200 }))
        await clientWith(fetch).uploadToSignedUrl("https://storage.example/key?sig=1", "image/png", new Blob(["x"]))
        const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
        expect(url).toBe("https://storage.example/key?sig=1")
        expect((init.headers as Record<string, string>)["content-type"]).toBe("image/png")
        expect((init.headers as Record<string, string>)["pf-api-key"]).toBeUndefined()
    })

    it("uploads through the dev server in development", async () => {
        const fetch = vi.fn(async () => new Response(null, { status: 200 }))
        await clientWith(fetch, true).uploadToSignedUrl("https://storage.example/key?sig=1", "image/png", new Blob(["x"]))
        const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
        expect(url).toBe(DEV_UPLOAD_PATH)
        expect((init.headers as Record<string, string>)[DEV_UPLOAD_URL_HEADER]).toBe("https://storage.example/key?sig=1")
    })

    it("reports a refused upload", async () => {
        const fetch = vi.fn(async () => new Response("denied", { status: 403 }))
        await expect(
            clientWith(fetch).uploadToSignedUrl("https://storage.example/key", "image/png", new Blob(["x"])),
        ).rejects.toThrow("PostFast's storage refused the file (HTTP 403).")
    })
})
