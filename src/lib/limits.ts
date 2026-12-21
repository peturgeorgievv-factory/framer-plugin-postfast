/**
 * How long a post may be on each network, for warnings only: PostFast checks every post when it
 * is created and its answer is what counts. Keep these in step with the limits PostFast applies.
 */
const LIMITS: Record<string, number> = {
    X: 280,
    INSTAGRAM: 2200,
    FACEBOOK: 63206,
    LINKEDIN: 3000,
    TIKTOK: 4000,
    YOUTUBE: 5000,
    BLUESKY: 300,
    THREADS: 500,
    PINTEREST: 900,
    TELEGRAM: 4096,
    GOOGLE_BUSINESS_PROFILE: 1500,
}

/** X accounts with a paid X plan can post this much. */
export const X_LONG_POST_LIMIT = 4000
const TIKTOK_VIDEO_LIMIT = 2200

const URL_PATTERN = /https?:\/\/[^\s]+/g
const X_URL_LENGTH = 23

// twitter-text counts these code points as one character and everything else (CJK, emoji) as two.
const countsAsOne = (codePoint: number): boolean =>
    codePoint <= 4351 ||
    (codePoint >= 8192 && codePoint <= 8205) ||
    (codePoint >= 8208 && codePoint <= 8223) ||
    (codePoint >= 8242 && codePoint <= 8247)

/** X's own count, close enough for a warning: a link counts as 23, wide characters as two. */
export const xLength = (text: string): number => {
    let length = 0
    const rest = text.normalize("NFC").replace(URL_PATTERN, () => {
        length += X_URL_LENGTH
        return ""
    })
    for (const character of rest) length += countsAsOne(character.codePointAt(0) ?? 0) ? 1 : 2
    return length
}

export const lengthOn = (platform: string, text: string): number => (platform === "X" ? xLength(text) : text.length)

export const limitOf = (platform: string, hasVideo: boolean): number | undefined =>
    platform === "TIKTOK" && hasVideo ? TIKTOK_VIDEO_LIMIT : LIMITS[platform]

export type LengthCheck = { length: number; limit: number; over: boolean }

export const checkLength = (platform: string, text: string, hasVideo: boolean): LengthCheck | undefined => {
    const limit = limitOf(platform, hasVideo)
    if (limit === undefined) return undefined
    const length = lengthOn(platform, text)
    return { length, limit, over: length > limit }
}
