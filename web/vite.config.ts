import { fileURLToPath, URL } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => {
  const appName = loadEnv(mode, fileURLToPath(new URL(".", import.meta.url)), "VITE_").VITE_APP_NAME || "Toolbox";
  return {
    resolve: {
      alias: {
        "@toolbox/shared": fileURLToPath(new URL("../shared/src/index.ts", import.meta.url)),
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    plugins: [
      react(),
      {
        name: "app-name",
        transformIndexHtml: (html: string) =>
          html.replace("<title>Toolbox</title>", `<title>${appName.replace(/[<>&]/g, "")}</title>`),
      },
      tailwindcss(),
      VitePWA({
        // One custom service worker handles both offline caching (Workbox)
        // and background push (Firebase Cloud Messaging). See src/sw.ts.
        strategies: "injectManifest",
        srcDir: "src",
        filename: "sw.ts",
        registerType: "autoUpdate",
        // Precache fonts too so the app looks right offline.
        injectManifest: { globPatterns: ["**/*.{js,css,html,svg,png,woff2}"] },
        injectRegister: false,
        devOptions: { enabled: true, type: "module" },
        includeAssets: ["favicon.svg", "apple-touch-icon.png"],
        manifest: {
          name: appName,
          short_name: appName,
          description: "Our everyday tools",
          start_url: "/",
          scope: "/",
          display: "standalone",
          orientation: "portrait",
          background_color: "#0b1120",
          theme_color: "#0b1120",
          icons: [
            { src: "pwa-192.png", sizes: "192x192", type: "image/png" },
            { src: "pwa-512.png", sizes: "512x512", type: "image/png" },
            { src: "maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
      }),
    ],
  };
});
