import { createSignal, For } from "solid-js"
import { IconCheckCircle, IconClock, IconDownload, IconSparkleMove, IconTag } from "./Icons"

interface PipelineStep {
  num: string
  title: string
  short: string
  description: string
  logLine: string
  badge: string
  tone: "down" | "coral" | "move" | "up"
}

const STEPS: PipelineStep[] = [
  {
    num: "01",
    title: "Ingest anywhere",
    short: "Drop, paste, or watch",
    description:
      "Drop .torrent files anywhere on the window (or directly onto a tag), paste a magnet link with ⌘V, select individual files before downloading, or let the Watch Folder import automatically.",
    logLine: "[watch] Imported Big.Buck.Bunny.2160p.HDR10.torrent -> archived as .added",
    badge: "list_only=true · Watch Folder",
    tone: "down",
  },
  {
    num: "02",
    title: "Regex auto-tagging",
    short: "Instant classification",
    description:
      "Shoal checks each new torrent against your tag regex rules on the server. Matching torrents inherit destination paths, auto-move behavior, and per-tag seed limits automatically.",
    logLine: '[automation] tag-match: matched /2160p|1080p|Remux/i -> assigned tag "Movies"',
    badge: "Server-side 24/7",
    tone: "coral",
  },
  {
    num: "03",
    title: "Crash-safe auto-move",
    short: "Relocate & keep seeding",
    description:
      "Once every piece verifies, Shoal confirms the target drive is mounted, safely moves files across volumes (handling EXDEV copies cleanly), and re-adds the torrent preserving metadata.",
    logLine: "[automation] auto-move: verified /Volumes/WD_BLACK mounted -> moved & re-added (seeding)",
    badge: "Mount-checked · EXDEV safe",
    tone: "move",
  },
  {
    num: "04",
    title: "Seed limit enforcement",
    short: "Polite ratio & cleanup",
    description:
      "When a torrent hits its tag or global max ratio or seed duration, Shoal pauses or removes it (always keeping your files). Manually resuming later won't fight the automation loop.",
    logLine: "[automation] seed-limit-pause: ratio 2.01 >= 2.00 (Movies) -> paused cleanly",
    badge: "Pause or Remove (keep files)",
    tone: "up",
  },
]

export function AutomationPipeline() {
  const [activeIndex, setActiveIndex] = createSignal(0)
  const current = () => STEPS[activeIndex()]

  function StepIcon(props: { index: number }) {
    switch (props.index) {
      case 0:
        return <IconDownload width={16} height={16} />
      case 1:
        return <IconTag width={16} height={16} />
      case 2:
        return <IconSparkleMove width={16} height={16} />
      default:
        return <IconClock width={16} height={16} />
    }
  }

  return (
    <section id="automation" class="scroll-mt-24 py-20 sm:py-24 border-y border-border bg-sidebar/55">
      <div class="max-w-6xl mx-auto px-5 sm:px-8">
        <div class="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div class="max-w-xl">
            <div class="text-xs font-mono uppercase tracking-wider text-primary font-semibold mb-3">
              24/7 Server Automation
            </div>
            <h2 class="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-foreground leading-[1.12]">
              Set your rules once.{" "}
              <span class="font-serif italic font-normal text-[1.12em] text-primary">
                Close the browser tab.
              </span>
            </h2>
          </div>
          <p class="text-sm text-muted-foreground max-w-md leading-relaxed">
            Unlike pure frontends that stop working when your tab closes, Shoal runs its automation
            engine right alongside <code class="font-mono text-xs text-foreground">rqbit</code>.
          </p>
        </div>

        {/* Interactive 4-Step Cards */}
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <For each={STEPS}>
            {(step, idx) => {
              const isActive = () => activeIndex() === idx()
              return (
                <button
                  type="button"
                  aria-pressed={isActive() ? "true" : "false"}
                  onClick={() => setActiveIndex(idx())}
                  class={`text-left rounded-2xl border p-5 transition cursor-pointer flex flex-col gap-3 ${
                    isActive()
                      ? "bg-surface border-primary shadow-[0_0_0_1px_var(--ui-primary)] shoal-card-shadow"
                      : "bg-surface/60 border-border hover:bg-surface hover:border-input"
                  }`}
                >
                  <div class="flex items-center justify-between">
                    <span class="font-mono text-xs font-semibold text-muted-foreground">
                      {step.num}
                    </span>
                    <span
                      class={`size-8 rounded-lg border border-border bg-background inline-flex items-center justify-center ${
                        step.tone === "down"
                          ? "text-down"
                          : step.tone === "coral"
                            ? "text-coral"
                            : step.tone === "move"
                              ? "text-move"
                              : "text-up"
                      }`}
                    >
                      <StepIcon index={idx()} />
                    </span>
                  </div>
                  <div>
                    <div class="font-semibold text-[15px] text-foreground">{step.title}</div>
                    <div class="text-xs text-muted-foreground mt-0.5">{step.short}</div>
                  </div>
                  <div class="mt-auto pt-2 text-[11px] font-mono text-primary/90">
                    {step.badge}
                  </div>
                </button>
              )
            }}
          </For>
        </div>

        {/* Active Step Detail & Live Daemon Log */}
        <div class="mt-4 rounded-2xl border border-border bg-surface p-6 shoal-card-shadow grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-6 items-center">
          <div>
            <div class="inline-flex items-center gap-2 text-xs font-mono text-primary font-semibold">
              <span>STEP {current().num}</span>
              <span class="text-border">·</span>
              <span>{current().badge}</span>
            </div>
            <h3 class="mt-2 text-xl font-semibold tracking-[-0.02em] text-foreground">
              {current().title}
            </h3>
            <p class="mt-2 text-sm text-muted-foreground leading-relaxed">
              {current().description}
            </p>
          </div>

          <div class="rounded-xl border border-border bg-sidebar p-4 font-mono text-xs overflow-x-auto">
            <div class="flex items-center justify-between text-[11px] text-muted-foreground pb-2.5 mb-2.5 border-b border-border">
              <span class="inline-flex items-center gap-1.5">
                <IconCheckCircle width={13} height={13} class="text-up" />
                <span>~/.shoal/logs/shoal.out.log</span>
              </span>
              <span class="text-up">active</span>
            </div>
            <div class="text-foreground leading-relaxed whitespace-pre-wrap break-words">
              <span class="text-muted-foreground">23:14:08 </span>
              {current().logLine}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
