import { PostFastError } from "./postfast"

/** A problem the user can act on, shown as it is. */
export class PluginError extends Error {
    readonly code: string

    constructor(code: string, message: string) {
        super(message)
        this.name = "PluginError"
        this.code = code
    }
}

const UNCERTAIN_NOTE = "PostFast may have created the post anyway, so check PostFast before you send again."

const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`)

const waitText = (seconds: number): string => {
    const minutes = Math.ceil(seconds / 60)
    return minutes <= 1 ? "about a minute" : minutes < 90 ? `about ${minutes} minutes` : `about ${Math.round(minutes / 60)} hours`
}

/** The text to show for an error: PostFast's own words where it gave some. */
export const describeError = (error: unknown): string => {
    if (error instanceof PostFastError) {
        if (error.uncertain) return `${sentence(error.message)} ${UNCERTAIN_NOTE}`
        if (error.status === 429 && error.retryAfterSeconds) {
            return `${sentence(error.message)} PostFast takes new requests again in ${waitText(error.retryAfterSeconds)}.`
        }
        return error.message
    }
    if (error instanceof PluginError) return error.message
    const detail = error instanceof Error && error.message ? `: ${error.message}` : ""
    return `Something went wrong${detail}`
}
