import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { localAdminAuth } from "./localAdminAuth";

const root = fileURLToPath(new URL("./admin", import.meta.url));
const productionApiOrigin =
  "https://eyertyp-eyercall-typing-website-production.up.railway.app";

function getProductionApiUrl(configuredUrl: string | undefined): string {
  const value = configuredUrl?.trim() || productionApiOrigin;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("EYERTYPE_ADMIN_API_URL must point to the production Railway API.");
  }

  if (
    url.origin !== productionApiOrigin ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  ) {
    throw new Error(
      `The local Admin Panel is pinned to the production API at ${productionApiOrigin}.`,
    );
  }
  return url.origin;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, "");
  const backendUrl = getProductionApiUrl(env.EYERTYPE_ADMIN_API_URL);

  return {
    root,
    plugins: [
      react(),
      localAdminAuth(
        backendUrl.replace(/\/+$/, ""),
        env.EYERTYPE_ADMIN_USERNAME ?? "",
        env.EYERTYPE_ADMIN_PASSWORD ?? "",
      ),
    ],
    server: {
      host: "127.0.0.1",
      port: 4174,
      strictPort: true,
      proxy: {
        "/api": {
          target: backendUrl.replace(/\/+$/, ""),
          changeOrigin: true,
          secure: true,
        },
      },
    },
  };
});
