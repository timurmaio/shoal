import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
import { Dialog, DialogBackdrop, DialogClose, DialogContent } from "@ui-sdk/solid/dialog"
import { Field, FieldLabel } from "@ui-sdk/solid/field"
import { Input } from "@ui-sdk/solid/input"
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/solid/segmented-control"
import { Switch, SwitchThumb } from "@ui-sdk/solid/switch"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/solid/tabs"
import { DialogHeader } from "../../../shared/components/DialogHeader"
import type { JSONLogLine } from "../../../shared/types/rqbit"
import type { SettingsTab } from "../../../shared/types/shoal"
import { formatRelativeTime } from "../../../shared/utils/format"
import type { ShoalStore } from "../../../state/store"
import { DownloadSettingsSection } from "./DownloadSettingsSection"
import { EngineSettingsSection } from "./EngineSettingsSection"
import { FolderPickerDialog } from "./FolderPickerDialog"

interface SettingsDialogProps {
  store: ShoalStore
}

interface LogEntry {
  id: number
  raw: string
  parsed: JSONLogLine
}

const TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: "downloads", label: "Downloads" },
  { id: "engine", label: "Engine" },
  { id: "watch", label: "Watch Folder" },
  { id: "connection", label: "Connection" },
  { id: "diagnostics", label: "Logs" },
]

const MAX_LOG_LINES = 400

const INLINE_SWITCH_CLASS =
  "flex items-center justify-between gap-3 px-3 py-2.5 border border-border rounded-ui bg-surface [&>[data-slot=switch]]:shrink-0"
const STICKY_FOOTER_CLASS =
  "sticky bottom-0 z-[1] -mx-6 mt-auto px-6 py-3 border-t border-border bg-background flex items-center justify-end gap-2 max-[640px]:flex-wrap max-[640px]:[&>[data-slot=button]]:flex-auto max-[640px]:[&>[data-slot=dialog-close]]:flex-auto max-[640px]:[&_[data-slot=button]]:h-11 max-[640px]:[&_[data-slot=dialog-close]]:h-11"

