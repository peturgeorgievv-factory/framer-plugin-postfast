/**
 * What the plugin remembers, in this browser only (localStorage of the plugin's own origin).
 * Framer: plugin data is shared with everyone in the project, so it must never hold a key;
 * authentication tokens belong in localStorage.
 */

const API_KEY = "postfast:api-key"
const PREFIX = "postfast:"

const read = (key: string): string | null => {
    try {
        return localStorage.getItem(key)
    } catch {
        // Storage can be off (private mode, a policy): the plugin then forgets between sessions.
        return null
    }
}

const write = (key: string, value: string | null): void => {
    try {
        if (value === null) localStorage.removeItem(key)
        else localStorage.setItem(key, value)
    } catch {
        // A full or disabled storage only costs the remembered settings.
    }
}

const readJson = <T>(key: string): Partial<T> | null => {
    const text = read(key)
    if (!text) return null
    try {
        const value: unknown = JSON.parse(text)
        return value && typeof value === "object" ? (value as Partial<T>) : null
    } catch {
        return null
    }
}

export const loadApiKey = (): string | null => read(API_KEY)
export const saveApiKey = (apiKey: string): void => write(API_KEY, apiKey)

/** Logging out forgets the key and the accounts picked with it; the post templates stay. */
export const forgetConnection = (): void => {
    write(API_KEY, null)
    try {
        for (const key of Object.keys(localStorage)) {
            if (key.startsWith(`${PREFIX}accounts:`)) localStorage.removeItem(key)
        }
    } catch {
        // Nothing more to forget when storage is off.
    }
}

/** How a collection's items become posts, per Framer project. */
export type CollectionSettings = {
    template: string
    /** A network's own text, by platform (X, INSTAGRAM, ...). */
    overrides: Record<string, string>
    urlPattern: string
    /** The image or file field whose media goes with each post; '' for none. */
    mediaFieldId: string
}

const collectionKey = (projectId: string, collectionId: string) => `${PREFIX}collection:${projectId}:${collectionId}`

export const loadCollectionSettings = (projectId: string, collectionId: string): Partial<CollectionSettings> | null =>
    readJson<CollectionSettings>(collectionKey(projectId, collectionId))

export const saveCollectionSettings = (projectId: string, collectionId: string, settings: CollectionSettings): void =>
    write(collectionKey(projectId, collectionId), JSON.stringify(settings))

/** The accounts picked for a Framer project, with their Pinterest boards and Business Profile locations. */
export type AccountSettings = {
    selected: string[]
    boards: Record<string, string>
    locations: Record<string, string>
}

const accountsKey = (projectId: string) => `${PREFIX}accounts:${projectId}`

export const loadAccountSettings = (projectId: string): AccountSettings => {
    const stored = readJson<AccountSettings>(accountsKey(projectId))
    return {
        selected: Array.isArray(stored?.selected) ? stored.selected.filter(id => typeof id === "string") : [],
        boards: stored?.boards && typeof stored.boards === "object" ? stored.boards : {},
        locations: stored?.locations && typeof stored.locations === "object" ? stored.locations : {},
    }
}

export const saveAccountSettings = (projectId: string, settings: AccountSettings): void =>
    write(accountsKey(projectId), JSON.stringify(settings))

/** When each item was last sent, so a second send of the same item is a choice, not an accident. */
const sentKey = (projectId: string) => `${PREFIX}sent:${projectId}`
const MAX_SENT_ENTRIES = 500

export const loadSentLog = (projectId: string): Record<string, string> => {
    const stored = readJson<Record<string, string>>(sentKey(projectId)) ?? {}
    return Object.fromEntries(Object.entries(stored).filter(([, value]) => typeof value === "string")) as Record<
        string,
        string
    >
}

export const recordSent = (projectId: string, itemIds: string[], at: Date): Record<string, string> => {
    const log = { ...loadSentLog(projectId) }
    for (const id of itemIds) {
        delete log[id]
        log[id] = at.toISOString()
    }
    const entries = Object.entries(log).slice(-MAX_SENT_ENTRIES)
    const trimmed = Object.fromEntries(entries)
    write(sentKey(projectId), JSON.stringify(trimmed))
    return trimmed
}
