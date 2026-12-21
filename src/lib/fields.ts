import type { CollectionItem, Field, FieldDataEntry } from "@framer/plugin"

/** Field types whose value reads as text in a post. */
const TEXT_TYPES = new Set<Field["type"]>(["string", "formattedText", "number", "date", "enum", "link", "boolean"])

export const textFieldsOf = (fields: readonly Field[]): Field[] => fields.filter(field => TEXT_TYPES.has(field.type))

/** Image fields, and file fields (a video, for YouTube or TikTok). */
export const mediaFieldsOf = (fields: readonly Field[]): Field[] =>
    fields.filter(field => field.type === "image" || field.type === "file")

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

const decodeEntities = (text: string): string =>
    text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
        if (entity[0] === "#") {
            const code = entity[1]?.toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10)
            return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
        }
        return ENTITIES[entity.toLowerCase()] ?? match
    })

/** Formatted text (HTML) as plain text: paragraphs and list items on their own lines. */
export const htmlToText = (html: string): string =>
    decodeEntities(
        html
            .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
            .replace(/<br\s*\/?>/gi, "\n")
            .replace(/<li[^>]*>/gi, "\n• ")
            .replace(/<\/(p|div|h[1-6]|li|ul|ol|blockquote|pre|figure|table|tr)>/gi, "\n\n")
            .replace(/<[^>]+>/g, ""),
    )
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()

/** A date in the language of the user's browser, the likely language of their posts. */
export const formatDate = (value: string, withTime: boolean, locale?: string): string => {
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return value
    return new Intl.DateTimeFormat(locale, withTime ? { dateStyle: "long", timeStyle: "short" } : { dateStyle: "long" }).format(
        date,
    )
}

/** The text of one field of an item, or undefined when the field has no text form or no value. */
export const fieldText = (field: Field, entry: FieldDataEntry | undefined): string | undefined => {
    if (!entry) return undefined
    switch (entry.type) {
        case "string":
            return entry.value
        case "formattedText":
            return htmlToText(entry.value)
        case "number":
            return String(entry.value)
        case "boolean":
            return entry.value ? "Yes" : "No"
        case "link":
            return entry.value
        case "date":
            return entry.value ? formatDate(entry.value, field.type === "date" && field.displayTime === true) : undefined
        case "enum": {
            if (field.type !== "enum") return undefined
            return field.cases.find(item => item.id === entry.value)?.name
        }
        default:
            return undefined
    }
}

/** Values by normalized field name (see `normalizeName`), for templates. */
export const itemValues = (
    item: CollectionItem,
    fields: readonly Field[],
    normalize: (name: string) => string,
): Map<string, string> => {
    const values = new Map<string, string>()
    for (const field of textFieldsOf(fields)) {
        const text = fieldText(field, item.fieldData[field.id])
        const key = normalize(field.name)
        // Two fields can share a name; the first one wins, as in the field list.
        if (text !== undefined && !values.has(key)) values.set(key, text)
    }
    return values
}

/** A readable name for an item in lists: its first text field, else its slug. */
export const itemTitle = (item: CollectionItem, fields: readonly Field[]): string => {
    for (const field of fields) {
        if (field.type !== "string") continue
        const entry = item.fieldData[field.id]
        if (entry?.type === "string" && entry.value.trim()) return entry.value.trim()
    }
    return item.slug || "Untitled"
}

const SUMMARY_NAME = /summary|excerpt|description|subtitle|intro|teaser|lead/i

/** A starting template: the title, a summary-like field when there is one, then the link. */
export const defaultTemplate = (fields: readonly Field[]): string => {
    const strings = fields.filter(field => field.type === "string" || field.type === "formattedText")
    const title = strings.find(field => field.type === "string")
    const summary = strings.find(field => field !== title && SUMMARY_NAME.test(field.name))
    return [title ? `{${title.name}}` : "", summary ? `{${summary.name}}` : "", "{url}"].filter(Boolean).join("\n\n")
}

/** The first image field, the usual cover of a blog post. */
export const defaultMediaField = (fields: readonly Field[]): string =>
    fields.find(field => field.type === "image")?.id ?? ""
