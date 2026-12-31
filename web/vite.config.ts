import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Relative base (`./`) ensures seamless hosting on GitHub Pages subpaths
// (e.g. https://<user>.github.io/ancestry-tree/) as well as custom domains.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
  },
});
