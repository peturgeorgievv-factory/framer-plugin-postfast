/**
 * Post text and URL templates: `{Field name}` is replaced with the item's value for that field.
 * Names match without regard to case or repeated spaces. A name that matches nothing stays as
 * written, so the preview shows it.
 */
const PLACEHOLDER = /\{([^{}\n]{1,80})\}/g
// Not global, so `test` keeps no state between calls.
const HAS_PLACEHOLDER = /\{[^{}\n]{1,80}\}/

/** Names every template has on top of the collection's own fields. */
export const BUILT_IN_PLACEHOLDERS = ["url", "slug"] as const

export const normalizeName = (name: string): string => name.trim().replace(/\s+/g, " ").toLowerCase()

export const placeholdersOf = (template: string): string[] => [
    ...new Set(Array.from(template.matchAll(PLACEHOLDER), match => (match[1] ?? "").trim())),
]

export const renderTemplate = (template: string, valueOf: (name: string) => string | undefined): string =>
    template.replace(PLACEHOLDER, (match, name: string) => valueOf(normalizeName(name)) ?? match)

/** Keeps at most one blank line between paragraphs and trims the ends. */
export const tidyText = (text: string): string =>
    text
        .replace(/\r\n?/g, "\n")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()

/** Encodes a value for a URL path or query, keeping slashes so a stored path still works. */
export const encodeUrlValue = (value: string): string => encodeURIComponent(value).replace(/%2F/gi, "/")

export const isHttpUrl = (value: string): boolean => {
    try {
        const url = new URL(value)
        return url.protocol === "https:" || url.protocol === "http:"
    } catch {
        return false
    }
}

/** The item's address from a pattern such as `https://example.com/blog/{slug}`, or '' when it isn't one. */
export const renderUrl = (pattern: string, valueOf: (name: string) => string | undefined): string => {
    if (!pattern.trim()) return ""
    const rendered = renderTemplate(pattern.trim(), name => {
        const value = valueOf(name)
        return value === undefined ? undefined : encodeUrlValue(value.trim())
    })
    return !HAS_PLACEHOLDER.test(rendered) && isHttpUrl(rendered) ? rendered : ""
}
