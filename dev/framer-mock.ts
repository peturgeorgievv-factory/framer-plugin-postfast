/**
 * A stand-in for `@framer/plugin`, used only by `npm run dev:harness` (vite.config.ts aliases the
 * package here). It serves a sample project so the plugin can be tried and tested outside Framer.
 * Query parameters: theme=light|dark, mode=canvas|collection, published=0 (no published site).
 */
import type { framer as realFramer } from "@framer/plugin"

const params = new URLSearchParams(window.location.search)
const theme = params.get("theme") === "dark" ? "dark" : "light"
const mode = params.get("mode") === "collection" ? "collection" : "canvas"
const published = params.get("published") !== "0"

// Close to Framer's own values; the real ones come from Framer at run time.
const TOKENS: Record<"light" | "dark", Record<string, string>> = {
    light: {
        "--framer-color-bg": "#ffffff",
        "--framer-color-bg-secondary": "#f5f5f5",
        "--framer-color-bg-tertiary": "#f0f0f0",
        "--framer-color-text": "#1a1a1a",
        "--framer-color-text-secondary": "#666666",
        "--framer-color-text-tertiary": "#999999",
        "--framer-color-text-reversed": "#ffffff",
        "--framer-color-divider": "#ececec",
        "--framer-color-control": "#ffffff",
        "--framer-color-control-hover": "#f5f5f5",
        "--framer-color-tint": "#0099ff",
        "--framer-color-tint-dimmed": "rgba(0, 153, 255, 0.12)",
        "--framer-color-tint-dark": "#0088ee",
        "--framer-color-tint-extra-dark": "#0077dd",
    },
    dark: {
        "--framer-color-bg": "#1a1a1a",
        "--framer-color-bg-secondary": "#242424",
        "--framer-color-bg-tertiary": "#2b2b2b",
        "--framer-color-text": "#ffffff",
        "--framer-color-text-secondary": "#999999",
        "--framer-color-text-tertiary": "#707070",
        "--framer-color-text-reversed": "#ffffff",
        "--framer-color-divider": "#2b2b2b",
        "--framer-color-control": "#2b2b2b",
        "--framer-color-control-hover": "#333333",
        "--framer-color-tint": "#0099ff",
        "--framer-color-tint-dimmed": "rgba(0, 153, 255, 0.15)",
        "--framer-color-tint-dark": "#0088ee",
        "--framer-color-tint-extra-dark": "#0077dd",
    },
}

const applyTheme = () => {
    document.body.setAttribute("data-framer-theme", theme)
    for (const [name, value] of Object.entries(TOKENS[theme])) document.body.style.setProperty(name, value)
}
if (document.body) applyTheme()
else document.addEventListener("DOMContentLoaded", applyTheme)

/** What the harness page and tests can see: the plugin's menu and its notifications. */
type HarnessState = { menu: { label?: string; type?: string; onAction?: () => void }[]; notifications: string[] }
const harness: HarnessState = { menu: [], notifications: [] }
;(window as unknown as { __framerHarness: HarnessState }).__framerHarness = harness

// Cover images, drawn here so the repository carries no binary fixtures.
const COLORS: [string, string][] = [
    ["#2563eb", "#7c3aed"],
    ["#0ea5e9", "#22c55e"],
    ["#f97316", "#e11d48"],
    ["#14b8a6", "#0f172a"],
    ["#a855f7", "#ec4899"],
    ["#eab308", "#f97316"],
]

const drawCover = async (title: string, index: number, noisy = false): Promise<Blob> => {
    const width = noisy ? 3600 : 1200
    const height = noisy ? 2400 : 630
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext("2d")
    if (!context) throw new Error("No canvas")
    const [from, to] = COLORS[index % COLORS.length] ?? ["#2563eb", "#7c3aed"]
    const gradient = context.createLinearGradient(0, 0, width, height)
    gradient.addColorStop(0, from)
    gradient.addColorStop(1, to)
    context.fillStyle = gradient
    context.fillRect(0, 0, width, height)
    if (noisy) {
        // Random pixels compress badly: a PNG well over PostFast's 10 MB, to try the conversion.
        const image = context.getImageData(0, 0, width, height)
        for (let i = 0; i < image.data.length; i += 4) {
            image.data[i] = Math.random() * 255
            image.data[i + 1] = Math.random() * 255
            image.data[i + 2] = Math.random() * 255
        }
        context.putImageData(image, 0, 0)
    }
    context.fillStyle = "rgba(255,255,255,0.92)"
    context.font = `600 ${Math.round(height / 11)}px Inter, system-ui, sans-serif`
    const words = title.split(" ")
    const lines: string[] = []
    let line = ""
    for (const word of words) {
        const next = line ? `${line} ${word}` : word
        if (context.measureText(next).width > width * 0.8 && line) {
            lines.push(line)
            line = word
        } else line = next
    }
    if (line) lines.push(line)
    lines.forEach((text, row) => context.fillText(text, width * 0.08, height * 0.42 + row * (height / 9)))
    return canvas.convertToBlob({ type: "image/png" })
}

