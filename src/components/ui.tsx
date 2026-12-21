import type { CSSProperties, ReactNode } from "react"
import { platformInfo } from "../lib/platforms"

export const POSTFAST_APP_URL = "https://app.postfa.st"

export function Spinner({ large = false }: { large?: boolean }) {
    return <span className={large ? "framer-spinner-large" : "framer-spinner"} aria-hidden="true" />
}

export function PlatformBadge({ platform }: { platform: string }) {
    const info = platformInfo(platform)
    return (
        <span className="badge" style={{ "--badge-color": info.color } as CSSProperties} title={info.name} aria-hidden="true">
            {info.short}
        </span>
    )
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warning" | "error" | "success"; children: ReactNode }) {
    return (
        <div className={`notice notice-${tone}`} role={tone === "error" ? "alert" : undefined}>
            {children}
        </div>
    )
}

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
    return (
        <a href={href} target="_blank" rel="noreferrer">
            {children}
        </a>
    )
}

export function Logo({ size = 20 }: { size?: number }) {
    return <img className="logo" src="/icon.svg" width={size} height={size} alt="" />
}
