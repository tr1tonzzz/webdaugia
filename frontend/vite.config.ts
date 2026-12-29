import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
const proxy = {
  "/api": {
    target: process.env.AUCTION_API_TARGET || "http://127.0.0.1:8080",
    changeOrigin: true,
  },
  "/tcp": {
    target: process.env.AUCTION_BRIDGE_TARGET || "ws://127.0.0.1:8082",
    ws: true,
  },
};
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    strictPort: true,
    proxy,
  },
  preview: { proxy },
});
