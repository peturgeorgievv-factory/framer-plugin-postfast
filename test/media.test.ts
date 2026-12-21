import { describe, expect, it, vi } from "vitest"
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, mimeTypeOf, prepareImage, prepareVideo } from "../src/lib/media"

const sized = (bytes: number, type: string) => ({ size: bytes, type }) as Blob
const fakeBitmap = () => ({ width: 5000, height: 4000, close: vi.fn() }) as unknown as ImageBitmap

describe("mimeTypeOf", () => {
    it("trusts the file's own type, else its extension", () => {
        expect(mimeTypeOf("image/png", ".jpg")).toBe("image/png")
        expect(mimeTypeOf("", ".MOV")).toBe("video/quicktime")
        expect(mimeTypeOf("application/octet-stream", "mp4")).toBe("video/mp4")
        expect(mimeTypeOf("video/mov", null)).toBe("video/quicktime")
        expect(mimeTypeOf("", "txt")).toBe("")
    })
})

describe("prepareVideo", () => {
    it("takes MP4, MOV and WebM up to 250 MB", () => {
        expect(prepareVideo(sized(1000, "video/mp4"), "video/mp4").type).toBe("VIDEO")
        expect(() => prepareVideo(sized(MAX_VIDEO_BYTES + 1, "video/mp4"), "video/mp4")).toThrow("over PostFast's 250 MB limit")
        expect(() => prepareVideo(sized(1000, "video/x-msvideo"), "video/x-msvideo")).toThrow("This video format can't be sent")
    })
})

describe("prepareImage", () => {
    it("sends a supported image under 10 MB as it is", async () => {
        const blob = sized(1000, "image/png")
        const loadBitmap = vi.fn()
        const prepared = await prepareImage(blob, "image/png", loadBitmap)
        expect(prepared).toEqual({ blob, contentType: "image/png", type: "IMAGE" })
        expect(loadBitmap).not.toHaveBeenCalled()
    })

    it("converts other formats to JPEG", async () => {
        const jpeg = sized(500_000, "image/jpeg")
        const encode = vi.fn(async () => jpeg)
        const prepared = await prepareImage(sized(2000, "image/avif"), "image/avif", async () => fakeBitmap(), encode)
        expect(prepared).toEqual({ blob: jpeg, contentType: "image/jpeg", type: "IMAGE" })
        expect(encode).toHaveBeenCalledWith(expect.anything(), 4096, 0.9)
    })

    it("makes a huge image smaller until it fits", async () => {
        const encode = vi
            .fn()
            .mockResolvedValueOnce(sized(MAX_IMAGE_BYTES + 1, "image/jpeg"))
            .mockResolvedValueOnce(sized(3_000_000, "image/jpeg"))
        const prepared = await prepareImage(sized(30_000_000, "image/png"), "image/png", async () => fakeBitmap(), encode)
        expect(prepared.blob.size).toBe(3_000_000)
        expect(encode).toHaveBeenCalledTimes(2)
    })

    it("says so when the browser can't read the image", async () => {
        await expect(
            prepareImage(sized(100, "image/heic"), "image/heic", async () => {
                throw new Error("decode")
            }),
        ).rejects.toThrow("This image format can't be sent")
    })
})
