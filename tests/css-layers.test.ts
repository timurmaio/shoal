import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"

const root = resolve(import.meta.dir, "..")
const webRoot = resolve(root, "apps/web")
const tokensCss = readFileSync(resolve(webRoot, "src/styles/tokens.css"), "utf8")

describe("CSS cascade layers", () => {
  test("imports ui-sdk layer.css before Tailwind, then web.css into components", () => {
    const layerImport = tokensCss.indexOf('@import "@ui-sdk/core/layer.css"')
    const tailwindImport = tokensCss.indexOf('@import "tailwindcss"')
    const webImport = tokensCss.indexOf('@import "@ui-sdk/core/web.css" layer(components)')

    expect(layerImport).toBeGreaterThanOrEqual(0)
    expect(tailwindImport).toBeGreaterThan(layerImport)
    expect(webImport).toBeGreaterThan(tailwindImport)
  })

  test("does not park web.css in the ui-sdk layer that runtime styles prepend", () => {
    expect(tokensCss).not.toContain('@import "@ui-sdk/core/web.css";')
    expect(tokensCss).not.toMatch(/@layer\s+theme,\s*base,\s*ui-sdk,\s*components,\s*utilities/)
  })

  test("production CSS keeps ui-sdk behavioral rules weak and web.css above Preflight", async () => {
    const build = Bun.spawn(["bun", "--bun", "run", "build"], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    })
    const exitCode = await build.exited
    expect(exitCode).toBe(0)

    const cssFile = readdirSync(resolve(webRoot, "dist/assets")).find((name) => name.endsWith(".css"))
    expect(cssFile).toBeTruthy()
    const css = readFileSync(resolve(webRoot, "dist/assets", cssFile!), "utf8")

    const uiSdk = css.indexOf("@layer ui-sdk")
    const base = css.indexOf("@layer base")
    const components = css.indexOf("@layer components{@layer ui-sdk")
    const utilities = css.indexOf("@layer utilities")
    const radioPadding = css.indexOf("padding-inline-start:calc(var(--ui-spacing) * 4 + 1rem)")

    expect(uiSdk).toBeGreaterThanOrEqual(0)
    expect(base).toBeGreaterThan(uiSdk)
    expect(components).toBeGreaterThan(base)
    expect(utilities).toBeGreaterThan(components)
    expect(radioPadding).toBeGreaterThan(components)
    expect(radioPadding).toBeLessThan(utilities)
  })
})
