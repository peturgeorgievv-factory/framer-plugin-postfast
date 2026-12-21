import { useEffect, useState } from "react"
import { accountName, sortAccounts } from "../lib/platforms"
import type { RunState } from "./Main"
import { formatWhen, plural } from "../lib/format"
import { ExternalLink, Notice, PlatformBadge, POSTFAST_APP_URL, Spinner } from "./ui"

function Countdown({ until }: { until: number }) {
    const [now, setNow] = useState(Date.now())
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 500)
        return () => clearInterval(timer)
    }, [])
    return <>{Math.max(0, Math.ceil((until - now) / 1000))} s</>
}

export function Results({ run }: { run: RunState }) {
    const { outcomes, progress, form, targets, items } = run

    if (!outcomes) {
        return (
            <div className="sending">
                <Spinner large />
                {progress?.kind === "waiting" ? (
                    <p>
                        {progress.message} Continuing in <Countdown until={progress.until} />.
                    </p>
                ) : (
                    <p>{progress?.message ?? "Starting…"}</p>
                )}
                {progress && (
                    <p className="muted">
                        {progress.done} of {plural(progress.total, "post")} done
                    </p>
                )}
                <p className="hint">Keep this window open until sending ends.</p>
            </div>
        )
    }

    const created = outcomes.filter(outcome => outcome.postId).length
    const success = (scheduledAt: string | undefined): string => {
        if (form.timing === "draft") return "Draft saved"
        const when = scheduledAt ? formatWhen(scheduledAt) : ""
        if (form.holdForApproval) return when ? `Waiting for approval, set for ${when}` : "Waiting for approval"
        if (form.timing === "now") return when ? `Goes out at ${when}` : "Goes out in a few minutes"
        return when ? `Scheduled for ${when}` : "Scheduled"
    }

    return (
        <>
            <Notice tone={created === outcomes.length ? "success" : created ? "warning" : "error"}>
                {created === outcomes.length
                    ? `${plural(created, "post")} created in PostFast.`
                    : `${created} of ${plural(outcomes.length, "post")} created in PostFast.`}{" "}
                <ExternalLink href={POSTFAST_APP_URL}>Open PostFast</ExternalLink>
            </Notice>

            {items.map(rendered => (
                <div key={rendered.item.id} className="result-item">
                    <p className="field-label ellipsis">{rendered.title}</p>
                    {sortAccounts(targets).map(account => {
                        const outcome = outcomes.find(
                            candidate => candidate.itemId === rendered.item.id && candidate.accountId === account.id,
                        )
                        if (!outcome) return null
                        return (
                            <div key={account.id} className="result-row">
                                <PlatformBadge platform={account.platform} />
                                <span className="list-text">
                                    <span className="ellipsis">{accountName(account)}</span>
                                    {outcome.postId ? (
                                        <span className="success-text">{success(outcome.scheduledAt)}</span>
                                    ) : (
                                        <span className="error-text">{outcome.error}</span>
                                    )}
                                </span>
                            </div>
                        )
                    })}
                </div>
            ))}
        </>
    )
}
