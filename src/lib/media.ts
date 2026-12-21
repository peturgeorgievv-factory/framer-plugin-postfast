import { PluginError } from "./errors"

/** The image and video types PostFast's upload endpoint (POST /file/get-signed-upload-urls) takes. */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"] as const

// The upload sizes PostFast takes: the only PostFast limits copied here, so the plugin never
// uploads a file PostFast would refuse.
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const MAX_VIDEO_BYTES = 250 * 1024 * 1024

export type PreparedMedia = { blob: Blob; contentType: string; type: "IMAGE" | "VIDEO" }

const EXTENSION_TYPES: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
    webp: "image/webp",
    avif: "image/avif",
    svg: "image/svg+xml",
    mp4: "video/mp4",
    m4v: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
}

const isOneOf = <T extends string>(list: readonly T[], value: string): value is T => (list as readonly string[]).includes(value)

/** The MIME type of a file from its own type, else from its extension. */
export const mimeTypeOf = (type: string, extension: string | null | undefined): string => {
    const own = type.split(";")[0]?.trim().toLowerCase() ?? ""
    if (own && own !== "application/octet-stream") return own === "video/mov" ? "video/quicktime" : own
    return EXTENSION_TYPES[(extension ?? "").replace(/^\./, "").toLowerCase()] ?? ""
}

export const megabytes = (bytes: number): string => `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`

/** A video PostFast takes, as it is: there is no way to convert one here. */
export const prepareVideo = (blob: Blob, contentType: string): PreparedMedia => {
    if (!isOneOf(VIDEO_TYPES, contentType)) {
        throw new PluginError("media.type", "This video format can't be sent. Use an MP4, MOV or WebM file.")
    }
    if (blob.size > MAX_VIDEO_BYTES) {
        throw new PluginError("media.size", `The video is ${megabytes(blob.size)}, over PostFast's 250 MB limit.`)
    }
    return { blob, contentType, type: "VIDEO" }
}

/** Draws an image into a JPEG, at most `maxSide` pixels wide or high, on white for transparent parts. */
export type EncodeJpeg = (bitmap: ImageBitmap, maxSide: number, quality: number) => Promise<Blob>

export const encodeJpeg: EncodeJpeg = async (bitmap, maxSide, quality) => {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext("2d")
    if (!context) throw new PluginError("media.convert", "Your browser couldn't convert this image.")
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    return canvas.convertToBlob({ type: "image/jpeg", quality })
}

/**
 * An image PostFast takes: a JPEG, PNG, GIF or WebP under 10 MB goes as it is. Anything else
 * (AVIF, SVG, a huge PNG) is converted to a JPEG, made smaller until it fits.
 */
export const prepareImage = async (
    blob: Blob,
    contentType: string,
    loadBitmap: () => Promise<ImageBitmap>,
    encode: EncodeJpeg = encodeJpeg,
): Promise<PreparedMedia> => {
    if (isOneOf(IMAGE_TYPES, contentType) && blob.size <= MAX_IMAGE_BYTES) {
        return { blob, contentType, type: "IMAGE" }
    }
    let bitmap: ImageBitmap
    try {
        bitmap = await loadBitmap()
    } catch {
        throw new PluginError("media.type", "This image format can't be sent. Use a JPEG, PNG, GIF or WebP image.")
    }
    try {
        for (const [maxSide, quality] of [
            [4096, 0.9],
            [3072, 0.85],
            [2048, 0.8],
        ] as const) {
            const jpeg = await encode(bitmap, maxSide, quality)
            if (jpeg.size <= MAX_IMAGE_BYTES) return { blob: jpeg, contentType: "image/jpeg", type: "IMAGE" }
        }
    } finally {
        bitmap.close()
    }
    throw new PluginError("media.size", `The image is ${megabytes(blob.size)} and couldn't be made smaller than 10 MB.`)
}
