import { framer, type Collection, type CollectionItem, type Field } from "@framer/plugin"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { AccountsState } from "../App"
import { loadItemMedia, projectId as loadProjectId, suggestUrlPattern } from "../framer-data"
import { describeError } from "../lib/errors"
import { defaultMediaField, defaultTemplate } from "../lib/fields"
import { isConnected } from "../lib/platforms"
import { clientFor, type GbpLocation, type PinterestBoard, type SocialAccount } from "../lib/postfast"
import type { AccountTarget } from "../lib/requests"
import { sendItems, type PostOutcome, type Progress, type SendItem, type Timing } from "../lib/send"
import {
    loadAccountSettings,
    loadCollectionSettings,
    loadSentLog,
    recordSent,
    saveAccountSettings,
    saveCollectionSettings,
    type AccountSettings,
    type CollectionSettings,
} from "../lib/storage"
import { renderItem, type RenderedItem } from "../lib/render"
import { AccountsStep } from "./AccountsStep"
import { ItemsStep } from "./ItemsStep"
import { PostStep } from "./PostStep"
import { Results } from "./Results"
import { SendStep, type SendForm } from "./SendStep"
import { plural } from "../lib/format"
import { Logo, Spinner } from "./ui"

type Step = "items" | "accounts" | "post" | "send" | "results"

const STEPS: { id: Exclude<Step, "results">; label: string }[] = [
    { id: "items", label: "Items" },
    { id: "accounts", label: "Accounts" },
    { id: "post", label: "Post" },
    { id: "send", label: "Send" },
]

export type Loadable<T> = { kind: "loading" } | { kind: "ready"; value: T } | { kind: "error"; message: string }

export type CollectionContent = { collection: Collection; fields: Field[]; items: CollectionItem[] }

export type RunState = {
    progress: Progress | null
    outcomes: PostOutcome[] | null
    form: SendForm
    targets: SocialAccount[]
    items: RenderedItem[]
}

