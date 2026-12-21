import { useMemo, useState } from "react"
import type { AccountsState } from "../App"
import { accountHandle, accountName, disabledReasonText, isConnected, platformName, sortAccounts } from "../lib/platforms"
import type { GbpLocation, PinterestBoard, SocialAccount } from "../lib/postfast"
import type { AccountTarget } from "../lib/requests"
import type { AccountSettings } from "../lib/storage"
import { Loading } from "./ItemsStep"
import type { Loadable } from "./Main"
import { ExternalLink, Notice, PlatformBadge, POSTFAST_APP_URL } from "./ui"

export function AccountsStep({
    accounts,
    onRefresh,
    settings,
    onSettingsChange,
    targets,
    boards,
    locations,
}: {
    accounts: AccountsState
    onRefresh: () => void
    settings: AccountSettings
    onSettingsChange: (settings: AccountSettings) => void
    targets: AccountTarget[]
    boards: Record<string, Loadable<PinterestBoard[]>>
    locations: Record<string, Loadable<GbpLocation[]>>
}) {
    const [query, setQuery] = useState("")
    const list = useMemo(() => (accounts.kind === "ready" ? sortAccounts(accounts.accounts) : []), [accounts])
    const rows = useMemo(() => {
        const words = query.trim().toLowerCase()
        if (!words) return list
        return list.filter(account =>
            [accountName(account), account.platformUsername ?? "", platformName(account.platform)].some(text =>
                text.toLowerCase().includes(words),
            ),
        )
    }, [list, query])

    if (accounts.kind === "loading") return <Loading text="Loading your PostFast accounts…" />
    if (accounts.kind === "error") {
        return (
            <>
                <Notice tone="error">{accounts.message}</Notice>
                <button type="button" onClick={onRefresh}>
                    Try again
                </button>
            </>
        )
    }
    if (!list.length) {
        return (
            <div className="empty">
                <h2>No social accounts yet</h2>
                <p>
                    Connect your accounts in PostFast, then refresh this list.{" "}
                    <ExternalLink href={POSTFAST_APP_URL}>Open PostFast</ExternalLink>
                </p>
                <button type="button" onClick={onRefresh}>
                    Refresh
                </button>
            </div>
        )
    }

    const toggle = (account: SocialAccount) => {
        const selected = settings.selected.includes(account.id)
            ? settings.selected.filter(id => id !== account.id)
            : [...settings.selected, account.id]
        onSettingsChange({ ...settings, selected })
    }

    const missing = targets
        .filter(
            target =>
                (target.platform === "PINTEREST" && !target.pinterestBoardId) ||
                (target.platform === "GOOGLE_BUSINESS_PROFILE" && !target.gbpLocationId),
        )
        .map(target => {
            const account = list.find(candidate => candidate.id === target.id)
            const name = account ? accountName(account) : platformName(target.platform)
            return `${target.platform === "PINTEREST" ? "a board" : "a location"} for ${name}`
        })

    return (
        <div className="field">
            {missing.length > 0 && <Notice tone="warning">To continue, choose {missing.join(" and ")}.</Notice>}
            <div className="row between">
                <span className="field-label">Post to</span>
                <button type="button" className="link-button" onClick={onRefresh}>
                    Refresh
                </button>
            </div>
            {list.length > 8 && (
                <input type="search" placeholder="Search accounts" value={query} onChange={event => setQuery(event.target.value)} />
            )}
            <div className="list">
                {rows.map(account => {
                    const connected = isConnected(account)
                    const checked = connected && settings.selected.includes(account.id)
                    const target = targets.find(candidate => candidate.id === account.id)
                    const handle = accountHandle(account)
                    return (
                        <div key={account.id} className={`account ${connected ? "" : "account-disabled"}`}>
                            <label className="list-row">
                                <input type="checkbox" checked={checked} disabled={!connected} onChange={() => toggle(account)} />
                                <PlatformBadge platform={account.platform} />
                                <span className="list-text">
                                    <span className="ellipsis">{accountName(account)}</span>
                                    <span className={connected ? "tertiary ellipsis" : "tertiary"}>
                                        {connected
                                            ? [platformName(account.platform), handle].filter(Boolean).join(" · ")
                                            : `${disabledReasonText(account)}. Reconnect it in PostFast to post here.`}
                                    </span>
                                </span>
                            </label>
                            {checked && account.platform === "PINTEREST" && (
                                <ChoicePicker
                                    label="Board"
                                    state={boards[account.id]}
                                    options={list =>
                                        list.map(board => ({ value: board.boardId, label: board.name }))
                                    }
                                    value={target?.pinterestBoardId ?? ""}
                                    empty="No boards found. Open this account in PostFast to load its boards."
                                    onChange={value =>
                                        onSettingsChange({ ...settings, boards: { ...settings.boards, [account.id]: value } })
                                    }
                                />
                            )}
                            {checked && account.platform === "GOOGLE_BUSINESS_PROFILE" && (
                                <ChoicePicker
                                    label="Location"
                                    state={locations[account.id]}
                                    options={list =>
                                        list.map(location => ({
                                            value: location.locationId,
                                            label: location.address ? `${location.title}, ${location.address}` : location.title,
                                        }))
                                    }
                                    value={target?.gbpLocationId ?? ""}
                                    empty="No locations found. Open this account in PostFast to load its locations."
                                    onChange={value =>
                                        onSettingsChange({ ...settings, locations: { ...settings.locations, [account.id]: value } })
                                    }
                                />
                            )}
                        </div>
                    )
                })}
                {!rows.length && <p className="muted">No accounts match “{query}”.</p>}
            </div>
        </div>
    )
}

function ChoicePicker<T>({
    label,
    state,
    options,
    value,
    empty,
    onChange,
}: {
    label: string
    state: Loadable<T[]> | undefined
    options: (list: T[]) => { value: string; label: string }[]
    value: string
    empty: string
    onChange: (value: string) => void
}) {
    if (!state || state.kind === "loading") return <p className="sub-row muted">Loading {label.toLowerCase()}s…</p>
    if (state.kind === "error") return <p className="sub-row error-text">{state.message}</p>
    const choices = options(state.value)
    if (!choices.length) return <p className="sub-row error-text">{empty}</p>
    return (
        <label className="sub-row row">
            <span className="muted">{label}</span>
            <select value={value} onChange={event => onChange(event.target.value)}>
                {!value && <option value="">Choose a {label.toLowerCase()}</option>}
                {choices.map(choice => (
                    <option key={choice.value} value={choice.value}>
                        {choice.label}
                    </option>
                ))}
            </select>
        </label>
    )
}
