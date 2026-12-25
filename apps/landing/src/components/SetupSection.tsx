import { createEffect, createSignal, For } from "solid-js"
import { IconCheck, IconCopy, IconShield, IconTerminal, IconWifi } from "./Icons"

type TabId = "quickstart" | "macmini" | "doctor"

interface SetupTab {
  id: TabId
  label: string
  commandToCopy: string
  lines: Array<{ prompt?: string; text: string; tone?: "muted" | "accent" | "up" | "normal" }>
}

const TABS: SetupTab[] = [
  {
    id: "quickstart",
    label: "Quick Start",
    commandToCopy:
      "git clone https://github.com/timurmaio/shoal.git && cd shoal && bun install && bun start",
    lines: [
      { text: "# 1. Install rqbit (macOS / Linux)", tone: "muted" },
      { prompt: "$", text: "brew install rqbit", tone: "normal" },
      { text: "", tone: "muted" },
      { text: "# 2. Clone Shoal & launch the all-in-one server", tone: "muted" },
      { prompt: "$", text: "git clone https://github.com/timurmaio/shoal.git && cd shoal", tone: "normal" },
      { prompt: "$", text: "bun install && bun start", tone: "normal" },
      { text: "", tone: "muted" },
      { text: "Shoal server listening on http://localhost:3031 (bound 0.0.0.0:3031)", tone: "up" },
      { text: "  rqbit engine: running (rqbit 8.1.1)", tone: "accent" },
      { text: "  automation:   active (24/7 auto-move & seed limits)", tone: "muted" },
    ],
  },
  {
    id: "macmini",
    label: "Mac mini + VPN",
    commandToCopy:
      "bun run shoal -- service install --download-dir /Volumes/WD_BLACK/Downloads --bind-device en0",
    lines: [
      { text: "# Install as a persistent macOS launchd service", tone: "muted" },
      { text: "# Bind BitTorrent directly to en0 while a VPN stays active", tone: "muted" },
      {
        prompt: "$",
        text: "bun run shoal -- service install \\",
        tone: "normal",
      },
      {
        text: "    --download-dir /Volumes/WD_BLACK/Downloads \\",
        tone: "normal",
      },
      {
        text: "    --bind-device en0",
        tone: "normal",
      },
      { text: "", tone: "muted" },
      { text: "Installed launchd service io.shoal.server", tone: "up" },
      { text: "  Plist:  ~/Library/LaunchAgents/io.shoal.server.plist", tone: "muted" },
      { text: "  Config: ~/.shoal/config.json", tone: "accent" },
    ],
  },
  {
    id: "doctor",
    label: "shoal doctor",
    commandToCopy: "bun run doctor",
    lines: [
      { prompt: "$", text: "bun run doctor", tone: "normal" },
      { text: "Shoal Doctor", tone: "accent" },
      { text: "  Download dir: /Volumes/WD_BLACK/Downloads", tone: "normal" },
      { text: "  Server URL:   http://0.0.0.0:3031", tone: "normal" },
      { text: "  Managed:      yes", tone: "up" },
      { text: "  rqbit binary: /opt/homebrew/bin/rqbit (v8.1.1)", tone: "up" },
      { text: "  Bind device:  en0 (192.168.1.24)", tone: "accent" },
      { text: "  launchd:      installed · loaded · PID 4812", tone: "up" },
    ],
  },
]

interface SetupSectionProps {
  onCopy: (text: string, label: string) => Promise<boolean>
}

