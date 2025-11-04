// services/langchain/vitest.config.ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Path to your setup file
    setupFiles: ["./vitest.setup.ts"],
    globals: true, // optional, allows describe/it/expect without imports
    include: ["src/**/*.spec.ts"], // adjust if needed
  },
});
