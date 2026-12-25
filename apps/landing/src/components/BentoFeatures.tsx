import {
  IconClock,
  IconCommand,
  IconFolder,
  IconHardDrive,
  IconServer,
  IconShield,
  IconSmartphone,
  IconSparkleMove,
  IconTag,
} from "./Icons"

interface BentoFeaturesProps {
  onOpenPalette: () => void
}

export function BentoFeatures(props: BentoFeaturesProps) {
  return (
    <section id="features" class="scroll-mt-24 py-20 sm:py-28">
      <div class="max-w-6xl mx-auto px-5 sm:px-8">
        <div class="max-w-2xl mb-12">
          <div class="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-primary font-semibold mb-3">
            <span>What&apos;s in the box</span>
          </div>
          <h2 class="text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-foreground leading-[1.12]">
            Everything rqbit does fast,{" "}
            <span class="font-serif italic font-normal text-[1.14em] text-coral">
              with the creature comforts you actually miss.
            </span>
          </h2>
          <p class="mt-4 text-[15px] leading-relaxed text-muted-foreground">
            Built for people who keep a quiet Mac mini or Linux box humming in the corner — with
            external drives, tidy folders, and a UI that stays out of your way.
          </p>
        </div>

        {/* Asymmetric Bento Grid */}
        <div class="grid grid-cols-1 md:grid-cols-6 gap-4">
          {/* Card 1: All-in-One Server (4 cols) */}
          <div class="md:col-span-4 rounded-2xl border border-border bg-surface p-6 shoal-card-shadow flex flex-col justify-between gap-6">
            <div>
              <div class="inline-flex items-center justify-center size-9 rounded-lg border border-border bg-background text-primary mb-4">
                <IconServer width={18} height={18} />
              </div>
              <h3 class="text-lg font-semibold tracking-[-0.02em] text-foreground">
                One command. Supervised engine + 24/7 automation.
              </h3>
              <p class="mt-2 text-sm text-muted-foreground leading-relaxed max-w-xl">
                Stop juggling separate processes. <code class="font-mono text-xs text-foreground px-1.5 py-0.5 rounded bg-muted">bun start</code> serves
                the Solid 2.0 UI, supervises an embedded <code class="font-mono text-xs text-foreground">rqbit</code> binary with
                automatic restart backoff and <code class="font-mono text-xs text-foreground">--fastresume</code>, and persists sessions in <code class="font-mono text-xs text-foreground">~/.shoal</code>.
              </p>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div class="rounded-xl border border-border bg-background p-3">
                <div class="flex items-center justify-between font-mono text-[11px] text-muted-foreground">
                  <span>Web UI</span>
                  <span class="text-up">● :3031</span>
                </div>
                <div class="mt-1.5 font-medium text-foreground">Solid 2.0 + PWA</div>
                <div class="mt-0.5 text-[11px] text-muted-foreground">Instant LAN &amp; mobile access</div>
              </div>
              <div class="rounded-xl border border-border bg-background p-3">
                <div class="flex items-center justify-between font-mono text-[11px] text-muted-foreground">
                  <span>Supervisor</span>
                  <span class="text-down">● :4240</span>
                </div>
                <div class="mt-1.5 font-medium text-foreground">Managed rqbit</div>
                <div class="mt-0.5 text-[11px] text-muted-foreground">Backoff restarts + fastresume</div>
              </div>
              <div class="rounded-xl border border-border bg-background p-3">
                <div class="flex items-center justify-between font-mono text-[11px] text-muted-foreground">
                  <span>Daemon</span>
                  <span class="text-move">● 24/7</span>
                </div>
                <div class="mt-1.5 font-medium text-foreground">Automation loop</div>
                <div class="mt-0.5 text-[11px] text-muted-foreground">Moves, tags &amp; seed limits</div>
              </div>
            </div>
          </div>

          {/* Card 2: External Drive Safety (2 cols) */}
          <div class="md:col-span-2 rounded-2xl border border-border bg-surface p-6 shoal-card-shadow flex flex-col justify-between gap-5">
            <div>
              <div class="inline-flex items-center justify-center size-9 rounded-lg border border-border bg-background text-coral mb-4">
                <IconHardDrive width={18} height={18} />
              </div>
              <h3 class="text-lg font-semibold tracking-[-0.02em] text-foreground">
                External drive guardrails
              </h3>
              <p class="mt-2 text-sm text-muted-foreground leading-relaxed">
                Unplug your USB SSD and Shoal notices immediately — pausing auto-moves to{" "}
                <code class="font-mono text-xs text-foreground">/Volumes/*</code> or{" "}
                <code class="font-mono text-xs text-foreground">/mnt/*</code> instead of silently filling your boot disk.
              </p>
            </div>

            <div class="rounded-xl border border-border bg-background p-3 space-y-2">
              <div class="flex items-center justify-between text-xs">
                <span class="font-mono text-foreground font-medium">/Volumes/WD_BLACK</span>
                <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-up/12 text-up border border-up/25">
                  <IconShield width={10} height={10} />
                  Mounted
                </span>
              </div>
              <div class="h-1.5 rounded-full bg-muted overflow-hidden">
                <div class="h-full w-[64%] rounded-full bg-down" />
              </div>
              <div class="flex justify-between font-mono text-[10.5px] text-muted-foreground tabular-nums">
                <span>2.58 TB used</span>
                <span>1.42 TB free</span>
              </div>
            </div>
          </div>

          {/* Card 3: Tags + Auto-Move (3 cols) */}
          <div class="md:col-span-3 rounded-2xl border border-border bg-surface p-6 shoal-card-shadow flex flex-col justify-between gap-5">
            <div>
              <div class="inline-flex items-center justify-center size-9 rounded-lg border border-border bg-background text-move mb-4">
                <IconTag width={18} height={18} />
              </div>
              <h3 class="text-lg font-semibold tracking-[-0.02em] text-foreground">
                Tags with regex matching &amp; auto-move
              </h3>
              <p class="mt-2 text-sm text-muted-foreground leading-relaxed">
                Color-coded tags map straight to destination folders. Drag rows onto tags, or let
                regex rules classify incoming torrents and relocate them safely on completion while
                preserving seeding metadata.
              </p>
            </div>

            <div class="rounded-xl border border-border bg-background p-3.5 font-mono text-xs space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="inline-flex items-center gap-1.5 text-foreground font-medium">
                  <span class="size-2 rounded-full bg-coral" />
                  Movies
                </span>
                <span class="text-[11px] px-2 py-0.5 rounded bg-muted text-muted-foreground">
                  /2160p|1080p|Remux/i
                </span>
              </div>
              <div class="flex items-center gap-2 text-[11px] text-muted-foreground">
                <IconSparkleMove width={13} height={13} class="text-move shrink-0" />
                <span class="truncate">~/Downloads</span>
                <span>→</span>
                <span class="text-foreground truncate">/Volumes/WD_BLACK/Movies</span>
              </div>
            </div>
          </div>

          {/* Card 4: Watch Folder (3 cols) */}
          <div class="md:col-span-3 rounded-2xl border border-border bg-surface p-6 shoal-card-shadow flex flex-col justify-between gap-5">
            <div>
              <div class="inline-flex items-center justify-center size-9 rounded-lg border border-border bg-background text-primary mb-4">
                <IconFolder width={18} height={18} />
              </div>
              <h3 class="text-lg font-semibold tracking-[-0.02em] text-foreground">
                Watch folder with tag subfolders
              </h3>
              <p class="mt-2 text-sm text-muted-foreground leading-relaxed">
                Drop <code class="font-mono text-xs text-foreground">.torrent</code> files into a
                watched folder — or tag-named subfolders — and Shoal imports, auto-tags, and
                archives them as <code class="font-mono text-xs text-foreground">.added</code> or cleans them up.
              </p>
            </div>

            <div class="rounded-xl border border-border bg-background p-3.5 font-mono text-[11.5px] space-y-1.5 text-muted-foreground">
              <div class="text-foreground">~/Watch/</div>
              <div class="pl-3 flex items-center justify-between">
                <span>├── movies/release.torrent.added</span>
                <span class="text-up text-[10px]">imported</span>
              </div>
              <div class="pl-3 flex items-center justify-between">
                <span>└── linux/ubuntu-arm64.torrent</span>
                <span class="text-down text-[10px]">auto-tag: Linux</span>
              </div>
            </div>
          </div>

          {/* Card 5: 24/7 Seed Limits (3 cols) */}
          <div class="md:col-span-3 rounded-2xl border border-border bg-surface p-6 shoal-card-shadow flex flex-col justify-between gap-5">
            <div>
              <div class="inline-flex items-center justify-center size-9 rounded-lg border border-border bg-background text-up mb-4">
                <IconClock width={18} height={18} />
              </div>
              <h3 class="text-lg font-semibold tracking-[-0.02em] text-foreground">
                Per-tag &amp; global seed limits
              </h3>
              <p class="mt-2 text-sm text-muted-foreground leading-relaxed">
                Set max ratio or max seed duration globally or per tag. Automatically pause or
                remove (keeping files intact) once limits hit — enforced server-side even when no
                browser is open.
              </p>
            </div>

            <div class="flex flex-wrap gap-2 font-mono text-[11px]">
              <span class="px-2.5 py-1 rounded-lg border border-border bg-background text-foreground">
                Ratio ≥ 2.00 → <span class="text-paused">Pause</span>
              </span>
              <span class="px-2.5 py-1 rounded-lg border border-border bg-background text-foreground">
                Seed time ≥ 7d → <span class="text-primary">Remove (keep files)</span>
              </span>
            </div>
          </div>

          {/* Card 6: ⌘K + Mobile PWA (3 cols) */}
          <div class="md:col-span-3 rounded-2xl border border-border bg-surface p-6 shoal-card-shadow flex flex-col justify-between gap-5">
            <div>
              <div class="flex items-center gap-2 mb-4">
                <span class="inline-flex items-center justify-center size-9 rounded-lg border border-border bg-background text-primary">
                  <IconCommand width={18} height={18} />
                </span>
                <span class="inline-flex items-center justify-center size-9 rounded-lg border border-border bg-background text-muted-foreground">
                  <IconSmartphone width={17} height={17} />
                </span>
              </div>
              <h3 class="text-lg font-semibold tracking-[-0.02em] text-foreground">
                Keyboard-first on desktop, installable PWA on phone
              </h3>
              <p class="mt-2 text-sm text-muted-foreground leading-relaxed">
                Hit <kbd class="font-mono text-[11px] px-1.5 py-0.5 rounded border border-border bg-background text-foreground">⌘K</kbd> to
                add torrents, jump to tags, or switch themes. Paste magnet links with{" "}
                <kbd class="font-mono text-[11px] px-1.5 py-0.5 rounded border border-border bg-background text-foreground">⌘V</kbd>,
                or install Shoal to your phone&apos;s home screen with its responsive drawer.
              </p>
            </div>

            <div class="flex items-center justify-between gap-3 pt-1">
              <div class="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                <kbd class="px-1.5 py-0.5 rounded border border-border bg-background text-foreground">/</kbd>
                <span>search</span>
                <span class="text-border">·</span>
                <kbd class="px-1.5 py-0.5 rounded border border-border bg-background text-foreground">a</kbd>
                <span>add</span>
                <span class="text-border">·</span>
                <kbd class="px-1.5 py-0.5 rounded border border-border bg-background text-foreground">⌘V</kbd>
                <span>magnet</span>
              </div>
              <button
                type="button"
                onClick={props.onOpenPalette}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-primary/35 bg-selected text-xs font-medium text-foreground cursor-pointer hover:border-primary transition"
              >
                <span>Try ⌘K</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
