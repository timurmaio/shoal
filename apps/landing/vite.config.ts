import tailwindcss from "@tailwindcss/vite"
import solid from "@solidjs/vite-plugin"
import { defineConfig } from "vite"

export default defineConfig({
  base: "./",
  plugins: [tailwindcss(), solid()],
  server: {
    port: 3033,
  },
  preview: {
    port: 4174,
  },
})