const defaultAt = (): string => {
    const date = new Date(Date.now() + 60 * 60_000)
    date.setMinutes(0, 0, 0)
    const pad = (value: number) => String(value).padStart(2, "0")
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function Main({
    apiKey,
    accounts,
    onRefreshAccounts,
    onLogout,
}: {
    apiKey: string
    accounts: AccountsState
    onRefreshAccounts: () => void
    onLogout: () => void
}) {
    const client = useMemo(() => clientFor(apiKey), [apiKey])
    const [project, setProject] = useState<string | null>(null)
    const [collections, setCollections] = useState<Loadable<Collection[]>>({ kind: "loading" })
    const [collectionId, setCollectionId] = useState("")
    const [content, setContent] = useState<Loadable<CollectionContent> | null>(null)
    const [settings, setSettings] = useState<CollectionSettings | null>(null)
    const [suggestedUrl, setSuggestedUrl] = useState("")
    const [selectedItems, setSelectedItems] = useState<string[]>([])
    const [accountSettings, setAccountSettings] = useState<AccountSettings>({ selected: [], boards: {}, locations: {} })
    const [boards, setBoards] = useState<Record<string, Loadable<PinterestBoard[]>>>({})
    const [locations, setLocations] = useState<Record<string, Loadable<GbpLocation[]>>>({})
    const [sentLog, setSentLog] = useState<Record<string, string>>({})
    const [step, setStep] = useState<Step>("items")
    const [form, setForm] = useState<SendForm>({ timing: "now", at: defaultAt(), holdForApproval: false, intervalMinutes: 0 })
    const [run, setRun] = useState<RunState | null>(null)
    const abortRef = useRef<AbortController | null>(null)

    // The project, its collections and what this browser remembers for it.
    useEffect(() => {
        let cancelled = false
        const load = async () => {
            try {
                const [id, list, active] = await Promise.all([
                    loadProjectId(),
                    framer.getCollections(),
                    framer.mode === "collection" ? framer.getActiveCollection() : Promise.resolve(null),
                ])
                if (cancelled) return
                setProject(id)
                setAccountSettings(loadAccountSettings(id))
                setSentLog(loadSentLog(id))
                setCollections({ kind: "ready", value: list })
                const first = active ?? list[0]
                if (first) setCollectionId(first.id)
            } catch (error) {
                if (!cancelled) setCollections({ kind: "error", message: describeError(error) })
            }
        }
        void load()
        return () => {
            cancelled = true
        }
    }, [])

    // The fields and items of the chosen collection, and its saved settings.
    useEffect(() => {
        if (!collectionId || !project || collections.kind !== "ready") return
        const collection = collections.value.find(candidate => candidate.id === collectionId)
        if (!collection) return
        let cancelled = false
        setContent({ kind: "loading" })
        setSettings(null)
        setSelectedItems([])
        const load = async () => {
            try {
                const [fields, items, suggestion] = await Promise.all([
                    collection.getFields(),
                    collection.getItems(),
                    suggestUrlPattern(collection.id),
                ])
                if (cancelled) return
                const saved = loadCollectionSettings(project, collection.id)
                const mediaFieldId =
                    saved?.mediaFieldId !== undefined && (saved.mediaFieldId === "" || fields.some(f => f.id === saved.mediaFieldId))
                        ? saved.mediaFieldId
                        : defaultMediaField(fields)
                setSuggestedUrl(suggestion)
                setSettings({
                    template: typeof saved?.template === "string" ? saved.template : defaultTemplate(fields),
                    overrides: saved?.overrides && typeof saved.overrides === "object" ? saved.overrides : {},
                    urlPattern: typeof saved?.urlPattern === "string" && saved.urlPattern ? saved.urlPattern : suggestion,
                    mediaFieldId,
                })
                setContent({ kind: "ready", value: { collection, fields, items } })
            } catch (error) {
                if (!cancelled) setContent({ kind: "error", message: describeError(error) })
            }
        }
        void load()
        return () => {
            cancelled = true
        }
    }, [collectionId, project, collections])

    const updateSettings = useCallback(
        (next: CollectionSettings) => {
            setSettings(next)
            if (project && collectionId) saveCollectionSettings(project, collectionId, next)
        },
        [project, collectionId],
    )

    const updateAccountSettings = useCallback(
        (next: AccountSettings) => {
            setAccountSettings(next)
            if (project) saveAccountSettings(project, next)
        },
        [project],
    )

    const accountList = accounts.kind === "ready" ? accounts.accounts : []
    const selectedAccounts = accountList.filter(account => isConnected(account) && accountSettings.selected.includes(account.id))

    // Boards and locations of the picked Pinterest and Business Profile accounts, loaded once each.
    useEffect(() => {
        for (const account of selectedAccounts) {
            if (account.platform === "PINTEREST" && !boards[account.id]) {
                setBoards(previous => ({ ...previous, [account.id]: { kind: "loading" } }))
                client
                    .listPinterestBoards(account.id)
                    .then(value => setBoards(previous => ({ ...previous, [account.id]: { kind: "ready", value } })))
                    .catch((error: unknown) =>
                        setBoards(previous => ({ ...previous, [account.id]: { kind: "error", message: describeError(error) } })),
                    )
            }
            if (account.platform === "GOOGLE_BUSINESS_PROFILE" && !locations[account.id]) {
                setLocations(previous => ({ ...previous, [account.id]: { kind: "loading" } }))
                client
                    .listGbpLocations(account.id)
                    .then(value => setLocations(previous => ({ ...previous, [account.id]: { kind: "ready", value } })))
                    .catch((error: unknown) =>
                        setLocations(previous => ({
                            ...previous,
                            [account.id]: { kind: "error", message: describeError(error) },
                        })),
                    )
            }
        }
    }, [selectedAccounts, boards, locations, client])

    // A remembered board or location that is gone, or the only one there is, is set here.
    const targets: AccountTarget[] = selectedAccounts.map(account => {
        if (account.platform === "PINTEREST") {
            const list = boards[account.id]
            const options = list?.kind === "ready" ? list.value : []
            const saved = accountSettings.boards[account.id]
            const boardId = options.find(board => board.boardId === saved)?.boardId ?? (options.length === 1 ? options[0]?.boardId : undefined)
            return { id: account.id, platform: account.platform, pinterestBoardId: boardId }
        }
        if (account.platform === "GOOGLE_BUSINESS_PROFILE") {
            const list = locations[account.id]
            const options = list?.kind === "ready" ? list.value : []
            const saved = accountSettings.locations[account.id]
            const locationId =
                options.find(location => location.locationId === saved)?.locationId ??
                (options.length === 1 ? options[0]?.locationId : undefined)
            return { id: account.id, platform: account.platform, gbpLocationId: locationId }
        }
        return { id: account.id, platform: account.platform }
    })

    const missingChoice = targets.find(
        target =>
            (target.platform === "PINTEREST" && !target.pinterestBoardId) ||
            (target.platform === "GOOGLE_BUSINESS_PROFILE" && !target.gbpLocationId),
    )

    const contentValue = content?.kind === "ready" ? content.value : null
    const chosenItems = useMemo(
        () => (contentValue ? contentValue.items.filter(item => selectedItems.includes(item.id)) : []),
        [contentValue, selectedItems],
    )
    const renderedItems = useMemo(
        () => (contentValue && settings ? chosenItems.map(item => renderItem(item, contentValue.fields, settings)) : []),
        [chosenItems, contentValue, settings],
    )
    const mediaField = contentValue?.fields.find(field => field.id === settings?.mediaFieldId)

    const send = async () => {
        if (!contentValue || !project || run?.outcomes === null) return
        const timing: Timing =
            form.timing === "draft" ? { kind: "draft" } : form.timing === "at" ? { kind: "at", at: new Date(form.at) } : { kind: "now" }
        const items: SendItem[] = renderedItems.map(rendered => ({
            id: rendered.item.id,
            title: rendered.title,
            url: rendered.url,
            textFor: rendered.textFor,
            loadMedia: () => loadItemMedia(rendered.item, mediaField),
        }))
        const controller = new AbortController()
        abortRef.current = controller
        const runTargets = selectedAccounts
        setRun({ progress: null, outcomes: null, form, targets: runTargets, items: renderedItems })
        setStep("results")
        const outcomes = await sendItems(
            client,
            items,
            targets,
            { timing, holdForApproval: form.holdForApproval, intervalMinutes: form.intervalMinutes },
            { signal: controller.signal, onProgress: progress => setRun(previous => previous && { ...previous, progress }) },
        )
        abortRef.current = null
        const sentIds = [...new Set(outcomes.filter(outcome => outcome.postId).map(outcome => outcome.itemId))]
        if (sentIds.length) setSentLog(recordSent(project, sentIds, new Date()))
        setRun(previous => previous && { ...previous, outcomes, progress: null })
        const created = outcomes.filter(outcome => outcome.postId).length
        framer.notify(
            created === outcomes.length
                ? `PostFast: ${plural(created, "post")} created`
                : `PostFast: ${created} of ${outcomes.length} posts created`,
            { variant: created === outcomes.length ? "success" : created ? "warning" : "error" },
        )
    }

    const startOver = () => {
        setRun(null)
        setSelectedItems([])
        setStep("items")
    }

    const stepIndex = STEPS.findIndex(candidate => candidate.id === step)
    const canContinue =
        step === "items"
            ? selectedItems.length > 0
            : step === "accounts"
              ? selectedAccounts.length > 0 && !missingChoice
              : step === "post"
                ? renderedItems.length > 0
                : false

    return (
        <div className="app">
            <header className="topbar">
                <Logo />
                <div className="topbar-status">
                    <strong>PostFast</strong>
                    <span className="muted">
                        {accounts.kind === "loading"
                            ? "Connecting…"
                            : accounts.kind === "error"
                              ? "Not connected"
                              : `Connected, ${plural(accountList.length, "account")}`}
                    </span>
                </div>
                <button type="button" className="link-button" onClick={onLogout}>
                    Log out
                </button>
            </header>

            {step !== "results" && (
                <nav className="steps" aria-label="Steps">
                    {STEPS.map((candidate, index) => (
                        <button
                            type="button"
                            key={candidate.id}
                            className={`step ${index === stepIndex ? "step-current" : ""} ${index < stepIndex ? "step-done" : ""}`}
                            disabled={index > stepIndex}
                            onClick={() => setStep(candidate.id)}
                        >
                            <span className="step-number">{index + 1}</span>
                            {candidate.label}
                        </button>
                    ))}
                </nav>
            )}

            <main className="content">
                {step === "items" && (
                    <ItemsStep
                        collections={collections}
                        collectionId={collectionId}
                        onCollectionChange={setCollectionId}
                        content={content}
                        mediaField={mediaField}
                        selected={selectedItems}
                        onSelectedChange={setSelectedItems}
                        sentLog={sentLog}
                    />
                )}
                {step === "accounts" && (
                    <AccountsStep
                        accounts={accounts}
                        onRefresh={onRefreshAccounts}
                        settings={accountSettings}
                        onSettingsChange={updateAccountSettings}
                        targets={targets}
                        boards={boards}
                        locations={locations}
                    />
                )}
                {step === "post" && contentValue && settings && (
                    <PostStep
                        fields={contentValue.fields}
                        settings={settings}
                        onSettingsChange={updateSettings}
                        suggestedUrl={suggestedUrl}
                        items={renderedItems}
                        platforms={[...new Set(selectedAccounts.map(account => account.platform))]}
                        mediaField={mediaField}
                    />
                )}
                {step === "send" && (
                    <SendStep
                        form={form}
                        onFormChange={setForm}
                        itemCount={renderedItems.length}
                        accountCount={selectedAccounts.length}
                    />
                )}
                {step === "results" && run && <Results run={run} />}
            </main>

            <footer className="footer">
                {step === "results" ? (
                    run?.outcomes ? (
                        <button type="button" className="framer-button-primary" onClick={startOver}>
                            Send more
                        </button>
                    ) : (
                        <button type="button" onClick={() => abortRef.current?.abort()}>
                            Stop sending
                        </button>
                    )
                ) : (
                    <>
                        {stepIndex > 0 && (
                            <button type="button" onClick={() => setStep(STEPS[stepIndex - 1]?.id ?? "items")}>
                                Back
                            </button>
                        )}
                        {step === "send" ? (
                            <SendButton form={form} disabled={!renderedItems.length || !targets.length} onSend={send} />
                        ) : (
                            <button
                                type="button"
                                className="framer-button-primary"
                                disabled={!canContinue}
                                onClick={() => setStep(STEPS[stepIndex + 1]?.id ?? "send")}
                            >
                                {step === "items" && selectedItems.length
                                    ? `Next: ${plural(selectedItems.length, "item")}`
                                    : step === "accounts" && selectedAccounts.length
                                      ? `Next: ${plural(selectedAccounts.length, "account")}`
                                      : "Next"}
                            </button>
                        )}
                    </>
                )}
            </footer>
        </div>
    )
}

function SendButton({ form, disabled, onSend }: { form: SendForm; disabled: boolean; onSend: () => void }) {
    const [busy, setBusy] = useState(false)
    const label =
        form.timing === "draft"
            ? "Save as drafts"
            : form.holdForApproval
              ? "Send for approval"
              : form.timing === "at"
                ? "Schedule"
                : "Post now"
    const atInPast = form.timing === "at" && !(new Date(form.at).getTime() > Date.now() + 60_000)
    return (
        <button
            type="button"
            className="framer-button-primary"
            disabled={disabled || busy || atInPast}
            onClick={() => {
                setBusy(true)
                onSend()
            }}
        >
            {busy ? <Spinner /> : label}
        </button>
    )
}
