import { createEffect, createSignal, Show } from "solid-js"
import { AutomationPipeline } from "./components/AutomationPipeline"
import { BentoFeatures } from "./components/BentoFeatures"
import { CommandPaletteModal } from "./components/CommandPaletteModal"
import {
  IconArrowRight,
  IconCheck,
  IconCommand,
  IconCopy,
  IconGitHub,
  IconHeart,
  IconMoon,
  IconSun,
  ShoalAmbientSchool,
  ShoalMark,
} from "./components/Icons"
import { InteractiveDemo } from "./components/InteractiveDemo"
import { SetupSection } from "./components/SetupSection"

interface ToastMessage {
  id: number
  title: string
  detail?: string
}

export function App() {
  const prefersDark =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches

  const [scheme, setScheme] = createSignal<"light" | "dark">(prefersDark ? "dark" : "light")
  const [paletteOpen, setPaletteOpen] = createSignal(false)
  const [heroCopied, setHeroCopied] = createSignal(false)
  const [addTrigger, setAddTrigger] = createSignal(0)
  const [toast, setToast] = createSignal<ToastMessage | null>(null)
  let toastTimer: number | undefined
  let toastSeq = 0

  createEffect(
    () => scheme(),
    (mode) => {
      document.documentElement.setAttribute("data-color-scheme", mode)
    }
  )

  createEffect(
    () => undefined,
    () => {
      const onKeyDown = (e: KeyboardEvent) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
          e.preventDefault()
          setPaletteOpen((v) => !v)
        }
      }
      window.addEventListener("keydown", onKeyDown)
      return () => window.removeEventListener("keydown", onKeyDown)
    }
  )

  function showToast(title: string, detail?: string) {
    if (toastTimer) window.clearTimeout(toastTimer)
    setToast({ id: ++toastSeq, title, detail })
    toastTimer = window.setTimeout(() => setToast(null), 3200)
  }

  function copyText(text: string, label: string) {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text)
    }
    showToast(label, text)
  }

  function copyHeroCommand() {
    copyText("bun install && bun start", "Run command copied")
    setHeroCopied(true)
    window.setTimeout(() => setHeroCopied(false), 1800)
  }

  function toggleTheme() {
    setScheme((s) => (s === "dark" ? "light" : "dark"))
  }

  function jumpTo(sectionId: string) {
    const el = document.getElementById(sectionId)
    el?.scrollIntoView({ behavior: "smooth" })
  }

  return (
    <div class="min-h-dvh bg-background text-foreground flex flex-col">
      {/* Sticky Navbar */}
      <header class="sticky top-0 z-40 border-b border-border/75 bg-background/85 backdrop-blur-md">
        <div class="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <a
            href="#"
            class="flex items-center gap-2.5 shoal-brand-swim group focus:outline-none"
          >
            <ShoalMark width={32} height={32} />
            <span class="font-semibold text-[16px] tracking-[-0.02em] text-foreground">
              Shoal
            </span>
            <span class="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono border border-border bg-surface text-muted-foreground">
              <span class="size-1.5 rounded-full bg-coral" />
              open source
            </span>
          </a>

          <nav class="hidden md:flex items-center gap-6 text-[13.5px] font-medium text-muted-foreground">
            <a href="#demo" class="hover:text-foreground transition-colors">
              Live UI
            </a>
            <a href="#features" class="hover:text-foreground transition-colors">
              Features
            </a>
            <a href="#automation" class="hover:text-foreground transition-colors">
              Automation
            </a>
            <a href="#setup" class="hover:text-foreground transition-colors">
              Run Locally
            </a>
            <a href="#ethos" class="hover:text-foreground transition-colors">
              Why Shoal
            </a>
          </nav>

          <div class="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              class="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-border bg-surface text-xs font-mono text-muted-foreground hover:text-foreground hover:border-input transition cursor-pointer"
            >
              <IconCommand width={12} height={12} />
              <span>K</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              title={scheme() === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              class="size-8 rounded-lg border border-border bg-surface text-muted-foreground hover:text-foreground hover:border-input inline-flex items-center justify-center transition cursor-pointer"
            >
              <Show when={scheme() === "dark"} fallback={<IconMoon width={15} height={15} />}>
                <IconSun width={15} height={15} />
              </Show>
            </button>

            <a
              href="https://github.com/ikatson/rqbit"
              target="_blank"
              rel="noreferrer"
              class="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-surface text-xs font-medium text-foreground hover:bg-hover transition"
            >
              <IconGitHub width={14} height={14} />
              <span class="hidden sm:inline">rqbit</span>
            </a>
          </div>
        </div>
      </header>

      <main class="flex-1">
        {/* Hero Section */}
        <section class="relative overflow-hidden pt-14 pb-20 sm:pt-20 sm:pb-28">
          {/* Soft nautical dot chart & warm coral/teal lagoon wash */}
          <div class="pointer-events-none absolute inset-0 shoal-sea-dots opacity-75" />
          <div
            class="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[54rem] h-[26rem] rounded-full blur-3xl opacity-[0.18]"
            style={{
              background:
                "radial-gradient(circle at 32% 45%, var(--shoal-logo-teal), transparent 62%), radial-gradient(circle at 68% 42%, var(--shoal-logo-coral), transparent 58%)",
            }}
          />

          {/* Subtle ambient floating school behind hero header */}
          <div class="pointer-events-none hidden md:block absolute top-10 left-1/2 -translate-x-1/2 w-full max-w-5xl opacity-90">
            <ShoalAmbientSchool class="w-full h-36" />
          </div>

          <div class="relative max-w-6xl mx-auto px-5 sm:px-8">
            <div class="max-w-3xl mx-auto text-center">
              <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-border bg-surface/95 text-xs font-medium text-muted-foreground shoal-card-shadow mb-6">
                <ShoalMark width={16} height={16} />
                <span>Free &amp; open-source companion for</span>
                <a
                  href="https://github.com/ikatson/rqbit"
                  target="_blank"
                  rel="noreferrer"
                  class="font-mono text-primary font-semibold hover:underline"
                >
                  rqbit
                </a>
              </div>

              <h1 class="text-4xl sm:text-6xl font-semibold tracking-[-0.036em] leading-[1.04] text-foreground">
                A friendlier face{" "}
                <span class="font-serif italic font-normal text-[1.14em] text-coral">
                  for rqbit.
                </span>
              </h1>

              <p class="mt-5 text-base sm:text-lg text-muted-foreground leading-relaxed max-w-2xl mx-auto">
                Drop a <code class="font-mono text-[0.88em] text-foreground">.torrent</code>, paste
                a magnet link, close the tab. Shoal wraps Rust&apos;s{" "}
                <code class="font-mono text-[0.88em] text-foreground">rqbit</code> engine in a calm
                Solid 2.0 web UI with 24/7 auto-move, watch folders, and seed limits — built to run
                quietly on your Mac mini or home server.
              </p>

              {/* Open-source command pill + gentle secondary action */}
              <div class="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
                <div class="flex items-center gap-2 pl-4 pr-2 h-11 rounded-xl border border-border bg-surface shoal-card-shadow w-full sm:w-auto justify-between">
                  <div class="font-mono text-xs sm:text-[13px] text-foreground flex items-center gap-2 overflow-x-auto">
                    <span class="text-coral select-none font-semibold">$</span>
                    <span>bun install &amp;&amp; bun start</span>
                  </div>
                  <button
                    type="button"
                    onClick={copyHeroCommand}
                    aria-label="Copy quick start command"
                    class="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-muted hover:bg-hover text-foreground text-xs font-medium cursor-pointer transition shrink-0"
                  >
                    {heroCopied() ? (
                      <IconCheck width={13} height={13} class="text-up" />
                    ) : (
                      <IconCopy width={13} height={13} />
                    )}
                    <span>{heroCopied() ? "Copied" : "Copy"}</span>
                  </button>
                </div>

                <a
                  href="#setup"
                  class="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-92 active:scale-[0.98] transition w-full sm:w-auto"
                >
                  <span>Mac mini Setup</span>
                  <IconArrowRight width={15} height={15} />
                </a>
              </div>

              <div class="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-mono text-muted-foreground">
                <span>100% local &amp; self-hosted</span>
                <span class="text-border">·</span>
                <span>Zero telemetry</span>
                <span class="text-border">·</span>
                <span>Try dragging rows in the preview below</span>
              </div>
            </div>

            {/* Interactive Live UI Preview */}
            <div class="mt-12 sm:mt-14">
              <InteractiveDemo onNotify={showToast} addTrigger={addTrigger} />
              <div class="mt-3.5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[11.5px] font-mono text-muted-foreground">
                <span>Click pause/resume on any torrent</span>
                <span class="text-border">·</span>
                <span>Drag a row onto a sidebar tag</span>
                <span class="text-border">·</span>
                <span>Click &ldquo;Simulate finish &amp; auto-move&rdquo; in Inspector</span>
              </div>
            </div>
          </div>
        </section>

        {/* Bento Feature Architecture */}
        <BentoFeatures onOpenPalette={() => setPaletteOpen(true)} />

        {/* 24/7 Automation Pipeline */}
        <AutomationPipeline />

        {/* Mac mini & CLI Setup */}
        <SetupSection onCopy={copyText} />

        {/* Open-Source Ethos / Why We Built Shoal */}
        <section id="ethos" class="scroll-mt-24 py-16 sm:py-24 border-t border-border bg-sidebar/55">
          <div class="max-w-5xl mx-auto px-5 sm:px-8">
            <div class="rounded-3xl border border-border bg-surface p-7 sm:p-12 shoal-window-shadow relative overflow-hidden">
              <div
                class="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full blur-3xl opacity-15"
                style={{
                  background: "radial-gradient(circle, var(--shoal-logo-coral), transparent 70%)",
                }}
              />

              <div class="relative grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.9fr)] gap-10 items-center">
                <div>
                  <div class="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-coral font-semibold mb-3">
                    <IconHeart width={13} height={13} />
                    <span>Open Source · Indie Craft</span>
                  </div>
                  <h2 class="text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-foreground leading-[1.15]">
                    Built for our own Mac mini.{" "}
                    <span class="font-serif italic font-normal text-[1.14em] text-primary">
                      Shared with everyone.
                    </span>
                  </h2>
                  <p class="mt-4 text-[15px] text-muted-foreground leading-relaxed">
                    <a
                      href="https://github.com/ikatson/rqbit"
                      target="_blank"
                      rel="noreferrer"
                      class="text-foreground underline decoration-border underline-offset-4 hover:decoration-primary transition"
                    >
                      rqbit
                    </a>{" "}
                    is already a joy of a BitTorrent engine in Rust. Shoal started as a weekend
                    wish for a calmer web face on top of it — one that respects unplugged USB drives,
                    sorts finished downloads into tidy folders at 3 AM, and never asks for an
                    account or subscription.
                  </p>
                </div>

                <div class="space-y-3">
                  <div class="rounded-2xl border border-border bg-background p-4">
                    <div class="font-mono text-xs text-primary font-semibold">
                      01 · Zero telemetry, zero accounts
                    </div>
                    <p class="mt-1 text-xs text-muted-foreground leading-relaxed">
                      Plain JSON config and state live in{" "}
                      <code class="font-mono text-foreground">~/.shoal</code>. Nothing phones home.
                    </p>
                  </div>
                  <div class="rounded-2xl border border-border bg-background p-4">
                    <div class="font-mono text-xs text-coral font-semibold">
                      02 · Hackable TypeScript monorepo
                    </div>
                    <p class="mt-1 text-xs text-muted-foreground leading-relaxed">
                      Clean Bun workspaces (<code class="font-mono text-foreground">apps/web</code>,{" "}
                      <code class="font-mono text-foreground">apps/server</code>,{" "}
                      <code class="font-mono text-foreground">packages/shared</code>) built with
                      Solid 2.0 and UI SDK.
                    </p>
                  </div>
                  <div class="rounded-2xl border border-border bg-background p-4">
                    <div class="font-mono text-xs text-up font-semibold">
                      03 · Native &amp; lightweight
                    </div>
                    <p class="mt-1 text-xs text-muted-foreground leading-relaxed">
                      No heavy container stack required. Just Bun, Rust&apos;s{" "}
                      <code class="font-mono text-foreground">rqbit</code>, and a browser tab.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Calm Closing Section */}
        <section class="py-16 sm:py-24">
          <div class="max-w-2xl mx-auto px-5 sm:px-8 text-center">
            <div class="inline-flex items-center justify-center size-16 rounded-2xl border border-border bg-surface shoal-card-shadow shoal-brand-swim mb-6">
              <ShoalMark width={42} height={42} />
            </div>
            <h2 class="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-foreground">
              Keep your shoal{" "}
              <span class="font-serif italic font-normal text-[1.14em] text-primary">
                calm and moving.
              </span>
            </h2>
            <p class="mt-3 text-sm sm:text-base text-muted-foreground leading-relaxed">
              Clone the repo, run two commands, and open{" "}
              <code class="font-mono text-xs text-foreground px-1.5 py-0.5 rounded bg-muted">
                http://localhost:3031
              </code>
              . Pull requests, ideas, and bug reports are always welcome.
            </p>
            <div class="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={copyHeroCommand}
                class="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:opacity-92 active:scale-[0.98] transition cursor-pointer"
              >
                <IconCopy width={15} height={15} />
                <span>Copy `bun install &amp;&amp; bun start`</span>
              </button>
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                class="inline-flex items-center gap-2 h-11 px-5 rounded-xl border border-border bg-surface text-sm font-medium text-foreground hover:bg-hover transition cursor-pointer"
              >
                <IconCommand width={14} height={14} />
                <span>Open ⌘K Palette</span>
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Subtle Wave Divider + Cozy Footer */}
      <div class="text-sidebar leading-none overflow-hidden">
        <svg
          viewBox="0 0 1440 48"
          fill="none"
          preserveAspectRatio="none"
          class="w-full h-7 sm:h-10 block"
          aria-hidden="true"
        >
          <path
            d="M0 24C240 48 480 0 720 24C960 48 1200 0 1440 24V48H0V24Z"
            fill="currentColor"
          />
        </svg>
      </div>
      <footer class="bg-sidebar pb-10 pt-2">
        <div class="max-w-6xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
          <div class="flex items-center gap-2.5 shoal-brand-swim">
            <ShoalMark width={22} height={22} />
            <span class="font-semibold text-foreground">Shoal</span>
            <span class="text-border">·</span>
            <span>Open-source web client &amp; server for rqbit</span>
          </div>
          <div class="flex items-center gap-5 font-mono">
            <a href="#demo" class="hover:text-foreground transition-colors">
              Live UI
            </a>
            <a href="#features" class="hover:text-foreground transition-colors">
              Features
            </a>
            <a href="#automation" class="hover:text-foreground transition-colors">
              Automation
            </a>
            <a href="#setup" class="hover:text-foreground transition-colors">
              Setup
            </a>
            <a
              href="https://github.com/ikatson/rqbit"
              target="_blank"
              rel="noreferrer"
              class="hover:text-foreground transition-colors"
            >
              rqbit ↗
            </a>
          </div>
        </div>
      </footer>

      {/* Live ⌘K Command Palette */}
      <CommandPaletteModal
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        isDark={() => scheme() === "dark"}
        onToggleTheme={toggleTheme}
        onAddDemoTorrent={() => setAddTrigger((n) => n + 1)}
        onCopyInstall={copyHeroCommand}
        onJump={jumpTo}
      />

      {/* Toast Notification */}
      <Show when={toast()}>
        {(msg) => (
          <div
            role="status"
            class="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border border-border bg-surface px-4 py-3 shoal-window-shadow shoal-toast-in flex items-start gap-2.5"
          >
            <IconCheck width={15} height={15} class="text-up mt-0.5 shrink-0" />
            <div class="min-w-0">
              <div class="text-xs font-semibold text-foreground">{msg().title}</div>
              <Show when={msg().detail}>
                {(d) => (
                  <div class="text-[11px] font-mono text-muted-foreground truncate mt-0.5">
                    {d()}
                  </div>
                )}
              </Show>
            </div>
          </div>
        )}
      </Show>
    </div>
  )
}
