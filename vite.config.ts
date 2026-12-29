import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  optimizeDeps: {
    // Required by @anomaorg/anoma-app-sdk so arm-bindings resolves its WASM binary relative to import.meta.url
    exclude: ["@anomaorg/arm-bindings"],
  },
  build: {
    target: "es2022",
  },
});
