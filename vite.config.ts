import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

import packageJson from "./package.json" with { type: "json" };

/**
 * The application talks to no server, so the built page allows only content
 * from its own origin. The policy lives in a meta tag because static hosts
 * such as GitHub Pages cannot send custom headers.
 *
 * It is added to production builds only. The development server injects an
 * inline script for hot reload, which this policy would block.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

function contentSecurityPolicy(): Plugin {
  return {
    name: "seat-planner:content-security-policy",
    apply: "build",
    transformIndexHtml() {
      return [
        {
          tag: "meta",
          attrs: {
            "http-equiv": "Content-Security-Policy",
            content: CONTENT_SECURITY_POLICY,
          },
          injectTo: "head-prepend",
        },
      ];
    },
  };
}

/**
 * Noto Sans is shipped inside the build for the PDF export. Its license,
 * the SIL Open Font License, asks that the license text travels with the
 * font, so the build places it next to the files.
 */
function fontLicense(): Plugin {
  return {
    name: "seat-planner:font-license",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "licenses/noto-sans-OFL.txt",
        source: readFileSync(
          fileURLToPath(
            new URL(
              "./node_modules/@expo-google-fonts/noto-sans/LICENSE_FONT",
              import.meta.url,
            ),
          ),
        ),
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  // Relative asset paths, so one build works at any address: the root of a
  // local server and the /seat-planner/ path of GitHub Pages alike.
  base: "./",
  plugins: [
    // File-based routes from src/routes. Must come before the React plugin.
    // https://tanstack.com/router/latest/docs/framework/react/installation/with-vite
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    contentSecurityPolicy(),
    fontLicense(),
  ],
  define: {
    // The version from package.json, shown on the Help page and written into
    // backup files.
    __APP_VERSION__: JSON.stringify(packageJson.version),
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  build: {
    rolldownOptions: {
      // jsPDF loads these only for features this application does not use:
      // rendering HTML and SVG into a PDF. Leaving them out keeps them from
      // being built into the site.
      // https://github.com/parallax/jsPDF#optional-dependencies
      external: ["canvg", "html2canvas", "dompurify"],
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test/setup.ts"],
    restoreMocks: true,
  },
});
