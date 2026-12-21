import { framer } from "@framer/plugin"
import { useCallback, useEffect, useState } from "react"
import { Main } from "./components/Main"
import { SignIn } from "./components/SignIn"
import { POSTFAST_APP_URL } from "./components/ui"
import { describeError } from "./lib/errors"
import { clientFor, PostFastError, type SocialAccount } from "./lib/postfast"
import { forgetConnection, loadApiKey } from "./lib/storage"

void framer.showUI({ width: 380, height: 640, minWidth: 340, minHeight: 480, resizable: true })

export type AccountsState =
    | { kind: "loading" }
    | { kind: "ready"; accounts: SocialAccount[] }
    | { kind: "error"; message: string }

export function App() {
    const [apiKey, setApiKey] = useState<string | null>(() => loadApiKey())
    const [accounts, setAccounts] = useState<AccountsState>({ kind: "loading" })
    const [signInNotice, setSignInNotice] = useState<string | null>(null)

    const logout = useCallback(() => {
        forgetConnection()
        setApiKey(null)
        setAccounts({ kind: "loading" })
        setSignInNotice(null)
        framer.notify("Logged out of PostFast", { variant: "info" })
    }, [])

    const refreshAccounts = useCallback(async (key: string) => {
        setAccounts({ kind: "loading" })
        try {
            setAccounts({ kind: "ready", accounts: await clientFor(key).listAccounts() })
        } catch (error) {
            // A refused key (revoked, plan paused) needs a new one: back to the sign-in with PostFast's reason.
            if (error instanceof PostFastError && (error.status === 401 || error.status === 403)) {
                forgetConnection()
                setApiKey(null)
                setSignInNotice(describeError(error))
                return
            }
            setAccounts({ kind: "error", message: describeError(error) })
        }
    }, [])

    useEffect(() => {
        if (apiKey) void refreshAccounts(apiKey)
        // Only when the key changes: the sign-in already loads the accounts.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    useEffect(() => {
        const openPostFast = { label: "Open PostFast", onAction: () => window.open(POSTFAST_APP_URL, "_blank") }
        void framer.setMenu(apiKey ? [openPostFast, { type: "separator" }, { label: "Log out", onAction: logout }] : [openPostFast])
    }, [apiKey, logout])

    if (!apiKey) {
        return (
            <SignIn
                notice={signInNotice}
                onConnected={(key, list) => {
                    setSignInNotice(null)
                    setApiKey(key)
                    setAccounts({ kind: "ready", accounts: list })
                }}
            />
        )
    }

    return (
        <Main apiKey={apiKey} accounts={accounts} onRefreshAccounts={() => void refreshAccounts(apiKey)} onLogout={logout} />
    )
}