type MockImage = {
    id: string
    url: string
    thumbnailUrl: string
    altText: string | undefined
    resolution: "auto"
    getData: () => Promise<{ bytes: Uint8Array<ArrayBuffer>; mimeType: string }>
    loadBitmap: () => Promise<ImageBitmap>
    measure: () => Promise<{ width: number; height: number }>
}

const imageCache = new Map<string, Promise<Blob>>()

const mockImage = (key: string, title: string, index: number, noisy = false): MockImage => {
    const blob = () => {
        let pending = imageCache.get(key)
        if (!pending) {
            pending = drawCover(title, index, noisy)
            imageCache.set(key, pending)
        }
        return pending
    }
    // The thumbnail must be a URL: draw a small one eagerly.
    const thumbnail = (() => {
        const canvas = document.createElement("canvas")
        canvas.width = 120
        canvas.height = 63
        const context = canvas.getContext("2d")
        const [from, to] = COLORS[index % COLORS.length] ?? ["#2563eb", "#7c3aed"]
        if (context) {
            const gradient = context.createLinearGradient(0, 0, 120, 63)
            gradient.addColorStop(0, from)
            gradient.addColorStop(1, to)
            context.fillStyle = gradient
            context.fillRect(0, 0, 120, 63)
        }
        return canvas.toDataURL("image/png")
    })()
    return {
        id: key,
        url: `https://framerusercontent.com/images/${key}.png`,
        thumbnailUrl: thumbnail,
        altText: title,
        resolution: "auto",
        getData: async () => {
            const data = await blob()
            return { bytes: new Uint8Array(await data.arrayBuffer()), mimeType: data.type }
        },
        loadBitmap: async () => createImageBitmap(await blob()),
        measure: async () => (noisy ? { width: 3600, height: 2400 } : { width: 1200, height: 630 }),
    }
}

type MockField = { id: string; name: string; type: string; cases?: { id: string; name: string }[]; displayTime?: boolean }

const BLOG_FIELDS: MockField[] = [
    { id: "title", name: "Title", type: "string" },
    { id: "summary", name: "Summary", type: "string" },
    { id: "content", name: "Content", type: "formattedText" },
    { id: "cover", name: "Cover", type: "image" },
    {
        id: "category",
        name: "Category",
        type: "enum",
        cases: [
            { id: "news", name: "News" },
            { id: "guides", name: "Guides" },
            { id: "stories", name: "Stories" },
        ],
    },
    { id: "date", name: "Date", type: "date", displayTime: false },
    { id: "video", name: "Video", type: "file" },
]

// A short public MP4 on Framer's CDN (it answers with Access-Control-Allow-Origin: *).
const SAMPLE_VIDEO = "https://framerusercontent.com/assets/ejDJI6YCqjhk88qIQ858e36L04E.mp4"

const POSTS: { slug: string; title: string; summary: string; category: string; draft?: boolean; noisy?: boolean; video?: boolean }[] = [
    {
        slug: "launch-checklist",
        title: "How we cut our launch checklist in half",
        summary: "Twelve steps became six. Here is what we dropped, what we automated and what we kept.",
        category: "stories",
    },
    {
        slug: "portfolio-layouts",
        title: "Five layout ideas for portfolio sites",
        summary: "Grids, stacks and case-study scrolls that let the work speak first.",
        category: "guides",
    },
    {
        slug: "cms-landing-pages",
        title: "A field guide to CMS-driven landing pages",
        summary:
            "Landing pages that build themselves from your CMS: how to model the content, which fields to add, how to keep every page on brand, and the three mistakes we see most often when teams move their campaign pages from hand-built layouts to collections that marketing can edit on their own without waiting for a designer.",
        category: "guides",
    },
    {
        slug: "dark-mode-templates",
        title: "Introducing dark mode for our templates",
        summary: "Every template now ships with a dark theme that follows the visitor's settings.",
        category: "news",
        draft: true,
    },
    {
        slug: "studio-tour",
        title: "Studio tour: a day at our new office",
        summary: "A short walk through the space where we design and build.",
        category: "stories",
        video: true,
    },
    {
        slug: "photo-essay",
        title: "Photo essay: light in the city",
        summary: "A full-size photo, as it came out of the camera.",
        category: "stories",
        noisy: true,
    },
    {
        slug: "typography-basics",
        title: "Typography basics for product pages",
        summary: "Pick two typefaces, set a scale, and stop there.",
        category: "guides",
    },
    {
        slug: "faster-sites",
        title: "Seven ways to make your site load faster",
        summary: "Image sizes, fonts and scripts: the changes that matter most.",
        category: "guides",
    },
    {
        slug: "customer-story-north",
        title: "Customer story: North Coffee Roasters",
        summary: "How a small roastery doubled online orders with a new storefront.",
        category: "stories",
    },
    {
        slug: "release-notes-december",
        title: "December release notes",
        summary: "New components, faster publishing and a calmer editor.",
        category: "news",
    },
]

