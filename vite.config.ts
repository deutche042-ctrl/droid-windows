import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Tauri 2 expects a fixed dev server URL (http://localhost:1420) and does not
// need Vite's terminal clear or the Rust target directory in its watcher.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  envPrefix: ["VITE_", "TAURI_ENV_"],
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  build: {
    target: "chrome105",
  },
});
