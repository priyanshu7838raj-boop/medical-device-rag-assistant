// Verification-only configuration; the production build retains the untouched mobile runtime.
import { defineConfig, mergeConfig } from "vite";
import { reticle } from "@reticlehq/vite-plugin";
import base from "./vite.config";

export default mergeConfig(
  base,
  defineConfig({
    plugins: [
      reticle({
        port: 4400,
        projectId: "docusense-runtime-test",
        captureNetworkBodies: true,
      }),
    ],
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      proxy: {
        "/api": { target: "http://127.0.0.1:8001", changeOrigin: true },
      },
    },
  }),
);
