import type { Collection, Field } from "@framer/plugin"
import { useMemo, useState } from "react"
import { thumbnailOf } from "../framer-data"
import { itemTitle } from "../lib/fields"
import type { CollectionContent, Loadable } from "./Main"
import { relativeDay } from "../lib/format"
import { Notice, Spinner } from "./ui"

export function ItemsStep({
    collections,
    collectionId,
    onCollectionChange,
    content,
    mediaField,
    selected,
    onSelectedChange,
    sentLog,
}: {
    collections: Loadable<Collection[]>
    collectionId: string
    onCollectionChange: (id: string) => void
    content: Loadable<CollectionContent> | null
    mediaField: Field | undefined
    selected: string[]
    onSelectedChange: (ids: string[]) => void
    sentLog: Record<string, string>
}) {
    const [query, setQuery] = useState("")
    const value = content?.kind === "ready" ? content.value : null

    const rows = useMemo(() => {
        if (!value) return []
        const words = query.trim().toLowerCase()
        return value.items
            .map(item => ({ item, title: itemTitle(item, value.fields) }))
            .filter(({ item, title }) => !words || title.toLowerCase().includes(words) || item.slug.toLowerCase().includes(words))
    }, [value, query])

    if (collections.kind === "loading") return <Loading text="Reading your CMS…" />
    if (collections.kind === "error") return <Notice tone="error">{collections.message}</Notice>
    if (!collections.value.length) {
        return (
            <div className="empty">
                <h2>No CMS collections yet</h2>
                <p>Add a collection in the CMS, then open PostFast again to share its items.</p>
            </div>
        )
    }

    const visibleIds = rows.map(({ item }) => item.id)
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selected.includes(id))
    const toggle = (id: string) =>
        onSelectedChange(selected.includes(id) ? selected.filter(other => other !== id) : [...selected, id])

    return (
        <>
            <label className="field">
                <span className="field-label">Collection</span>
                <select value={collectionId} onChange={event => onCollectionChange(event.target.value)}>
                    {collections.value.map(collection => (
                        <option key={collection.id} value={collection.id}>
                            {collection.name}
                        </option>
                    ))}
                </select>
            </label>

            {content?.kind === "loading" && <Loading text="Loading items…" />}
            {content?.kind === "error" && <Notice tone="error">{content.message}</Notice>}
            {value && !value.items.length && <p className="muted">This collection has no items yet.</p>}

            {value && value.items.length > 0 && (
                <div className="field">
                    <div className="row between">
                        <span className="field-label">Items to share</span>
                        <span className="muted">{selected.length ? `${selected.length} selected` : ""}</span>
                    </div>
                    {value.items.length > 8 && (
                        <input
                            type="search"
                            placeholder="Search items"
                            value={query}
                            onChange={event => setQuery(event.target.value)}
                        />
                    )}
                    <label className="list-row list-row-all">
                        <input
                            type="checkbox"
                            checked={allVisibleSelected}
                            onChange={() =>
                                onSelectedChange(
                                    allVisibleSelected
                                        ? selected.filter(id => !visibleIds.includes(id))
                                        : [...new Set([...selected, ...visibleIds])],
                                )
                            }
                        />
                        <span className="muted">{allVisibleSelected ? "Clear all" : `Select all (${visibleIds.length})`}</span>
                    </label>
                    <div className="list">
                        {rows.map(({ item, title }) => {
                            const thumbnail = thumbnailOf(item, mediaField)
                            const sentAt = sentLog[item.id]
                            return (
                                <label key={item.id} className="list-row">
                                    <input type="checkbox" checked={selected.includes(item.id)} onChange={() => toggle(item.id)} />
                                    {thumbnail ? (
                                        <img className="thumb" src={thumbnail} alt="" loading="lazy" />
                                    ) : (
                                        <span className="thumb thumb-empty" aria-hidden="true" />
                                    )}
                                    <span className="list-text">
                                        <span className="ellipsis">{title}</span>
                                        <span className="tertiary ellipsis">
                                            {item.draft ? "Draft, not on your live site" : `/${item.slug}`}
                                            {sentAt ? ` · Sent ${relativeDay(sentAt)}` : ""}
                                        </span>
                                    </span>
                                </label>
                            )
                        })}
                        {!rows.length && <p className="muted">No items match “{query}”.</p>}
                    </div>
                </div>
            )}
        </>
    )
}

export function Loading({ text }: { text: string }) {
    return (
        <div className="loading">
            <Spinner />
            <span className="muted">{text}</span>
        </div>
    )
}
