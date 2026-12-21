import { useState, type FormEvent } from "react"
import { describeError } from "../lib/errors"
import { clientFor, type SocialAccount } from "../lib/postfast"
import { saveApiKey } from "../lib/storage"
import { ExternalLink, Logo, Notice, POSTFAST_APP_URL, Spinner } from "./ui"

export function SignIn({
    notice,
    onConnected,
}: {
    /** Why the saved key was dropped, when PostFast refused it. */
    notice: string | null
    onConnected: (apiKey: string, accounts: SocialAccount[]) => void
}) {
    const [apiKey, setApiKey] = useState("")
    const [checking, setChecking] = useState(false)
    const [error, setError] = useState<string | null>(notice ? `PostFast refused the saved key: ${notice}` : null)

    const connect = async (event: FormEvent) => {
        event.preventDefault()
        const key = apiKey.trim()
        if (!key || checking) return
        setChecking(true)
        setError(null)
        try {
            const accounts = await clientFor(key).listAccounts()
            saveApiKey(key)
            onConnected(key, accounts)
        } catch (caught) {
            setError(describeError(caught))
            setChecking(false)
        }
    }

    return (
        <form className="signin" onSubmit={connect}>
            <div className="signin-head">
                <Logo size={40} />
                <h1>Share CMS items with PostFast</h1>
                <p>
                    Post, schedule or save drafts of your CMS items on X, LinkedIn, Facebook, Instagram, Threads, TikTok,
                    YouTube, Pinterest, Bluesky, Telegram and Google Business Profile.
                </p>
            </div>

            <Notice>
                This plugin is free and needs a PostFast account. New accounts get a 7-day free trial with no credit
                card. <ExternalLink href={POSTFAST_APP_URL}>Open PostFast</ExternalLink>
            </Notice>

            <label className="field">
                <span className="field-label">Workspace API key</span>
                <input
                    type="password"
                    value={apiKey}
                    onChange={event => setApiKey(event.target.value)}
                    placeholder="Paste your API key"
                    autoComplete="off"
                    spellCheck={false}
                    autoFocus
                />
                <span className="hint">
                    In PostFast, open API in the side menu and click Generate API Key. A workspace has one key: if
                    yours already has one in use elsewhere, paste that one, because generating a new key stops the old
                    one.
                </span>
            </label>

            {error && <Notice tone="error">{error}</Notice>}

            <button type="submit" className="framer-button-primary" disabled={!apiKey.trim() || checking}>
                {checking ? <Spinner /> : "Connect"}
            </button>

            <p className="hint">
                The key stays in this browser and is sent only to PostFast. Posts go to the accounts of the workspace it
                belongs to.
            </p>
        </form>
    )
}
