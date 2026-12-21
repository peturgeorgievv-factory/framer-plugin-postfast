import { defineConfig } from "vitest/config"

// Tests run the plain modules in Node: none of the dev server's plugins.
export default defineConfig({
    define: { __APP_VERSION__: JSON.stringify("test") },
    test: { include: ["test/**/*.test.ts"], environment: "node" },
})
