import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    // Array form so `server-only` can be matched by an anchored regex — object
    // keys are strings and match by prefix, which would also capture
    // `server-only/x` or a `server-only-foo` package.
    alias: [
      { find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) },
      // Test-runner only — lets `server-only` modules be unit tested. The real
      // client/server boundary is still enforced by Next at build time.
      {
        find: /^server-only$/,
        replacement: fileURLToPath(new URL("./test/stubs/server-only.ts", import.meta.url)),
      },
    ],
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    setupFiles: ["./test/setup.ts"],
  },
});
