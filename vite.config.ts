import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      includeAssets: ["favicon.svg"],
      manifest: {
        name: "Kitabi",
        short_name: "Kitabi",
        
        description: "A private, offline-first writing station.",
        theme_color: "#f3eee3",
        background_color: "#f3eee3",
        display: "standalone",
        // Relative so the manifest keeps working under the `/Kitabi/` base.
        start_url: ".",
        icons: [
          {
            src: "favicon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,woff2}"],
        navigateFallback: "/index.html",
      },
    }),
  ],
  base: '/Kitabi/',
  server: {
    watch: {
      ignored: [
        "**/.tmp/**",
        "**/.npm-cache/**",
        "**/dist/**",
        "**/*.tmpdir/**",
        "**/*.tmpdir",
      ],
    },
  },
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1600,
  },
});
