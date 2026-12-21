const PATH_PARAMETER = /:[A-Za-z_]\w*/

/**
 * The address pattern of a collection's items, `https://example.com/blog/{slug}`, from the
 * published site's address and the path of the collection's detail page (`/blog/:slug`).
 * Empty when either is missing, so the user types the pattern instead.
 */
export const urlPatternFrom = (siteUrl: string | null | undefined, pagePath: string | null | undefined): string => {
    if (!siteUrl || !pagePath || !PATH_PARAMETER.test(pagePath)) return ""
    let origin: string
    try {
        const url = new URL(siteUrl)
        if (url.protocol !== "https:" && url.protocol !== "http:") return ""
        origin = `${url.origin}${url.pathname.replace(/\/+$/, "")}`
    } catch {
        return ""
    }
    const path = pagePath.replace(PATH_PARAMETER, "{slug}")
    return `${origin}${path.startsWith("/") ? "" : "/"}${path}`
}
