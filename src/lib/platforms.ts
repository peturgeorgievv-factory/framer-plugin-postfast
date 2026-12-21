import type { SocialAccount } from "./postfast"

type PlatformInfo = { name: string; short: string; color: string }

/** PostFast's platform values, in the order the plugin lists them. */
const PLATFORMS: Record<string, PlatformInfo> = {
    X: { name: "X", short: "X", color: "#71767b" },
    LINKEDIN: { name: "LinkedIn", short: "in", color: "#0a66c2" },
    FACEBOOK: { name: "Facebook", short: "f", color: "#0866ff" },
    INSTAGRAM: { name: "Instagram", short: "IG", color: "#e1306c" },
    THREADS: { name: "Threads", short: "Th", color: "#8a8a8a" },
    TIKTOK: { name: "TikTok", short: "TT", color: "#25c2b8" },
    YOUTUBE: { name: "YouTube", short: "YT", color: "#ff0033" },
    PINTEREST: { name: "Pinterest", short: "P", color: "#e60023" },
    BLUESKY: { name: "Bluesky", short: "B", color: "#1185fe" },
    TELEGRAM: { name: "Telegram", short: "TG", color: "#26a5e4" },
    GOOGLE_BUSINESS_PROFILE: { name: "Google Business Profile", short: "G", color: "#4285f4" },
}

const ORDER = Object.keys(PLATFORMS)

export const platformInfo = (platform: string): PlatformInfo =>
    PLATFORMS[platform] ?? {
        name: platform.charAt(0) + platform.slice(1).toLowerCase().replace(/_/g, " "),
        short: platform.slice(0, 2),
        color: "#8a8a8a",
    }

export const platformName = (platform: string): string => platformInfo(platform).name

export const platformRank = (platform: string): number => {
    const index = ORDER.indexOf(platform)
    return index === -1 ? ORDER.length : index
}

export const accountName = (account: Pick<SocialAccount, "displayName" | "platformUsername" | "platform">): string =>
    account.displayName?.trim() ||
    (account.platformUsername ? `@${account.platformUsername.replace(/^@/, "")}` : platformName(account.platform))

export const accountHandle = (account: Pick<SocialAccount, "displayName" | "platformUsername">): string =>
    account.displayName?.trim() && account.platformUsername ? `@${account.platformUsername.replace(/^@/, "")}` : ""

export const sortAccounts = (accounts: SocialAccount[]): SocialAccount[] =>
    [...accounts].sort(
        (a, b) =>
            platformRank(a.platform) - platformRank(b.platform) ||
            accountName(a).localeCompare(accountName(b), undefined, { sensitivity: "base" }),
    )

/** The words PostFast's own app uses for a disconnected account. */
const DISABLED_REASONS: Record<string, string> = {
    TOKEN_REVOKED: "Reconnect required",
    ACCOUNT_SUSPENDED: "Account suspended",
    PERMISSION_REVOKED: "Permissions removed",
    MANUAL: "Disconnected",
}

export const isConnected = (account: SocialAccount): boolean => account.connectionStatus === "CONNECTED"

export const disabledReasonText = (account: SocialAccount): string =>
    (account.disabledReason && DISABLED_REASONS[account.disabledReason]) || "Disconnected"
