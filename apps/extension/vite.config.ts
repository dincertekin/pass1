import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The extension's build: the popup page and the background service worker, into dist/, which
// is what gets loaded into the browser (chrome://extensions → Load unpacked → apps/extension/dist).
// public/ holds manifest.json and the icons, copied as they are.

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The key derivation worker imports @pass1/crypto, so it needs ES module output.
  worker: { format: "es" },
  build: {
    // The manifest's CSP only allows the extension's own files, so nothing may be inlined.
    assetsInlineLimit: 0,
    // Readable output: browser stores review extension code, and so can anyone who installs it.
    minify: false,
    rollupOptions: {
      input: { popup: "popup.html", background: "src/background.ts" },
      // The manifest names background.js, so it can't carry a hash in its name.
      output: { entryFileNames: (chunk) => (chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js") },
    },
  },
});
