import { describe, expect, it } from "vitest"
import { normalizeName, placeholdersOf, renderTemplate, renderUrl, tidyText } from "../src/lib/template"

const values = new Map([
    ["title", "Hello & welcome"],
    ["short description", "A short one"],
    ["slug", "hello/world"],
])
const valueOf = (name: string) => values.get(name)

describe("templates", () => {
    it("lists the names in braces", () => {
        expect(placeholdersOf("{Title}\n{ url }\n{Title}")).toEqual(["Title", "url"])
    })

    it("matches names without regard to case or spaces", () => {
        expect(renderTemplate("{TITLE} / {Short   Description}", valueOf)).toBe("Hello & welcome / A short one")
        expect(normalizeName("  Short   Description ")).toBe("short description")
    })

    it("leaves names that match nothing as written", () => {
        expect(renderTemplate("{Title} {Missing}", valueOf)).toBe("Hello & welcome {Missing}")
    })

    it("keeps one blank line between paragraphs", () => {
        expect(tidyText("  a  \n\n\n\nb \r\n")).toBe("a\n\nb")
    })
})

describe("renderUrl", () => {
    it("encodes values but keeps slashes", () => {
        expect(renderUrl("https://example.com/blog/{slug}", valueOf)).toBe("https://example.com/blog/hello/world")
        expect(renderUrl("https://example.com/?q={Title}", valueOf)).toBe("https://example.com/?q=Hello%20%26%20welcome")
    })

    it("is empty when a name matches nothing or it isn't a web address", () => {
        expect(renderUrl("https://example.com/{Nope}", valueOf)).toBe("")
        expect(renderUrl("example.com/{slug}", valueOf)).toBe("")
        expect(renderUrl("", valueOf)).toBe("")
    })

    it("gives the same answer on every call", () => {
        const pattern = "https://example.com/blog/{slug}"
        expect([renderUrl(pattern, valueOf), renderUrl(pattern, valueOf), renderUrl(pattern, valueOf)]).toEqual([
            "https://example.com/blog/hello/world",
            "https://example.com/blog/hello/world",
            "https://example.com/blog/hello/world",
        ])
    })
})
