import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Root-absolute base for Netlify (and local Vite). Storage public HTML is not used as the app host.
  base: "/",
});