const blogItems = () =>
    POSTS.map((post, index) => ({
        id: `item-${post.slug}`,
        nodeId: `item-${post.slug}`,
        slug: post.slug,
        slugByLocale: {},
        draft: post.draft === true,
        createdAt: "2026-12-01T09:00:00.000Z",
        updatedAt: "2026-12-01T09:00:00.000Z",
        fieldData: {
            title: { type: "string", value: post.title, valueByLocale: {} },
            summary: { type: "string", value: post.summary, valueByLocale: {} },
            content: {
                type: "formattedText",
                value: `<p>${post.summary}</p><ul><li>First point</li><li>Second point &amp; more</li></ul>`,
                valueByLocale: {},
            },
            cover: { type: "image", value: mockImage(`cover-${post.slug}`, post.title, index, post.noisy) },
            category: { type: "enum", value: post.category },
            date: { type: "date", value: `2026-12-${String(10 + index).padStart(2, "0")}T00:00:00.000Z` },
            ...(post.video
                ? { video: { type: "file", value: { id: "video-1", url: SAMPLE_VIDEO, extension: ".mp4" } } }
                : {}),
        },
    }))

const CHANGELOG_FIELDS: MockField[] = [
    { id: "version", name: "Version", type: "string" },
    { id: "notes", name: "Notes", type: "formattedText" },
]

const changelogItems = () =>
    ["2.4", "2.3", "2.2"].map(version => ({
        id: `changelog-${version}`,
        nodeId: `changelog-${version}`,
        slug: `v${version.replace(".", "-")}`,
        slugByLocale: {},
        draft: false,
        fieldData: {
            version: { type: "string", value: `Version ${version}`, valueByLocale: {} },
            notes: { type: "formattedText", value: `<p>What changed in ${version}.</p>`, valueByLocale: {} },
        },
    }))

const collection = (id: string, name: string, fields: MockField[], items: () => unknown[]) => {
    let cached: unknown[] | null = null
    return {
        id,
        name,
        slugFieldName: "Slug",
        slugFieldBasedOn: fields[0]?.id ?? null,
        readonly: false,
        managedBy: "user",
        getFields: async () => fields,
        getItems: async () => (cached ??= items()),
    }
}

const COLLECTIONS = [collection("blog", "Blog", BLOG_FIELDS, blogItems), collection("changelog", "Changelog", CHANGELOG_FIELDS, changelogItems)]

const mock = {
    mode,
    showUI: async () => undefined,
    hideUI: async () => undefined,
    notify: (message: string) => {
        harness.notifications.push(message)
        console.info(`[framer.notify] ${message}`)
        return { close: async () => undefined }
    },
    setMenu: async (items: HarnessState["menu"]) => {
        harness.menu = items
    },
    getProjectInfo: async () => ({ id: "harness-project", name: "Acme Studio", apiVersion1Id: "harness-project" }),
    getCollections: async () => COLLECTIONS,
    // Opened from a collection, the plugin starts on it: the second one, so the choice shows.
    getActiveCollection: async () => (mode === "collection" ? (COLLECTIONS[1] ?? null) : null),
    getPublishInfo: async () => ({
        production: published
            ? {
                  url: "https://acme-studio.framer.website",
                  currentPageUrl: "https://acme-studio.framer.website/",
                  deploymentTime: Date.now(),
                  optimizationStatus: "optimized",
              }
            : null,
        staging: null,
    }),
    getNodesWithType: async (type: string) =>
        type === "WebPageNode"
            ? [
                  { id: "page-home", path: "/", collectionId: null, draft: false },
                  { id: "page-blog", path: "/blog/:slug", collectionId: "blog", draft: false },
              ]
            : [],
}

export const framer = mock as unknown as typeof realFramer
