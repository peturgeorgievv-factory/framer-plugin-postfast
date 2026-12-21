import type { CollectionItem, Field } from "@framer/plugin"
import { itemTitle, itemValues } from "./fields"
import type { CollectionSettings } from "./storage"
import { isHttpUrl, normalizeName, renderTemplate, renderUrl, tidyText } from "./template"

export type RenderedItem = { item: CollectionItem; title: string; url: string; textFor: (platform: string) => string }

/** Renders one item's texts and address with a collection's settings. */
export const renderItem = (item: CollectionItem, fields: Field[], settings: CollectionSettings): RenderedItem => {
    const values = itemValues(item, fields, normalizeName)
    const fieldOrSlug = (name: string) => (name === "slug" ? item.slug : values.get(name))
    const patternUrl = renderUrl(settings.urlPattern, fieldOrSlug)
    // Without a pattern, a field called "url" or "link" that holds an address.
    const ownUrl = [values.get("url"), values.get("link")].find(value => value !== undefined && isHttpUrl(value.trim()))
    const url = patternUrl || ownUrl?.trim() || ""
    const valueOf = (name: string) => (name === "url" ? url : fieldOrSlug(name))
    return {
        item,
        title: itemTitle(item, fields),
        url,
        textFor: platform => tidyText(renderTemplate(settings.overrides[platform] ?? settings.template, valueOf)),
    }
}
