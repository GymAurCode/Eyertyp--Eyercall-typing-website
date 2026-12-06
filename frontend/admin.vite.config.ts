import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { localAdminAuth } from "./localAdminAuth";

const root = fileURLToPath(new URL("./admin", import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, "");
  const backendUrl =
    env.EYERTYPE_ADMIN_API_URL ??
    "https://eyertyp-eyercall-typing-website-production.up.railway.app";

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
