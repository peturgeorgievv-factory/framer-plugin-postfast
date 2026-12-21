import { readFileSync } from "node:fs"
import type { IncomingMessage, ServerResponse } from "node:http"
import { fileURLToPath } from "node:url"
import react from "@vitejs/plugin-react"
import { defineConfig, loadEnv, type Plugin } from "vite"
import framer from "vite-plugin-framer"
import mkcert from "vite-plugin-mkcert"

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string }

// Same paths as src/lib/postfast.ts.
const DEV_API_PATH = "/__postfast/api"
const DEV_UPLOAD_PATH = "/__postfast/upload"
const DEV_UPLOAD_URL_HEADER = "x-postfast-upload-url"

/** A signed upload URL: PostFast's storage over HTTPS, or a local stand-in. */
const isUploadTarget = (target: URL): boolean =>
    target.protocol === "https:" || (target.protocol === "http:" && ["localhost", "127.0.0.1"].includes(target.hostname))

const readBody = async (request: IncomingMessage): Promise<Buffer> => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk as Buffer)
    return Buffer.concat(chunks)
}

/**
 * Development only: the plugin PUTs its uploads here and this forwards them to the signed URL,
 * so uploads work before PostFast's storage allows the plugin's origin. The signed URL is a
 * credential: it is never logged.
 */
const uploadForwarder = (): Plugin => ({
    name: "postfast-upload-forwarder",
    configureServer(server) {
        server.middlewares.use(DEV_UPLOAD_PATH, (request: IncomingMessage, response: ServerResponse) => {
            const answer = (status: number, text: string) => {
                response.statusCode = status
                response.setHeader("content-type", "text/plain")
                response.end(text)
            }
            const header = request.headers[DEV_UPLOAD_URL_HEADER]
            let target: URL
            try {
                target = new URL(Array.isArray(header) ? (header[0] ?? "") : (header ?? ""))
            } catch {
                answer(400, "Missing upload URL")
                return
            }
            // Only the plugin's own page may use it: the dev server answers CORS for any site.
            if (request.headers["sec-fetch-site"] !== "same-origin") {
                answer(403, "Uploads are forwarded for this dev server's own pages only")
                return
            }
            if (request.method !== "PUT" || !isUploadTarget(target)) {
                answer(400, "Not an upload URL")
                return
            }
            void (async () => {
                try {
                    const body = await readBody(request)
                    const upstream = await fetch(target, {
                        method: "PUT",
                        headers: { "content-type": request.headers["content-type"] ?? "application/octet-stream" },
                        body,
                    })
                    await upstream.arrayBuffer()
                    answer(upstream.status, upstream.ok ? "OK" : `Storage answered ${upstream.status}`)
                } catch {
                    answer(502, "Storage could not be reached")
                }
            })()
        })
    },
})

export default defineConfig(({ mode }) => {
    // POSTFAST_API_URL (environment or .env.local) points development at another API, e.g. a local backend.
    const env = loadEnv(mode, process.cwd(), "POSTFAST_")
    const apiTarget = env.POSTFAST_API_URL || "https://api.postfa.st"

    const harness = mode === "harness"

    return {
        // Framer loads a development plugin over HTTPS; the harness runs in a plain browser tab and needs none.
        plugins: [react(), harness ? null : mkcert(), framer(), uploadForwarder()],
        define: { __APP_VERSION__: JSON.stringify(version) },
        // `npm run dev:harness` runs the plugin outside Framer, against a stand-in for the Framer API.
        resolve: harness
            ? {
                  alias: [
                      {
                          find: /^@framer\/plugin$/,
                          replacement: fileURLToPath(new URL("./dev/framer-mock.ts", import.meta.url)),
                      },
                  ],
              }
            : undefined,
        server: {
            port: harness ? 5174 : 5173,
            strictPort: true,
            proxy: {
                [DEV_API_PATH]: {
                    target: apiTarget,
                    changeOrigin: true,
                    rewrite: path => path.slice(DEV_API_PATH.length) || "/",
                },
            },
        },
    }
})