export function SetupSection(props: SetupSectionProps) {
  const [activeTab, setActiveTab] = createSignal<TabId>("quickstart")
  const [copied, setCopied] = createSignal(false)
  let copyTimer: number | undefined

  const currentTab = () => TABS.find((t) => t.id === activeTab()) ?? TABS[0]

  createEffect(
    () => undefined,
    () => () => {
      if (copyTimer) window.clearTimeout(copyTimer)
    }
  )

  function selectTab(id: TabId) {
    if (copyTimer) window.clearTimeout(copyTimer)
    setActiveTab(id)
    setCopied(false)
  }

  function handleTabKeyDown(e: KeyboardEvent, idx: number) {
    if (e.key === "ArrowRight") {
      e.preventDefault()
      const next = TABS[(idx + 1) % TABS.length]
      selectTab(next.id)
      document.getElementById(`setup-tab-${next.id}`)?.focus()
    } else if (e.key === "ArrowLeft") {
      e.preventDefault()
      const prev = TABS[(idx - 1 + TABS.length) % TABS.length]
      selectTab(prev.id)
      document.getElementById(`setup-tab-${prev.id}`)?.focus()
    }
  }

  async function handleCopy() {
    const tab = currentTab()
    const ok = await props.onCopy(tab.commandToCopy, `${tab.label} command copied`)
    if (!ok) return
    if (copyTimer) window.clearTimeout(copyTimer)
    setCopied(true)
    copyTimer = window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <section id="setup" class="scroll-mt-24 py-20 sm:py-28">
      <div class="max-w-6xl mx-auto px-5 sm:px-8">
        <div class="grid grid-cols-1 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)] gap-10 lg:gap-12 items-start">
          {/* Left Explanation */}
          <div>
            <div class="text-xs font-mono uppercase tracking-wider text-primary font-semibold mb-3">
              Mac mini &amp; Home Server Native
            </div>
            <h2 class="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-foreground leading-[1.12]">
              Feels built for{" "}
              <span class="font-serif italic font-normal text-[1.12em] text-coral">
                your LAN.
              </span>
            </h2>
            <p class="mt-4 text-[15px] text-muted-foreground leading-relaxed">
              No Docker compose sprawl required. Run Shoal natively on macOS or Linux with first-class
              network interface binding, <code class="font-mono text-xs text-foreground">launchd</code> supervision,
              and zero-friction LAN access.
            </p>

            <div class="mt-8 space-y-5">
              <div class="flex items-start gap-3.5">
                <span class="mt-0.5 size-8 rounded-lg border border-border bg-surface text-primary inline-flex items-center justify-center shrink-0">
                  <IconWifi width={16} height={16} />
                </span>
                <div>
                  <h3 class="text-sm font-semibold text-foreground">
                    Route directly while a VPN is on
                  </h3>
                  <p class="mt-1 text-sm text-muted-foreground leading-relaxed">
                    Pass <code class="font-mono text-xs text-foreground">--bind-device en0</code> (or pick any
                    detected interface in Settings → Engine) so BitTorrent traffic stays on your direct
                    interface.
                  </p>
                </div>
              </div>

              <div class="flex items-start gap-3.5">
                <span class="mt-0.5 size-8 rounded-lg border border-border bg-surface text-up inline-flex items-center justify-center shrink-0">
                  <IconTerminal width={16} height={16} />
                </span>
                <div>
                  <h3 class="text-sm font-semibold text-foreground">
                    One-line launchd service &amp; doctor CLI
                  </h3>
                  <p class="mt-1 text-sm text-muted-foreground leading-relaxed">
                    Auto-start on login with <code class="font-mono text-xs text-foreground">bun run service:install</code>,
                    and verify your binary, interfaces, and service health anytime with{" "}
                    <code class="font-mono text-xs text-foreground">bun run doctor</code>.
                  </p>
                </div>
              </div>

              <div class="flex items-start gap-3.5">
                <span class="mt-0.5 size-8 rounded-lg border border-border bg-surface text-coral inline-flex items-center justify-center shrink-0">
                  <IconShield width={16} height={16} />
                </span>
                <div>
                  <h3 class="text-sm font-semibold text-foreground">
                    Zero-password LAN or external rqbit
                  </h3>
                  <p class="mt-1 text-sm text-muted-foreground leading-relaxed">
                    Instant local access with no login wall on your trusted network — or pass{" "}
                    <code class="font-mono text-xs text-foreground">--no-rqbit</code> and connect with HTTP
                    Basic Auth to an existing remote <code class="font-mono text-xs text-foreground">rqbit</code> host.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Interactive Terminal */}
          <div class="rounded-2xl border border-border bg-surface shoal-window-shadow overflow-hidden">
            <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-border bg-sidebar">
              <div role="tablist" aria-label="Setup commands" class="flex items-center gap-1">
                <For each={TABS}>
                  {(tab, idx) => {
                    const selected = () => activeTab() === tab.id
                    return (
                      <button
                        id={`setup-tab-${tab.id}`}
                        type="button"
                        role="tab"
                        aria-selected={selected() ? "true" : "false"}
                        aria-controls={`setup-panel-${tab.id}`}
                        tabindex={selected() ? 0 : -1}
                        onClick={() => selectTab(tab.id)}
                        onKeyDown={(e) => handleTabKeyDown(e, idx())}
                        class={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer border ${
                          selected()
                            ? "bg-surface text-foreground border-border shadow-xs"
                            : "text-muted-foreground hover:text-foreground border-transparent"
                        }`}
                      >
                        {tab.label}
                      </button>
                    )
                  }}
                </For>
              </div>

              <button
                type="button"
                onClick={() => void handleCopy()}
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border bg-background text-xs font-mono text-muted-foreground hover:text-foreground hover:border-input transition cursor-pointer"
              >
                {copied() ? <IconCheck width={13} height={13} class="text-up" /> : <IconCopy width={13} height={13} />}
                <span>{copied() ? "Copied" : "Copy"}</span>
              </button>
            </div>

            <div
              id={`setup-panel-${currentTab().id}`}
              role="tabpanel"
              aria-labelledby={`setup-tab-${currentTab().id}`}
              class="p-5 font-mono text-[12.5px] leading-relaxed bg-background overflow-x-auto min-h-[17.5rem]"
            >
              <For each={currentTab().lines}>
                {(line) => (
                  <div class="min-h-[1.35em] whitespace-pre">
                    {line.prompt && (
                      <span class="text-coral-text select-none mr-2 font-semibold">{line.prompt}</span>
                    )}
                    <span
                      class={
                        line.tone === "muted"
                          ? "text-muted-foreground"
                          : line.tone === "accent"
                            ? "text-primary"
                            : line.tone === "up"
                              ? "text-up"
                              : "text-foreground"
                      }
                    >
                      {line.text}
                    </span>
                  </div>
                )}
              </For>
            </div>

            {/* Useful flags footer */}
            <div class="px-5 py-3 border-t border-border bg-sidebar flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-mono text-muted-foreground">
              <span>--port 3031</span>
              <span>--listen-port 4240</span>
              <span>--data-dir ~/.shoal</span>
              <span>--no-rqbit</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
