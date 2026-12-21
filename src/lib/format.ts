/** "Dec 22, 9:00 AM": when a post goes out, in the user's language. */
export const formatWhen = (iso: string): string =>
    new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(
        new Date(iso),
    )

export const relativeDay = (iso: string, now = Date.now()): string => {
    const days = Math.floor((now - new Date(iso).getTime()) / 86_400_000)
    if (days <= 0) return "today"
    if (days === 1) return "yesterday"
    if (days < 30) return `${days} days ago`
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(iso))
}

export const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`
