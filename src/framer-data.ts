import { framer, type CollectionItem, type Field } from "@framer/plugin"
import { PluginError } from "./lib/errors"
import { mimeTypeOf, prepareImage, prepareVideo, type PreparedMedia } from "./lib/media"
import { urlPatternFrom } from "./lib/site-url"

/** The address pattern of the collection's items on the published site, or '' when it can't be found. */
export const suggestUrlPattern = async (collectionId: string): Promise<string> => {
    try {
        const [publishInfo, pages] = await Promise.all([framer.getPublishInfo(), framer.getNodesWithType("WebPageNode")])
        const page = pages.find(candidate => candidate.collectionId === collectionId && !candidate.draft && candidate.path)
        return urlPatternFrom(publishInfo.production?.url, page?.path)
    } catch {
        // The user can still type the pattern.
        return ""
    }
}

/** Framer's id of the project, to keep settings per project. */
export const projectId = async (): Promise<string> => {
    try {
        return (await framer.getProjectInfo()).id
    } catch {
        return "default"
    }
}

/** The thumbnail of an item's image, for lists. */
export const thumbnailOf = (item: CollectionItem, mediaField: Field | undefined): string | undefined => {
    if (!mediaField) return undefined
    const entry = item.fieldData[mediaField.id]
    return entry?.type === "image" ? entry.value?.thumbnailUrl : undefined
}

/** The image or video of an item, ready to upload, or null when the field is empty. */
export const loadItemMedia = async (item: CollectionItem, field: Field | undefined): Promise<PreparedMedia | null> => {
    if (!field) return null
    const entry = item.fieldData[field.id]
    if (!entry) return null

    if (entry.type === "image") {
        const image = entry.value
        if (!image) return null
        let data: { bytes: Uint8Array<ArrayBuffer>; mimeType: string }
        try {
            data = await image.getData()
        } catch {
            throw new PluginError("media.read", `Framer couldn't read the image in “${field.name}”.`)
        }
        const contentType = mimeTypeOf(data.mimeType, image.url.split("?")[0]?.split(".").pop())
        return prepareImage(new Blob([data.bytes], { type: contentType }), contentType, () => image.loadBitmap())
    }

    if (entry.type === "file") {
        const file = entry.value
        if (!file) return null
        let blob: Blob
        try {
            const response = await fetch(file.url)
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            blob = await response.blob()
        } catch {
            throw new PluginError("media.read", `The file in “${field.name}” couldn't be downloaded from Framer.`)
        }
        const contentType = mimeTypeOf(blob.type, file.extension)
        if (contentType.startsWith("video/")) return prepareVideo(blob, contentType)
        if (contentType.startsWith("image/")) return prepareImage(blob, contentType, () => createImageBitmap(blob))
        throw new PluginError("media.type", `The file in “${field.name}” isn't an image or a video.`)
    }

    return null
}