export function SettingsDialog(props: SettingsDialogProps) {
  const [activeTab, setActiveTab] = createSignal<SettingsTab>("downloads")
  const [rqbitUrl, setRqbitUrl] = createSignal("")
  const [authUsername, setAuthUsername] = createSignal("")
  const [authPassword, setAuthPassword] = createSignal("")
  const [serverDetailsOpen, setServerDetailsOpen] = createSignal(false)
  const [useProxy, setUseProxy] = createSignal(true)
  const [pollIntervalMs, setPollIntervalMs] = createSignal("1500")

  const [watchEnabled, setWatchEnabled] = createSignal(false)
  const [watchFolder, setWatchFolder] = createSignal("")
  const [watchPoll, setWatchPoll] = createSignal("30")
  const [watchTagBySubfolder, setWatchTagBySubfolder] = createSignal(false)
  const [watchDeleteAfterAdd, setWatchDeleteAfterAdd] = createSignal(false)
  const [watchDirty, setWatchDirty] = createSignal(false)
  const [watchSaving, setWatchSaving] = createSignal(false)
  const [watchScanning, setWatchScanning] = createSignal(false)
  const [watchPickerOpen, setWatchPickerOpen] = createSignal(false)

  // Diagnostics & Logs state
  const [logLines, setLogLines] = createSignal<LogEntry[]>([])
  const [logFilter, setLogFilter] = createSignal("")
  const [logError, setLogError] = createSignal<string | null>(null)
  const [logsPaused, setLogsPaused] = createSignal(false)
  let nextLogId = 1

  createEffect(
    () => props.store.settingsOpen(),
    (open) => {
      if (open) {
        const s = props.store.settings()
        setRqbitUrl(s.rqbitUrl)
        setAuthUsername(s.authUsername)
        setAuthPassword(s.authPassword)
        // With the built-in engine there is nothing to fill in, so the server
        // address stays folded away unless something about it needs attention.
        setServerDetailsOpen(
          !props.store.managedEngine() ||
            Boolean(s.authUsername.trim() || s.authPassword) ||
            props.store.connectionStatus() === "error"
        )
        setUseProxy(s.useProxy)
        setPollIntervalMs(String(s.pollIntervalMs))
        const requestedTab = props.store.settingsInitialTab()
        setActiveTab(
          requestedTab ?? (props.store.connectionStatus() === "error" ? "connection" : "downloads")
        )
        if (requestedTab !== null) {
          props.store.setSettingsInitialTab(null)
        }
        setWatchDirty(false)
        const watch = props.store.watchStatus()
        if (watch) applyWatchForm(watch.config)
      }
    }
  )

  function applyWatchForm(config: {
    enabled: boolean
    folder: string
    pollSeconds: number
    tagBySubfolder: boolean
    deleteAfterAdd: boolean
  }) {
    setWatchEnabled(config.enabled)
    setWatchFolder(config.folder)
    const poll = config.pollSeconds
    setWatchPoll(poll === 10 || poll === 30 || poll === 60 ? String(poll) : "30")
    setWatchTagBySubfolder(config.tagBySubfolder)
    setWatchDeleteAfterAdd(config.deleteAfterAdd)
  }

  createEffect(
    () => ({ open: props.store.settingsOpen(), tab: activeTab() }),
    ({ open, tab }) => {
      if (!open || tab !== "watch") return
      void props.store.refreshWatchStatus()
    }
  )

  createEffect(
    () => props.store.watchStatus(),
    (status) => {
      if (!status || watchDirty() || !props.store.settingsOpen()) return
      applyWatchForm(status.config)
    }
  )

  // Connect to /stream_logs and /dht/stats only while Diagnostics tab is open
  createEffect(
    () => ({
      open: props.store.settingsOpen(),
      tab: activeTab(),
    }),
    ({ open, tab }) => {
      if (!open || tab !== "diagnostics") return
      void props.store.refreshDhtStats()
      const dhtTimer = window.setInterval(() => {
        void props.store.refreshDhtStats()
      }, 4000)

      const stopStream = props.store.streamLogs(
        (parsed, raw) => {
          if (logsPaused()) return
          const entry: LogEntry = { id: nextLogId++, raw, parsed }
          setLogLines((prev) => [entry, ...prev.slice(0, MAX_LOG_LINES - 1)])
        },
        (err) => setLogError(err)
      )

      return () => {
        window.clearInterval(dhtTimer)
        stopStream()
      }
    }
  )

  const filteredLogs = createMemo(() => {
    const q = logFilter().trim()
    if (!q) return logLines()
    try {
      const re = new RegExp(q, "i")
      return logLines().filter((l) => re.test(l.raw))
    } catch {
      const lower = q.toLowerCase()
      return logLines().filter((l) => l.raw.toLowerCase().includes(lower))
    }
  })

  function handleSave(e: Event) {
    e.preventDefault()
    const poll = Math.max(500, Number.parseInt(pollIntervalMs(), 10) || 1500)
    props.store.updateSettings({
      rqbitUrl: rqbitUrl().trim() || "http://127.0.0.1:3030",
      authUsername: authUsername().trim(),
      authPassword: authPassword(),
      useProxy: useProxy(),
      pollIntervalMs: poll,
    })
    props.store.setSettingsOpen(false)
    props.store.toaster("Connection settings saved")
    void props.store.refreshNow()
  }

  async function handleSaveWatch(e: Event) {
    e.preventDefault()
    setWatchSaving(true)
    try {
      await props.store.updateWatchConfig({
        enabled: watchEnabled(),
        folder: watchFolder().trim(),
        pollSeconds: Number(watchPoll()) || 30,
        tagBySubfolder: watchTagBySubfolder(),
        deleteAfterAdd: watchDeleteAfterAdd(),
      })
      setWatchDirty(false)
      props.store.toaster("Watch settings saved")
    } catch (err) {
      props.store.toaster("Could not save watch settings", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setWatchSaving(false)
    }
  }

  async function handleScanWatch() {
    setWatchScanning(true)
    try {
      const result = await props.store.scanWatchFolder()
      const count = result.importedCount
      props.store.toaster("Watch folder scanned", {
        description: count === 1 ? "1 torrent imported" : `${count} torrents imported`,
      })
    } catch (err) {
      props.store.toaster("Watch scan failed", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setWatchScanning(false)
    }
  }

  return (
    <>
      <Dialog
        open={props.store.settingsOpen()}
        onOpenChange={(open) => props.store.setSettingsOpen(open)}
      >
        <DialogBackdrop />
        {/* Settings keeps one size on every tab so switching tabs never shifts the dialog. */}
        <DialogContent
          class="w-[min(36rem,calc(100%-2rem))] h-[min(40rem,calc(100dvh-2rem))] max-[860px]:h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-1rem)] gap-3 p-0 overflow-hidden"
          initialFocus="content"
        >
          <DialogHeader
            class="px-6 pt-5"
            title="Settings"
            description="Where torrents are saved, how rqbit runs, and what it reports."
          />

          <Tabs
            class="flex-1 min-h-0 [&>[data-slot=tabs-list]]:shrink-0 [&>[data-slot=tabs-list]]:px-3 [&>[data-slot=tabs-panel]:not([hidden])]:flex-1 [&>[data-slot=tabs-panel]:not([hidden])]:min-h-0 [&>[data-slot=tabs-panel]:not([hidden])]:px-6 [&>[data-slot=tabs-panel]:not([hidden])]:pt-[1.125rem] [&>[data-slot=tabs-panel]:not([hidden])]:pb-0 [&>[data-slot=tabs-panel]:not([hidden])]:overflow-y-auto [&>[data-slot=tabs-panel]:not([hidden])]:overscroll-contain [&>[data-slot=tabs-panel]>form]:min-h-full"
            value={activeTab()}
            onValueChange={(val) => {
              const next = TABS.find((tab) => tab.id === val)
              if (next) setActiveTab(next.id)
            }}
          >
            <TabsList aria-label="Settings sections">
              <For each={TABS}>{(tab) => <TabsTab value={tab.id}>{tab.label}</TabsTab>}</For>
            </TabsList>

            <TabsPanel value="downloads">
              <DownloadSettingsSection
                open={props.store.settingsOpen()}
                store={props.store}
                onSaved={() => props.store.setSettingsOpen(false)}
              />
            </TabsPanel>

            <TabsPanel value="connection">
              <form class="flex flex-col gap-3.5" onSubmit={handleSave}>
                <Show when={props.store.managedEngine()}>
                  <p class="m-0 px-3 py-2 rounded-ui bg-muted text-muted-foreground text-xs leading-[1.45]">
                    Shoal runs rqbit for you on this server, so there is nothing to set up here.
                  </p>
                </Show>

                <details
                  class="border border-border rounded-ui bg-surface"
                  open={serverDetailsOpen()}
                  onToggle={(e) => setServerDetailsOpen(e.currentTarget.open)}
                >
                  <summary class="px-3 py-2.5 rounded-ui text-[0.8125rem] font-medium cursor-pointer select-none">
                    {props.store.managedEngine()
                      ? "Use a different rqbit server"
                      : "rqbit server"}
                  </summary>
                  <div class="flex flex-col gap-3.5 px-3 pt-1 pb-3">
                    <Field>
                      <FieldLabel>Server URL</FieldLabel>
                      <Input
                        type="url"
                        spellcheck={false}
                        placeholder="http://127.0.0.1:3030"
                        value={rqbitUrl()}
                        onInput={(e) => setRqbitUrl(e.currentTarget.value)}
                      />
                    </Field>
                    <div class="grid grid-cols-2 gap-2.5">
                      <Field>
                        <FieldLabel>Username</FieldLabel>
                        <Input
                          autocomplete="username"
                          placeholder="Optional"
                          value={authUsername()}
                          onInput={(e) => setAuthUsername(e.currentTarget.value)}
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Password</FieldLabel>
                        <Input
                          type="password"
                          autocomplete="current-password"
                          placeholder="Optional"
                          value={authPassword()}
                          onInput={(e) => setAuthPassword(e.currentTarget.value)}
                        />
                      </Field>
                    </div>
                    <div class={INLINE_SWITCH_CLASS}>
                      <div class="flex flex-col gap-0.5 min-w-0 [overflow-wrap:anywhere]">
                        <span class="font-medium text-[0.8125rem]">Connect through Shoal</span>
                        <span class="text-xs text-muted-foreground">
                          {props.store.companionAvailable()
                            ? "Recommended. Turn off only if this browser should reach rqbit directly."
                            : "The Shoal server isn't responding, so this browser connects directly."}
                        </span>
                      </div>
                      <Switch
                        aria-label="Connect through Shoal"
                        checked={useProxy()}
                        onCheckedChange={setUseProxy}
                      >
                        <SwitchThumb />
                      </Switch>
                    </div>
                  </div>
                </details>

                <Field>
                  <FieldLabel>Refresh every</FieldLabel>
                  <SegmentedControl
                    value={pollIntervalMs()}
                    onValueChange={(val) => {
                      if (typeof val === "string") setPollIntervalMs(val)
                    }}
                  >
                    <SegmentedControlIndicator />
                    <SegmentedControlItem value="1000">1s</SegmentedControlItem>
                    <SegmentedControlItem value="1500">1.5s</SegmentedControlItem>
                    <SegmentedControlItem value="3000">3s</SegmentedControlItem>
                    <SegmentedControlItem value="5000">5s</SegmentedControlItem>
                  </SegmentedControl>
                </Field>

                <div class={STICKY_FOOTER_CLASS}>
                  <DialogClose>Cancel</DialogClose>
                  <Button type="submit" data-variant="solid">
                    Save
                  </Button>
                </div>
              </form>
            </TabsPanel>

            <TabsPanel value="engine" class="[&:not([hidden])]:pb-6!">
              <EngineSettingsSection
                active={props.store.settingsOpen() && activeTab() === "engine"}
                onEditDownloadFolder={() => setActiveTab("downloads")}
                store={props.store}
                onEngineUpdated={() => void props.store.refreshNow()}
              />
            </TabsPanel>

            <TabsPanel value="diagnostics" class="[&:not([hidden])]:pb-6!">
              <div class="flex flex-col gap-3.5">
                <Show
                  when={props.store.dhtStats()}
                  fallback={
                    <div class="px-3 py-2.5 rounded-ui border border-border bg-surface flex flex-col gap-0.5">
                      <span class="text-[0.6875rem] text-muted-foreground">DHT</span>
                      <span class="text-muted-foreground text-xs">
                        Not available. DHT may be turned off in rqbit.
                      </span>
                    </div>
                  }
                >
                  {(dht) => (
                    <div class="grid grid-cols-2 gap-2.5">
                      <div class="px-3 py-2.5 rounded-ui border border-border bg-surface flex flex-col gap-0.5">
                        <span class="text-[0.6875rem] text-muted-foreground">DHT nodes</span>
                        <span class="font-mono text-sm font-semibold tabular-nums truncate">
                          {dht().routing_table_size ??
                            (dht().routing_table_size_v4 ?? 0) + (dht().routing_table_size_v6 ?? 0)}
                        </span>
                      </div>
                      <div class="px-3 py-2.5 rounded-ui border border-border bg-surface flex flex-col gap-0.5">
                        <span class="text-[0.6875rem] text-muted-foreground">
                          Peers seen / pending
                        </span>
                        <span class="font-mono text-sm font-semibold tabular-nums truncate">
                          {dht().seen_peers ?? "—"} / {dht().outstanding_requests ?? 0}
                        </span>
                      </div>
                    </div>
                  )}
                </Show>

                <div class="flex items-center justify-between gap-3">
                  <Input
                    class="flex-1"
                    aria-label="Filter logs by regex"
                    placeholder="Filter logs…"
                    value={logFilter()}
                    onInput={(e) => setLogFilter(e.currentTarget.value)}
                  />
                  <Button type="button" onClick={() => setLogsPaused((p) => !p)}>
                    {logsPaused() ? "Resume" : "Pause"}
                  </Button>
                  <Button type="button" onClick={() => setLogLines([])}>
                    Clear
                  </Button>
                </div>

                <Show when={logError()}>
                  {(err) => <div class="text-destructive text-xs">{err()}</div>}
                </Show>

                <div
                  class="h-80 overflow-y-auto border border-border rounded-ui bg-sidebar font-mono text-[0.6875rem] leading-normal"
                  role="log"
                  aria-live="off"
                >
                  <Show
                    when={filteredLogs().length > 0}
                    fallback={
                      <div class="p-4 text-muted-foreground text-center">
                        Waiting for log lines…
                      </div>
                    }
                  >
                    <For each={filteredLogs()}>
                      {(entry) => (
                        <div class="grid grid-cols-[3.5rem_9.5rem_minmax(0,1fr)] max-[640px]:grid-cols-[3.25rem_minmax(0,1fr)] gap-2 px-2 py-1 border-b border-[color-mix(in_oklab,var(--ui-border)_55%,transparent)]">
                          <span
                            class="font-semibold text-down data-[level=WARN]:text-paused data-[level=ERROR]:text-destructive data-[level=DEBUG]:text-muted-foreground"
                            data-level={entry.parsed.level?.toUpperCase()}
                          >
                            {entry.parsed.level || "INFO"}
                          </span>
                          <span class="text-muted-foreground truncate max-[640px]:hidden">
                            {entry.parsed.target}
                          </span>
                          <span class="[overflow-wrap:anywhere]">
                            {String(entry.parsed.fields?.message ?? entry.raw)}
                          </span>
                        </div>
                      )}
                    </For>
                  </Show>
                </div>
              </div>
            </TabsPanel>

            <TabsPanel value="watch">
              <form class="flex flex-col gap-3.5" onSubmit={handleSaveWatch}>
                <div class={INLINE_SWITCH_CLASS}>
                  <div class="flex flex-col gap-0.5 min-w-0 [overflow-wrap:anywhere]">
                    <span class="font-medium text-[0.8125rem]">Watch folder</span>
                    <span class="text-xs text-muted-foreground">
                      Add new <code>.torrent</code> files that appear in this folder.
                    </span>
                  </div>
                  <Switch
                    aria-label="Enable watch folder"
                    checked={watchEnabled()}
                    onCheckedChange={(checked) => {
                      setWatchEnabled(checked)
                      setWatchDirty(true)
                    }}
                  >
                    <SwitchThumb />
                  </Switch>
                </div>

                <Field>
                  <FieldLabel>Folder</FieldLabel>
                  <div class="flex items-center gap-2 [&_[data-slot=input]]:flex-1 [&_[data-slot=input]]:min-w-0 max-[640px]:[&_[data-slot=input]]:h-11 max-[640px]:[&_[data-slot=button]]:h-11">
                    <Input
                      spellcheck={false}
                      placeholder="/path/to/watch"
                      value={watchFolder()}
                      onInput={(e) => {
                        setWatchFolder(e.currentTarget.value)
                        setWatchDirty(true)
                      }}
                    />
                    <Button type="button" onClick={() => setWatchPickerOpen(true)}>
                      Browse…
                    </Button>
                  </div>
                </Field>

                <Field>
                  <FieldLabel>Check every</FieldLabel>
                  <SegmentedControl
                    value={watchPoll()}
                    onValueChange={(val) => {
                      if (val === "10" || val === "30" || val === "60") {
                        setWatchPoll(val)
                        setWatchDirty(true)
                      }
                    }}
                  >
                    <SegmentedControlIndicator />
                    <SegmentedControlItem value="10">10s</SegmentedControlItem>
                    <SegmentedControlItem value="30">30s</SegmentedControlItem>
                    <SegmentedControlItem value="60">60s</SegmentedControlItem>
                  </SegmentedControl>
                </Field>

                <div class={INLINE_SWITCH_CLASS}>
                  <div class="flex flex-col gap-0.5 min-w-0 [overflow-wrap:anywhere]">
                    <span class="font-medium text-[0.8125rem]">Tag by subfolder</span>
                    <span class="text-xs text-muted-foreground">
                      Use the subfolder name as the tag when a torrent is imported.
                    </span>
                  </div>
                  <Switch
                    aria-label="Tag by subfolder"
                    checked={watchTagBySubfolder()}
                    onCheckedChange={(checked) => {
                      setWatchTagBySubfolder(checked)
                      setWatchDirty(true)
                    }}
                  >
                    <SwitchThumb />
                  </Switch>
                </div>

                <div class={INLINE_SWITCH_CLASS}>
                  <div class="flex flex-col gap-0.5 min-w-0 [overflow-wrap:anywhere]">
                    <span class="font-medium text-[0.8125rem]">Delete after add</span>
                    <span class="text-xs text-muted-foreground">
                      Remove the <code>.torrent</code> file from the watch folder once it is added.
                    </span>
                  </div>
                  <Switch
                    aria-label="Delete torrent file after add"
                    checked={watchDeleteAfterAdd()}
                    onCheckedChange={(checked) => {
                      setWatchDeleteAfterAdd(checked)
                      setWatchDirty(true)
                    }}
                  >
                    <SwitchThumb />
                  </Switch>
                </div>

                <div class="flex flex-col gap-1.5">
                  <span class="text-[0.8125rem] font-semibold">Recent imports</span>
                  <Show
                    when={(props.store.watchStatus()?.recentImports.length ?? 0) > 0}
                    fallback={
                      <p class="m-0 text-muted-foreground text-xs">No watch imports yet.</p>
                    }
                  >
                    <div class="flex flex-col gap-1.5 max-h-48 overflow-auto">
                      <For each={props.store.watchStatus()?.recentImports ?? []}>
                        {(item) => (
                          <div
                            class="shrink-0 flex flex-col gap-[0.2rem] px-2.5 py-2 border border-border rounded-ui bg-surface data-[status=error]:border-[color-mix(in_oklab,var(--ui-destructive)_45%,var(--ui-border))]"
                            data-status={item.status}
                          >
                            <span class="truncate text-xs font-semibold" title={item.filename}>
                              {item.filename}
                            </span>
                            <span class="flex flex-wrap items-center gap-1.5 text-muted-foreground text-[0.6875rem]">
                              <Show when={item.tagName}>
                                {(tag) => (
                                  <span class="inline-flex items-center px-[0.4rem] py-[0.0625rem] rounded-ui font-mono text-[0.6875rem] text-muted-foreground bg-muted border border-border whitespace-nowrap shrink-0 max-w-40 truncate">
                                    {tag()}
                                  </span>
                                )}
                              </Show>
                              <span class="font-mono tabular-nums">
                                {formatRelativeTime(Date.parse(item.addedAt))}
                              </span>
                              <Show when={item.status === "error"}>
                                <span>{item.message || "Error"}</span>
                              </Show>
                            </span>
                          </div>
                        )}
                      </For>
                    </div>
                  </Show>
                </div>

                <div class={STICKY_FOOTER_CLASS}>
                  <Button
                    type="button"
                    disabled={watchScanning()}
                    onClick={() => void handleScanWatch()}
                  >
                    {watchScanning() ? "Scanning…" : "Scan Now"}
                  </Button>
                  <Button type="submit" data-variant="solid" disabled={watchSaving()}>
                    {watchSaving() ? "Saving…" : "Save"}
                  </Button>
                </div>
              </form>
            </TabsPanel>
          </Tabs>
        </DialogContent>
      </Dialog>
      <FolderPickerDialog
        open={watchPickerOpen()}
        onOpenChange={setWatchPickerOpen}
        initialPath={watchFolder() || props.store.settings().defaultDownloadFolder}
        title="Choose watch folder"
        onSelect={(path) => {
          setWatchFolder(path)
          setWatchDirty(true)
        }}
        fetchFolders={(path) => props.store.listFolders(path)}
        createFolder={(parent, name) => props.store.createFolder(parent, name)}
      />
    </>
  )
}
