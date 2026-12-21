import type { Field } from "@framer/plugin"
import { useMemo, useRef, useState } from "react"
import { thumbnailOf } from "../framer-data"
import { mediaFieldsOf, textFieldsOf } from "../lib/fields"
import { checkLength, X_LONG_POST_LIMIT } from "../lib/limits"
import { platformName, platformRank } from "../lib/platforms"
import type { CollectionSettings } from "../lib/storage"
import { BUILT_IN_PLACEHOLDERS, normalizeName, placeholdersOf } from "../lib/template"
import type { RenderedItem } from "../lib/render"
import { Notice, PlatformBadge } from "./ui"

export function PostStep({
    fields,
    settings,
    onSettingsChange,
    suggestedUrl,
    items,
    platforms,
    mediaField,
}: {
    fields: Field[]
    settings: CollectionSettings
    onSettingsChange: (settings: CollectionSettings) => void
    suggestedUrl: string
    items: RenderedItem[]
    platforms: string[]
    mediaField: Field | undefined
}) {
    const sortedPlatforms = useMemo(() => [...platforms].sort((a, b) => platformRank(a) - platformRank(b)), [platforms])
    const [editing, setEditing] = useState<string>("")
    const [previewIndex, setPreviewIndex] = useState(0)
    const textareaRef = useRef<HTMLTextAreaElement>(null)

    const editingOwn = editing !== "" && settings.overrides[editing] !== undefined
    const currentText = editingOwn ? (settings.overrides[editing] ?? "") : settings.template
    const setCurrentText = (text: string) =>
        onSettingsChange(
            editingOwn
                ? { ...settings, overrides: { ...settings.overrides, [editing]: text } }
                : { ...settings, template: text },
        )

    const insert = (name: string) => {
        const placeholder = `{${name}}`
        const element = textareaRef.current
        const start = element?.selectionStart ?? currentText.length
        const end = element?.selectionEnd ?? currentText.length
        setCurrentText(currentText.slice(0, start) + placeholder + currentText.slice(end))
        requestAnimationFrame(() => {
            element?.focus()
            element?.setSelectionRange(start + placeholder.length, start + placeholder.length)
        })
    }

    const textFields = textFieldsOf(fields)
    const mediaFields = mediaFieldsOf(fields)
    const knownNames = new Set([...textFields.map(field => normalizeName(field.name)), ...BUILT_IN_PLACEHOLDERS])
    const unknown = placeholdersOf(currentText).filter(name => !knownNames.has(normalizeName(name)))

    const preview = items[Math.min(previewIndex, items.length - 1)]
    const hasVideo = mediaField?.type === "file"
    const missingUrl = /\{url\}/i.test([settings.template, ...Object.values(settings.overrides)].join("\n")) && items.some(item => !item.url)
    const drafts = items.filter(item => item.item.draft)

    const overLimit = sortedPlatforms.flatMap(platform =>
        items.flatMap(item => {
            const check = checkLength(platform, item.textFor(platform), hasVideo)
            return check?.over ? [{ platform, item, check }] : []
        }),
    )

    return (
        <>
            <label className="field">
                <span className="field-label">Image or video</span>
                <select
                    value={settings.mediaFieldId}
                    onChange={event => onSettingsChange({ ...settings, mediaFieldId: event.target.value })}
                >
                    <option value="">None, text only</option>
                    {mediaFields.map(field => (
                        <option key={field.id} value={field.id}>
                            {field.name} ({field.type === "image" ? "image" : "file"})
                        </option>
                    ))}
                </select>
                <span className="hint">Sent with every post. A file field works for videos.</span>
            </label>

            <label className="field">
                <span className="field-label">Item link</span>
                <input
                    type="url"
                    value={settings.urlPattern}
                    placeholder="https://example.com/blog/{slug}"
                    onChange={event => onSettingsChange({ ...settings, urlPattern: event.target.value })}
                    spellCheck={false}
                />
                <span className="hint">
                    {suggestedUrl && settings.urlPattern === suggestedUrl
                        ? "Found from your published site. {slug} is each item's slug."
                        : "The address of an item on your live site. {slug} is each item's slug; other fields work too."}
                    {suggestedUrl && settings.urlPattern !== suggestedUrl && (
                        <>
                            {" "}
                            <button
                                type="button"
                                className="link-button"
                                onClick={() => onSettingsChange({ ...settings, urlPattern: suggestedUrl })}
                            >
                                Use {suggestedUrl}
                            </button>
                        </>
                    )}
                </span>
            </label>

            <div className="field">
                <span className="field-label">Text</span>
                {sortedPlatforms.length > 0 && (
                    <div className="tabs" role="tablist">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={editing === ""}
                            className={`tab ${editing === "" ? "tab-current" : ""}`}
                            onClick={() => setEditing("")}
                        >
                            All networks
                        </button>
                        {sortedPlatforms.map(platform => (
                            <button
                                type="button"
                                role="tab"
                                key={platform}
                                aria-selected={editing === platform}
                                className={`tab ${editing === platform ? "tab-current" : ""}`}
                                onClick={() => setEditing(platform)}
                                title={platformName(platform)}
                            >
                                <PlatformBadge platform={platform} />
                                {settings.overrides[platform] !== undefined && <span className="dot" aria-label="Own text" />}
                            </button>
                        ))}
                    </div>
                )}

                {editing !== "" && !editingOwn ? (
                    <div className="own-text">
                        <p className="muted">{platformName(editing)} uses the text for all networks.</p>
                        <button
                            type="button"
                            onClick={() =>
                                onSettingsChange({ ...settings, overrides: { ...settings.overrides, [editing]: settings.template } })
                            }
                        >
                            Write a {platformName(editing)} text
                        </button>
                    </div>
                ) : (
                    <>
                        <textarea
                            ref={textareaRef}
                            value={currentText}
                            onChange={event => setCurrentText(event.target.value)}
                            rows={6}
                            placeholder="{Title}&#10;&#10;{url}"
                        />
                        <div className="chips">
                            {[...textFields.map(field => field.name), "url", "slug"].map(name => (
                                <button type="button" key={name} className="chip" onClick={() => insert(name)}>
                                    {`{${name}}`}
                                </button>
                            ))}
                        </div>
                        {editingOwn && (
                            <button
                                type="button"
                                className="link-button"
                                onClick={() => {
                                    const overrides = { ...settings.overrides }
                                    delete overrides[editing]
                                    onSettingsChange({ ...settings, overrides })
                                }}
                            >
                                Use the text for all networks on {platformName(editing)}
                            </button>
                        )}
                    </>
                )}
                {unknown.length > 0 && (
                    <Notice tone="warning">
                        {unknown.map(name => `{${name}}`).join(", ")} {unknown.length === 1 ? "matches" : "match"} no field of
                        this collection and will show as written.
                    </Notice>
                )}
            </div>

            {missingUrl && (
                <Notice tone="warning">
                    {"{url}"} is empty for some items: set the item link above.
                </Notice>
            )}
            {drafts.length > 0 && (
                <Notice tone="warning">
                    {drafts.length === 1 ? "One item is a draft" : `${drafts.length} items are drafts`} in Framer, so their links
                    won't work until you publish them.
                </Notice>
            )}
            {overLimit.length > 0 && (
                <Notice tone="warning">
                    {overLimit.slice(0, 4).map(({ platform, item, check }) => (
                        <span key={`${platform}:${item.item.id}`} className="block">
                            {platformName(platform)}: “{item.title}” is {check.length} characters, over {check.limit}.
                            {platform === "X" && check.length <= X_LONG_POST_LIMIT
                                ? " Only X accounts with a paid X plan can post it."
                                : ""}
                        </span>
                    ))}
                    {overLimit.length > 4 && <span className="block">And {overLimit.length - 4} more.</span>}
                    <span className="block">PostFast will refuse posts that are too long; the others still go out.</span>
                </Notice>
            )}

            {preview && (
                <div className="field">
                    <div className="row between">
                        <span className="field-label">Preview</span>
                        {items.length > 1 && (
                            <span className="row">
                                <button
                                    type="button"
                                    className="link-button"
                                    disabled={previewIndex === 0}
                                    onClick={() => setPreviewIndex(index => Math.max(0, index - 1))}
                                >
                                    Previous
                                </button>
                                <span className="muted">
                                    {Math.min(previewIndex, items.length - 1) + 1} of {items.length}
                                </span>
                                <button
                                    type="button"
                                    className="link-button"
                                    disabled={previewIndex >= items.length - 1}
                                    onClick={() => setPreviewIndex(index => Math.min(items.length - 1, index + 1))}
                                >
                                    Next
                                </button>
                            </span>
                        )}
                    </div>
                    <div className="preview">
                        {thumbnailOf(preview.item, mediaField) && (
                            <img className="preview-image" src={thumbnailOf(preview.item, mediaField)} alt="" />
                        )}
                        {/* The text being edited: a network's own, or the one for all networks. */}
                        <p className="preview-text">{preview.textFor(editing) || "No text"}</p>
                        <p className="tertiary ellipsis">{preview.url || "No link"}</p>
                        {sortedPlatforms.length > 0 && (
                            <div className="counts">
                                {sortedPlatforms.map(platform => {
                                    const check = checkLength(platform, preview.textFor(platform), hasVideo)
                                    return (
                                        <span key={platform} className={`count ${check?.over ? "count-over" : ""}`}>
                                            <PlatformBadge platform={platform} />
                                            {check ? `${check.length}/${check.limit}` : preview.textFor(platform).length}
                                        </span>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </>
    )
}
