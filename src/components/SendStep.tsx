import { NOW_DELAY_MINUTES } from "../lib/send"
import { plural } from "../lib/format"
import { Notice } from "./ui"

export type SendForm = {
    timing: "now" | "at" | "draft"
    /** A `datetime-local` value, in the user's time zone. */
    at: string
    holdForApproval: boolean
    intervalMinutes: number
}

const INTERVALS = [
    { minutes: 0, label: "All at the same time" },
    { minutes: 15, label: "15 minutes apart" },
    { minutes: 60, label: "1 hour apart" },
    { minutes: 180, label: "3 hours apart" },
    { minutes: 1440, label: "1 day apart" },
]

export function SendStep({
    form,
    onFormChange,
    itemCount,
    accountCount,
}: {
    form: SendForm
    onFormChange: (form: SendForm) => void
    itemCount: number
    accountCount: number
}) {
    const set = (patch: Partial<SendForm>) => onFormChange({ ...form, ...patch })
    const postCount = itemCount * accountCount
    const atTime = new Date(form.at).getTime()
    const atInvalid = form.timing === "at" && !(atTime > Date.now() + 60_000)

    return (
        <>
            <p>
                <strong>{plural(postCount, "post")}</strong>
                <span className="muted">
                    {" "}
                    from {plural(itemCount, "item")} to {plural(accountCount, "account")}.
                </span>
            </p>

            <fieldset className="field">
                <legend className="field-label">When</legend>
                <label className="radio-row">
                    <input type="radio" name="timing" checked={form.timing === "now"} onChange={() => set({ timing: "now" })} />
                    <span>
                        As soon as possible
                        <span className="hint block">
                            {form.holdForApproval
                                ? "Goes out right after someone approves it in PostFast."
                                : `Goes out in about ${NOW_DELAY_MINUTES} minutes.`}
                        </span>
                    </span>
                </label>
                <label className="radio-row">
                    <input type="radio" name="timing" checked={form.timing === "at"} onChange={() => set({ timing: "at" })} />
                    <span>At a time</span>
                </label>
                {form.timing === "at" && (
                    <div className="sub-row">
                        <input type="datetime-local" value={form.at} onChange={event => set({ at: event.target.value })} />
                        {atInvalid && <span className="error-text block">Pick a time at least a minute from now.</span>}
                    </div>
                )}
                <label className="radio-row">
                    <input type="radio" name="timing" checked={form.timing === "draft"} onChange={() => set({ timing: "draft" })} />
                    <span>
                        Save as drafts
                        <span className="hint block">Nothing goes out. Finish them in PostFast.</span>
                    </span>
                </label>
            </fieldset>

            {itemCount > 1 && form.timing !== "draft" && (
                <label className="field">
                    <span className="field-label">Between items</span>
                    <select value={form.intervalMinutes} onChange={event => set({ intervalMinutes: Number(event.target.value) })}>
                        {INTERVALS.map(interval => (
                            <option key={interval.minutes} value={interval.minutes}>
                                {interval.label}
                            </option>
                        ))}
                    </select>
                </label>
            )}

            {form.timing !== "draft" && (
                <label className="check-row">
                    <input
                        type="checkbox"
                        checked={form.holdForApproval}
                        onChange={event => set({ holdForApproval: event.target.checked })}
                    />
                    <span>
                        Hold for approval
                        <span className="hint block">Nothing goes out until someone approves the posts in PostFast.</span>
                    </span>
                </label>
            )}

            {form.timing !== "draft" && !form.holdForApproval && (
                <Notice>These posts go out by themselves at their time. To check them first, hold them for approval.</Notice>
            )}
        </>
    )
}
