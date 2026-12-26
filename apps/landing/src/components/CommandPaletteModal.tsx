import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import {
  IconArrowRight,
  IconClose,
  IconCopy,
  IconMoon,
  IconPlus,
  IconSearch,
  IconSun,
} from "./Icons"

type CommandGroup = "Actions" | "Navigate"

interface PaletteCommand {
  id: string
  label: string
  hint: string
  group: CommandGroup
  action: () => void
}

interface CommandPaletteModalProps {
  open: boolean
  onClose: () => void
  isDark: boolean
  onToggleTheme: () => void
  onAddDemoTorrent: () => void
  onCopyInstall: () => void
  onJump: (sectionId: string) => void
}

const GROUPS: CommandGroup[] = ["Actions", "Navigate"]

export function CommandPaletteModal(props: CommandPaletteModalProps) {
  const [query, setQuery] = createSignal("")
  const [highlight, setHighlight] = createSignal(0)
  let inputRef: HTMLInputElement | undefined
  let closeBtnRef: HTMLButtonElement | undefined
  let dialogRef: HTMLDivElement | undefined

  const commands = createMemo<PaletteCommand[]>(() => [
    {
      id: "add-demo",
      label: "Drop a demo .torrent into the live preview",
      hint: "Live demo",
      group: "Actions",
      action: () => {
        props.onJump("demo")
        props.onAddDemoTorrent()
      },
    },
    {
      id: "copy-install",
      label: "Copy quick start command (bun install && bun start)",
      hint: "Clipboard",
      group: "Actions",
      action: () => props.onCopyInstall(),
    },
    {
      id: "toggle-theme",
      label: props.isDark ? "Switch to Light theme" : "Switch to Dark theme",
      hint: "Appearance",
      group: "Actions",
      action: () => props.onToggleTheme(),
    },
    {
      id: "nav-demo",
      label: "Jump to Interactive UI Preview",
      hint: "#demo",
      group: "Navigate",
      action: () => props.onJump("demo"),
    },
    {
      id: "nav-features",
      label: "Jump to Features & Architecture",
      hint: "#features",
      group: "Navigate",
      action: () => props.onJump("features"),
    },
    {
      id: "nav-automation",
      label: "Jump to 24/7 Automation Pipeline",
      hint: "#automation",
      group: "Navigate",
      action: () => props.onJump("automation"),
    },
    {
      id: "nav-setup",
      label: "Jump to Mac mini & CLI Setup",
      hint: "#setup",
      group: "Navigate",
      action: () => props.onJump("setup"),
    },
    {
      id: "nav-ethos",
      label: "Jump to Why Shoal (Open-Source Ethos)",
      hint: "#ethos",
      group: "Navigate",
      action: () => props.onJump("ethos"),
    },
  ])

  const filtered = createMemo(() => {
    const q = query().trim().toLowerCase()
    if (!q) return commands()
    return commands().filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.hint.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q)
    )
  })

  const groupedSections = createMemo(() => {
    const list = filtered()
    const indexMap = new Map<string, number>()
    list.forEach((cmd, idx) => indexMap.set(cmd.id, idx))

    return GROUPS.map((group) => ({
      group,
      items: list
        .filter((cmd) => cmd.group === group)
        .map((cmd) => ({ cmd, flatIndex: indexMap.get(cmd.id) ?? 0 })),
    })).filter((section) => section.items.length > 0)
  })

  const activeCommand = createMemo(() => filtered()[highlight()])

  // Manage focus restoration, body scroll lock, Escape, and Tab focus trap while open.
  createEffect(
    () => props.open,
    (isOpen) => {
      if (!isOpen) return

      const previousFocus = document.activeElement as HTMLElement | null
      const previousOverflow = document.body.style.overflow
      document.body.style.overflow = "hidden"

      setQuery("")
      setHighlight(0)
      const focusTimer = window.setTimeout(() => inputRef?.focus(), 0)

      const onWindowKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault()
          props.onClose()
          return
        }
        if (e.key === "Tab") {
          const focusables: HTMLElement[] = []
          if (inputRef) focusables.push(inputRef)
          if (closeBtnRef) focusables.push(closeBtnRef)
          if (focusables.length === 0) return
          const activeEl = document.activeElement
          const currentIdx = activeEl instanceof HTMLElement ? focusables.indexOf(activeEl) : -1
          e.preventDefault()
          const nextIdx = e.shiftKey
            ? (currentIdx <= 0 ? focusables.length - 1 : currentIdx - 1)
            : (currentIdx + 1) % focusables.length
          focusables[nextIdx]?.focus()
        }
      }

      window.addEventListener("keydown", onWindowKeyDown)

      return () => {
        window.clearTimeout(focusTimer)
        window.removeEventListener("keydown", onWindowKeyDown)
        document.body.style.overflow = previousOverflow
        previousFocus?.focus?.()
      }
    }
  )

  // Keep highlighted option scrolled into view during arrow-key navigation.
  createEffect(
    () => activeCommand()?.id,
    (id) => {
      if (!id || !dialogRef) return
      dialogRef.querySelector(`#shoal-cmd-opt-${id}`)?.scrollIntoView({ block: "nearest" })
    }
  )

  function run(cmd: PaletteCommand) {
    props.onClose()
    cmd.action()
  }

  function handleInputKeyDown(e: KeyboardEvent) {
    const list = filtered()
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setHighlight((h) => (list.length ? (h + 1) % list.length : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setHighlight((h) => (list.length ? (h - 1 + list.length) % list.length : 0))
    } else if (e.key === "Enter" && list[highlight()]) {
      e.preventDefault()
      run(list[highlight()])
    }
  }

  return (
    <Show when={props.open}>
      <div
        class="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-start justify-center pt-[14dvh] px-4"
        onClick={() => props.onClose()}
      >
        <div
          ref={(el) => (dialogRef = el)}
          role="dialog"
          aria-modal="true"
          aria-label="Shoal command palette"
          onClick={(e) => e.stopPropagation()}
          class="w-full max-w-lg rounded-2xl border border-border bg-surface shoal-window-shadow overflow-hidden"
        >
          <div class="flex items-center gap-2.5 px-4 h-12 border-b border-border">
            <IconSearch width={15} height={15} class="text-muted-foreground shrink-0" />
            <input
              ref={(el) => (inputRef = el)}
              type="text"
              role="combobox"
              aria-label="Search commands"
              aria-autocomplete="list"
              aria-expanded="true"
              aria-controls="shoal-cmd-listbox"
              aria-activedescendant={
                activeCommand() ? `shoal-cmd-opt-${activeCommand()!.id}` : undefined
              }
              value={query()}
              onInput={(e) => {
                setQuery(e.currentTarget.value)
                setHighlight(0)
              }}
              onKeyDown={handleInputKeyDown}
              placeholder="Type a command or jump to a section..."
              class="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none"
            />
            <button
              ref={(el) => (closeBtnRef = el)}
              type="button"
              onClick={() => props.onClose()}
              aria-label="Close command palette"
              class="size-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-hover hover:text-foreground cursor-pointer"
            >
              <IconClose width={14} height={14} />
            </button>
          </div>

          <div
            id="shoal-cmd-listbox"
            role="listbox"
            aria-label="Available commands"
            class="p-2 max-h-80 overflow-y-auto space-y-2"
          >
            <Show
              when={groupedSections().length > 0}
              fallback={
                <div class="py-8 text-center text-xs text-muted-foreground">
                  No matching commands.
                </div>
              }
            >
              <For each={groupedSections()}>
                {(section) => (
                  <div role="group" aria-label={section.group}>
                    <div class="px-3 pt-1 pb-1 text-[10px] font-mono font-semibold uppercase tracking-wider text-muted-foreground">
                      {section.group}
                    </div>
                    <For each={section.items}>
                      {({ cmd, flatIndex }) => {
                        const isActive = () => highlight() === flatIndex
                        return (
                          <button
                            id={`shoal-cmd-opt-${cmd.id}`}
                            type="button"
                            role="option"
                            tabindex={-1}
                            aria-selected={isActive() ? "true" : "false"}
                            onMouseEnter={() => setHighlight(flatIndex)}
                            onClick={() => run(cmd)}
                            class={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left text-xs transition cursor-pointer ${
                              isActive()
                                ? "bg-selected text-foreground shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--ui-primary)_35%,var(--ui-border))]"
                                : "text-foreground/85 hover:bg-hover"
                            }`}
                          >
                            <span class="flex items-center gap-2.5 min-w-0">
                              <span class="text-primary shrink-0">
                                {cmd.id === "add-demo" ? (
                                  <IconPlus width={14} height={14} />
                                ) : cmd.id === "copy-install" ? (
                                  <IconCopy width={14} height={14} />
                                ) : cmd.id === "toggle-theme" ? (
                                  props.isDark ? (
                                    <IconSun width={14} height={14} />
                                  ) : (
                                    <IconMoon width={14} height={14} />
                                  )
                                ) : (
                                  <IconArrowRight width={14} height={14} />
                                )}
                              </span>
                              <span class="font-medium truncate">{cmd.label}</span>
                            </span>
                            <span class="font-mono text-[10.5px] text-muted-foreground shrink-0">
                              {cmd.hint}
                            </span>
                          </button>
                        )
                      }}
                    </For>
                  </div>
                )}
              </For>
            </Show>
          </div>

          <div class="px-4 py-2 border-t border-border bg-sidebar flex items-center justify-between text-[11px] font-mono text-muted-foreground">
            <span>↑↓ navigate · ↵ select · Tab close</span>
            <span>ESC close</span>
          </div>
        </div>
      </div>
    </Show>
  )
}
