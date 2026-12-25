import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import { Button } from "@ui-sdk/solid/button"
import { Dialog, DialogBackdrop, DialogClose, DialogContent } from "@ui-sdk/solid/dialog"
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/solid/field"
import { Input } from "@ui-sdk/solid/input"
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/solid/segmented-control"
import { Switch, SwitchThumb } from "@ui-sdk/solid/switch"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/solid/tabs"
import type { ShoalStore } from "../state/store"
import type { JSONLogLine } from "../types/rqbit"
import type { ConnectionMode } from "../types/shoal"
import { formatRelativeTime } from "../utils/format"
import { DialogHeader } from "./DialogHeader"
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

type SettingsTab = "downloads" | "engine" | "watch" | "connection" | "diagnostics"

const TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: "downloads", label: "Downloads" },
  { id: "engine", label: "Engine" },
  { id: "watch", label: "Watch Folder" },
  { id: "connection", label: "Connection" },
  { id: "diagnostics", label: "Logs" },
]

const MAX_LOG_LINES = 400

export function SettingsDialog(props: SettingsDialogProps) {
  const [activeTab, setActiveTab] = createSignal<SettingsTab>("downloads")
  const [mode, setMode] = createSignal<ConnectionMode>("live")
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
        setMode(s.mode)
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
        setActiveTab(props.store.connectionStatus() === "error" ? "connection" : "downloads")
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
      mode: props.store.settings().mode,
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
      mode: mode(),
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
        <DialogContent class="shoal-dialog-wide shoal-settings-dialog" initialFocus="content">
          <DialogHeader
            title="Settings"
            description="Where torrents are saved, how rqbit runs, and what it reports."
          />

          <Tabs
            class="shoal-settings-tabs"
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
              <form class="shoal-form-stack" onSubmit={handleSave}>
                <Field>
                  <FieldLabel>Source</FieldLabel>
                  <SegmentedControl
                    value={mode()}
                    onValueChange={(val) => {
                      if (val === "live" || val === "demo") setMode(val)
                    }}
                  >
                    <SegmentedControlIndicator />
                    <SegmentedControlItem value="live">rqbit</SegmentedControlItem>
                    <SegmentedControlItem value="demo">Demo</SegmentedControlItem>
                  </SegmentedControl>
                  <Show when={mode() === "live" && props.store.managedEngine()}>
                    <FieldDescription>
                      Shoal runs rqbit for you on this server, so there is nothing to set up here.
                    </FieldDescription>
                  </Show>
                  <Show when={mode() === "demo"}>
                    <FieldDescription>
                      Simulated torrents. Nothing is downloaded or moved.
                    </FieldDescription>
                  </Show>
                </Field>

                <Show when={mode() === "live"}>
                  <details
                    class="shoal-details"
                    open={serverDetailsOpen()}
                    onToggle={(e) => setServerDetailsOpen(e.currentTarget.open)}
                  >
                    <summary>
                      {props.store.managedEngine()
                        ? "Use a different rqbit server"
                        : "rqbit server"}
                    </summary>
                    <div class="shoal-form-stack">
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
                      <div class="shoal-field-pair">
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
                      <div class="shoal-inline-switch">
                        <div class="shoal-inline-switch-text">
                          <span class="shoal-inline-switch-title">Connect through Shoal</span>
                          <span class="shoal-inline-switch-desc">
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
                </Show>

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

                <div class="shoal-dialog-footer" data-sticky>
                  <DialogClose>Cancel</DialogClose>
                  <Button type="submit" data-variant="solid">
                    Save
                  </Button>
                </div>
              </form>
            </TabsPanel>

            <TabsPanel value="engine" class="shoal-settings-panel-padded">
              <EngineSettingsSection
                active={props.store.settingsOpen() && activeTab() === "engine"}
                onEditDownloadFolder={() => setActiveTab("downloads")}
                store={props.store}
                onEngineUpdated={() => void props.store.refreshNow()}
              />
            </TabsPanel>

            <TabsPanel value="diagnostics" class="shoal-settings-panel-padded">
              <div class="shoal-form-stack">
                <Show
                  when={props.store.dhtStats()}
                  fallback={
                    <div class="shoal-stat-card">
                      <span class="shoal-stat-label">DHT</span>
                      <span style={{ color: "var(--ui-muted-foreground)", "font-size": "0.75rem" }}>
                        Not available. DHT may be turned off in rqbit.
                      </span>
                    </div>
                  }
                >
                  {(dht) => (
                    <div class="shoal-kv-grid">
                      <div class="shoal-stat-card">
                        <span class="shoal-stat-label">DHT nodes</span>
                        <span class="shoal-stat-value">
                          {dht().routing_table_size ??
                            (dht().routing_table_size_v4 ?? 0) + (dht().routing_table_size_v6 ?? 0)}
                        </span>
                      </div>
                      <div class="shoal-stat-card">
                        <span class="shoal-stat-label">Peers seen / pending</span>
                        <span class="shoal-stat-value">
                          {dht().seen_peers ?? "—"} / {dht().outstanding_requests ?? 0}
                        </span>
                      </div>
                    </div>
                  )}
                </Show>

                <div class="shoal-form-row">
                  <Input
                    style={{ flex: 1 }}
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
                  {(err) => (
                    <div style={{ color: "var(--ui-destructive)", "font-size": "0.75rem" }}>
                      {err()}
                    </div>
                  )}
                </Show>

                <div class="shoal-log-stream" role="log" aria-live="off">
                  <Show
                    when={filteredLogs().length > 0}
                    fallback={
                      <div
                        style={{
                          padding: "1rem",
                          color: "var(--ui-muted-foreground)",
                          "text-align": "center",
                        }}
                      >
                        Waiting for log lines…
                      </div>
                    }
                  >
                    <For each={filteredLogs()}>
                      {(entry) => (
                        <div class="shoal-log-line">
                          <span
                            class="shoal-log-level"
                            data-level={entry.parsed.level?.toUpperCase()}
                          >
                            {entry.parsed.level || "INFO"}
                          </span>
                          <span class="shoal-log-target">{entry.parsed.target}</span>
                          <span class="shoal-log-msg">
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
              <form class="shoal-form-stack" onSubmit={handleSaveWatch}>
                <div class="shoal-inline-switch">
                  <div class="shoal-inline-switch-text">
                    <span class="shoal-inline-switch-title">Watch folder</span>
                    <span class="shoal-inline-switch-desc">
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
                  <div class="shoal-folder-row">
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

                <div class="shoal-inline-switch">
                  <div class="shoal-inline-switch-text">
                    <span class="shoal-inline-switch-title">Tag by subfolder</span>
                    <span class="shoal-inline-switch-desc">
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

                <div class="shoal-inline-switch">
                  <div class="shoal-inline-switch-text">
                    <span class="shoal-inline-switch-title">Delete after add</span>
                    <span class="shoal-inline-switch-desc">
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

                <div class="shoal-form-stack" style={{ gap: "0.375rem" }}>
                  <span class="shoal-section-title">Recent imports</span>
                  <Show
                    when={(props.store.watchStatus()?.recentImports.length ?? 0) > 0}
                    fallback={
                      <p
                        style={{
                          margin: 0,
                          color: "var(--ui-muted-foreground)",
                          "font-size": "0.75rem",
                        }}
                      >
                        No watch imports yet.
                      </p>
                    }
                  >
                    <div class="shoal-watch-list">
                      <For each={props.store.watchStatus()?.recentImports ?? []}>
                        {(item) => (
                          <div class="shoal-watch-item" data-status={item.status}>
                            <span class="shoal-watch-file" title={item.filename}>
                              {item.filename}
                            </span>
                            <span class="shoal-watch-meta">
                              <Show when={item.tagName}>
                                {(tag) => <span class="shoal-limit-chip">{tag()}</span>}
                              </Show>
                              <span class="mono">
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

                <div class="shoal-dialog-footer" data-sticky>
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
