import { describe, expect, it } from "vitest"
import { checkLength, limitOf, xLength } from "../src/lib/limits"
import { urlPatternFrom } from "../src/lib/site-url"

describe("xLength", () => {
    it("counts a link as 23 characters, however long", () => {
        expect(xLength("Read https://example.com/blog/a-very-long-slug-that-goes-on-and-on")).toBe(5 + 23)
    })

    it("counts wide characters twice", () => {
        expect(xLength("日本")).toBe(4)
        expect(xLength("abc")).toBe(3)
    })
})

describe("checkLength", () => {
    it("warns over a network's limit", () => {
        expect(checkLength("BLUESKY", "a".repeat(301), false)).toEqual({ length: 301, limit: 300, over: true })
        expect(checkLength("THREADS", "a".repeat(500), false)?.over).toBe(false)
    })

    it("uses TikTok's shorter limit for videos", () => {
        expect(limitOf("TIKTOK", true)).toBe(2200)
        expect(limitOf("TIKTOK", false)).toBe(4000)
    })

    it("says nothing for a network it doesn't know", () => {
        expect(checkLength("MASTODON", "a", false)).toBeUndefined()
    })
})

describe("urlPatternFrom", () => {
    it("joins the site address and the detail page path", () => {
        expect(urlPatternFrom("https://acme.framer.website", "/blog/:slug")).toBe("https://acme.framer.website/blog/{slug}")
        expect(urlPatternFrom("https://www.acme.com/", "/journal/:slug")).toBe("https://www.acme.com/journal/{slug}")
    })

    it("is empty without a published site or a detail page", () => {
        expect(urlPatternFrom(null, "/blog/:slug")).toBe("")
        expect(urlPatternFrom("https://acme.com", null)).toBe("")
        expect(urlPatternFrom("https://acme.com", "/about")).toBe("")
        expect(urlPatternFrom("not a url", "/blog/:slug")).toBe("")
    })
})
