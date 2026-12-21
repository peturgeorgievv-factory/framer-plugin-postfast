import type { CollectionItem, Field, FieldDataEntry } from "@framer/plugin"
import { describe, expect, it } from "vitest"
import { defaultMediaField, defaultTemplate, fieldText, htmlToText, itemTitle, itemValues } from "../src/lib/fields"
import { renderItem } from "../src/lib/render"
import { normalizeName } from "../src/lib/template"

const field = (id: string, name: string, type: string, extra: Record<string, unknown> = {}) =>
    ({ id, name, type, ...extra }) as unknown as Field

const FIELDS = [
    field("title", "Title", "string"),
    field("summary", "Summary", "string"),
    field("body", "Content", "formattedText"),
    field("cover", "Cover", "image"),
    field("kind", "Category", "enum", { cases: [{ id: "c1", name: "Guides" }] }),
    field("count", "Reading time", "number"),
    field("link", "URL", "link"),
]

const item = (slug: string, fieldData: Record<string, unknown>, draft = false) =>
    ({ id: `id-${slug}`, slug, draft, fieldData }) as unknown as CollectionItem

describe("htmlToText", () => {
    it("keeps paragraphs and list items apart and decodes entities", () => {
        expect(htmlToText("<h2>Hi</h2><p>One &amp; two</p><ul><li>a</li><li>b&#39;s</li></ul><p>End&nbsp;here</p>")).toBe(
            "Hi\n\nOne & two\n\n• a\n\n• b's\n\nEnd here",
        )
    })

    it("drops scripts and styles", () => {
        expect(htmlToText("<style>p{}</style><p>Text</p><script>alert(1)</script>")).toBe("Text")
    })
})

describe("fieldText", () => {
    it("reads each type of text field", () => {
        const enumField = FIELDS[4] as Field
        expect(fieldText(enumField, { type: "enum", value: "c1" } as FieldDataEntry)).toBe("Guides")
        expect(fieldText(FIELDS[5] as Field, { type: "number", value: 5 } as FieldDataEntry)).toBe("5")
        expect(fieldText(FIELDS[2] as Field, { type: "formattedText", value: "<p>Hi</p>" } as FieldDataEntry)).toBe("Hi")
        expect(fieldText(FIELDS[3] as Field, { type: "image", value: undefined } as FieldDataEntry)).toBeUndefined()
        expect(fieldText(FIELDS[0] as Field, undefined)).toBeUndefined()
    })
})

describe("defaults", () => {
    it("starts with the title, a summary and the link", () => {
        expect(defaultTemplate(FIELDS)).toBe("{Title}\n\n{Summary}\n\n{url}")
        expect(defaultTemplate([field("name", "Name", "string")])).toBe("{Name}\n\n{url}")
        expect(defaultMediaField(FIELDS)).toBe("cover")
        expect(defaultMediaField([field("name", "Name", "string")])).toBe("")
    })

    it("names an item by its first text field, else its slug", () => {
        expect(itemTitle(item("a", { title: { type: "string", value: " Hello " } }), FIELDS)).toBe("Hello")
        expect(itemTitle(item("the-slug", {}), FIELDS)).toBe("the-slug")
    })
})

describe("renderItem", () => {
    const settings = {
        template: "{Title}: {Summary}\n\n{url}",
        overrides: { X: "{Title} {url}" },
        urlPattern: "https://example.com/blog/{slug}",
        mediaFieldId: "cover",
    }
    const blogItem = item("first-post", {
        title: { type: "string", value: "First post" },
        summary: { type: "string", value: "It begins" },
        link: { type: "link", value: "https://elsewhere.example/first" },
    })

    it("renders the main text and a network's own text", () => {
        const rendered = renderItem(blogItem, FIELDS, settings)
        expect(rendered.url).toBe("https://example.com/blog/first-post")
        expect(rendered.textFor("LINKEDIN")).toBe("First post: It begins\n\nhttps://example.com/blog/first-post")
        expect(rendered.textFor("X")).toBe("First post https://example.com/blog/first-post")
        expect(rendered.textFor("")).toBe("First post: It begins\n\nhttps://example.com/blog/first-post")
    })

    it("falls back to the item's own URL field without a pattern", () => {
        expect(renderItem(blogItem, FIELDS, { ...settings, urlPattern: "" }).url).toBe("https://elsewhere.example/first")
    })

    it("collects values by normalized field name", () => {
        expect(itemValues(blogItem, FIELDS, normalizeName).get("title")).toBe("First post")
    })
})
