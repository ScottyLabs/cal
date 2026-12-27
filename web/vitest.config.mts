// vitest.config.mts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    // A busy laptop is several times slower.
    testTimeout: 20_000,
    environment: "jsdom",
    // The app is on the clock of campus. A test about people elsewhere sets its own.
    env: { TZ: "America/New_York" },
    setupFiles: ["./vitest.setup.tsx"],
  },
});
