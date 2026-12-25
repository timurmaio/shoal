import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
import type { JSX } from "@solidjs/web"
import { Button } from "@ui-sdk/solid/button"
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/solid/field"
import { Input } from "@ui-sdk/solid/input"
import { Switch, SwitchThumb } from "@ui-sdk/solid/switch"
import {
  fetchAutomationStatus,
  fetchEngineStatus,
  restartEngine,
  updateEngineConfig,
  type AutomationStatusResponse,
  type EngineState,
  type EngineStatusResponse,
  type NetworkInterfaceInfo,
} from "../api/engine-client"
import { formatRelativeTime } from "../../../shared/utils/format"
import type { ShoalStore } from "../../../state/store"

interface EngineSettingsSectionProps {
  active: boolean
  store: ShoalStore
  onEditDownloadFolder: () => void
  onEngineUpdated?: () => void
}

const STATE_META: Record<EngineState, { label: string; color: string }> = {
  running: { label: "Running", color: "var(--shoal-up)" },
  starting: { label: "Starting", color: "var(--shoal-down)" },
  external: { label: "External", color: "var(--shoal-move)" },
  "missing-binary": { label: "Missing binary", color: "var(--shoal-paused)" },
  error: { label: "Error", color: "var(--ui-destructive)" },
  stopped: { label: "Stopped", color: "var(--ui-muted-foreground)" },
}

function formatInterfaceLabel(iface: NetworkInterfaceInfo): string {
  if (iface.addresses.length > 0) {
    return `${iface.name} — ${iface.addresses.join(", ")}`
  }
  return iface.familySummary ? `${iface.name} (${iface.familySummary})` : iface.name
}

function formatIsoRelative(iso: string | null): string {
  if (!iso) return "Never"
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return "Unknown"
  return formatRelativeTime(parsed)
}

function StatusPill(props: { state: EngineState }) {
  const meta = () => STATE_META[props.state] ?? STATE_META.stopped
  return (
    <span
      style={{
        display: "inline-flex",
        "align-items": "center",
        gap: "0.375rem",
        padding: "0.1875rem 0.5625rem",
        "border-radius": "999px",
        border: `1px solid color-mix(in oklab, ${meta().color} 38%, var(--ui-border))`,
        background: `color-mix(in oklab, ${meta().color} 12%, var(--ui-background))`,
        color: "var(--ui-foreground)",
        "font-size": "0.6875rem",
        "font-weight": 600,
        "white-space": "nowrap",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: "0.4375rem",
          height: "0.4375rem",
          "border-radius": "50%",
          background: meta().color,
          "flex-shrink": 0,
        }}
      />
      {meta().label}
    </span>
  )
}

export function EngineSettingsSection(props: EngineSettingsSectionProps) {
  const [loading, setLoading] = createSignal(false)
  const [engine, setEngine] = createSignal<EngineStatusResponse | null>(null)
  const [automation, setAutomation] = createSignal<AutomationStatusResponse | null>(null)
  const [loadError, setLoadError] = createSignal<string | null>(null)

  const [bindDevice, setBindDevice] = createSignal("")
  const [listenPort, setListenPort] = createSignal("4240")
  const [fastresume, setFastresume] = createSignal(true)
  const [upnpEnabled, setUpnpEnabled] = createSignal(true)
  const [ipv4Only, setIpv4Only] = createSignal(false)

  const [saving, setSaving] = createSignal(false)
  const [restarting, setRestarting] = createSignal(false)

  let loadGeneration = 0

  function applyConfig(status: EngineStatusResponse) {
    setBindDevice(status.config.bindDevice)
    setListenPort(String(status.config.rqbitListenPort))
    setFastresume(status.config.fastresume)
    setUpnpEnabled(!status.config.disableUpnp)
    setIpv4Only(status.config.ipv4Only)
  }

  async function loadAll() {
    const generation = ++loadGeneration
    setLoading(true)
    setLoadError(null)
    try {
      const [engineRes, automationRes] = await Promise.all([
        fetchEngineStatus(),
        fetchAutomationStatus().catch(() => null),
      ])
      if (generation !== loadGeneration) return
      setEngine(engineRes)
      setAutomation(automationRes)
      if (engineRes) applyConfig(engineRes)
    } catch (err) {
      if (generation !== loadGeneration) return
      setLoadError(err instanceof Error ? err.message : String(err))
    } finally {
      if (generation === loadGeneration) setLoading(false)
    }
  }

  createEffect(
    () => props.active,
    (active) => {
      if (!active) return
      void loadAll()
      return () => {
        loadGeneration += 1
      }
    }
  )

  const missingConfiguredDevice = createMemo(() => {
    const current = bindDevice().trim()
    if (!current) return false
    const list = engine()?.interfaces ?? []
    return !list.some((iface) => iface.name === current)
  })

  const recentActions = createMemo(() => (automation()?.recentActions ?? []).slice(0, 5))

  async function handleRestart() {
    setRestarting(true)
    try {
      const next = await restartEngine()
      setEngine(next)
      applyConfig(next)
      props.store.toaster("Engine restarted", {
        description: next.pid ? `rqbit running (PID ${next.pid})` : `State: ${next.state}`,
      })
      props.onEngineUpdated?.()
    } catch (err) {
      props.store.toaster("Could not restart engine", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setRestarting(false)
    }
  }

  async function handleSave(e: Event) {
    e.preventDefault()
    const port = Number.parseInt(listenPort().trim(), 10)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      props.store.toaster("Invalid listen port", {
        type: "error",
        description: "Enter a TCP/UDP port between 1 and 65535.",
      })
      return
    }

    setSaving(true)
    try {
      const next = await updateEngineConfig({
        bindDevice: bindDevice().trim(),
        rqbitListenPort: port,
        fastresume: fastresume(),
        disableUpnp: !upnpEnabled(),
        ipv4Only: ipv4Only(),
      })
      setEngine(next)
      applyConfig(next)
      props.store.toaster("Engine configuration saved", {
        description: next.managed
          ? "rqbit restarted with the updated settings."
          : "Configuration updated.",
      })
      props.onEngineUpdated?.()
    } catch (err) {
      props.store.toaster("Could not save engine settings", {
        type: "error",
        description: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div class="shoal-form-stack">
        <Show
          when={!loading() || engine()}
          fallback={
            <div class="shoal-stat-card" style={{ padding: "1rem" }}>
              <span style={{ color: "var(--ui-muted-foreground)", "font-size": "0.75rem" }}>
                Loading engine status…
              </span>
            </div>
          }
        >
          <Show when={loadError()}>
            {(err) => (
              <div class="shoal-space-warning" role="alert">
                {err()}
              </div>
            )}
          </Show>

          <Show
            when={engine()}
            fallback={
              <Show when={!loadError()}>
                <div class="shoal-stat-card" style={{ gap: "0.375rem", padding: "0.875rem 1rem" }}>
                  <span class="shoal-section-title">Shoal isn't running the engine</span>
                  <span class="shoal-section-desc">
                    Start Shoal with <code>shoal start</code> to manage rqbit, choose a network
                    interface, and keep automation running with the browser closed.
                  </span>
                </div>
              </Show>
            }
          >
            {(status) => (
              <>
                <div class="shoal-stat-card" style={{ gap: "0.75rem", padding: "0.875rem" }}>
                  <div
                    style={{
                      display: "flex",
                      "align-items": "center",
                      "justify-content": "space-between",
                      gap: "0.75rem",
                      "flex-wrap": "wrap",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        "align-items": "center",
                        gap: "0.5rem",
                        "flex-wrap": "wrap",
                      }}
                    >
                      <span class="shoal-section-title">rqbit</span>
                      <StatusPill state={status().state} />
                    </div>
                    <Button
                      type="button"
                      disabled={
                        restarting() ||
                        saving() ||
                        (!status().managed && status().state !== "missing-binary")
                      }
                      onClick={() => void handleRestart()}
                    >
                      {restarting() ? "Restarting…" : "Restart"}
                    </Button>
                  </div>

                  <div class="shoal-info-list">
                    <div class="shoal-info-row">
                      <span class="shoal-info-key">Version</span>
                      <span class="shoal-info-val">{status().version || "—"}</span>
                    </div>
                    <div class="shoal-info-row">
                      <span class="shoal-info-key">Process ID</span>
                      <span class="shoal-info-val">{status().pid ?? "—"}</span>
                    </div>
                    <div class="shoal-info-row">
                      <span class="shoal-info-key">Program</span>
                      <span class="shoal-info-val" title={status().binaryPath ?? undefined}>
                        {status().binaryPath || "Not found"}
                      </span>
                    </div>
                    <div class="shoal-info-row">
                      <span class="shoal-info-key">Download folder</span>
                      <span class="shoal-info-val" title={status().config.downloadDir}>
                        {status().config.downloadDir}
                      </span>
                      <button
                        type="button"
                        class="shoal-text-btn"
                        onClick={() => props.onEditDownloadFolder()}
                      >
                        Change
                      </button>
                    </div>
                  </div>

                  <Show when={status().state === "missing-binary"}>
                    <div
                      role="note"
                      style={{
                        padding: "0.5rem 0.75rem",
                        "border-radius": "var(--ui-radius)",
                        border:
                          "1px solid color-mix(in oklab, var(--shoal-paused) 45%, var(--ui-border))",
                        background:
                          "color-mix(in oklab, var(--shoal-paused) 12%, var(--ui-background))",
                        color: "var(--ui-foreground)",
                        "font-size": "0.75rem",
                        "line-height": 1.45,
                      }}
                    >
                      <strong>rqbit binary not found.</strong> Install it on macOS with{" "}
                      <code>brew install rqbit</code>, or ensure <code>rqbit</code> is on your{" "}
                      <code>PATH</code>, then click <strong>Restart</strong>.
                    </div>
                  </Show>

                  <Show when={status().lastError}>
                    {(err) => (
                      <div class="shoal-space-warning" role="alert">
                        {err()}
                      </div>
                    )}
                  </Show>
                </div>

                <Show
                  when={status().managed}
                  fallback={
                    <p class="shoal-note">
                      Shoal is connected to an rqbit you run yourself, so network options are set
                      there.
                    </p>
                  }
                >
                  <form class="shoal-form-stack" onSubmit={(e) => void handleSave(e)}>
                    <Field>
                      <FieldLabel for="shoal-bind-device">Network Interface</FieldLabel>
                      <select
                        id="shoal-bind-device"
                        class="shoal-select"
                        value={bindDevice()}
                        onChange={(e) => setBindDevice(e.currentTarget.value)}
                      >
                        <option value="">System default (all interfaces)</option>
                        <For each={status().interfaces}>
                          {(iface) => (
                            <option value={iface.name}>{formatInterfaceLabel(iface)}</option>
                          )}
                        </For>
                        <Show when={missingConfiguredDevice()}>
                          <option value={bindDevice()}>
                            {bindDevice()} (not currently detected)
                          </option>
                        </Show>
                      </select>
                      <FieldDescription>
                        Torrent traffic uses only this interface. Pick <code>en0</code> to skip a
                        system VPN, or a <code>utun</code> interface to stay on it.
                      </FieldDescription>
                    </Field>

                    <details class="shoal-details">
                      <summary>Advanced network options</summary>
                      <div class="shoal-form-stack">
                        <Field>
                          <FieldLabel>Listen Port</FieldLabel>
                          <Input
                            type="number"
                            min="1"
                            max="65535"
                            placeholder="4240"
                            value={listenPort()}
                            onInput={(e) => setListenPort(e.currentTarget.value)}
                          />
                        </Field>

                        <div class="shoal-inline-switch">
                          <div class="shoal-inline-switch-text">
                            <span class="shoal-inline-switch-title">Fast Resume</span>
                            <span class="shoal-inline-switch-desc">
                              Skip re-checking every file when rqbit restarts.
                            </span>
                          </div>
                          <Switch
                            aria-label="Fast Resume"
                            checked={fastresume()}
                            onCheckedChange={setFastresume}
                          >
                            <SwitchThumb />
                          </Switch>
                        </div>

                        <div class="shoal-inline-switch">
                          <div class="shoal-inline-switch-text">
                            <span class="shoal-inline-switch-title">UPnP Port Forwarding</span>
                            <span class="shoal-inline-switch-desc">
                              Ask the router to open the listen port for incoming peers.
                            </span>
                          </div>
                          <Switch
                            aria-label="UPnP Port Forwarding"
                            checked={upnpEnabled()}
                            onCheckedChange={setUpnpEnabled}
                          >
                            <SwitchThumb />
                          </Switch>
                        </div>

                        <div class="shoal-inline-switch">
                          <div class="shoal-inline-switch-text">
                            <span class="shoal-inline-switch-title">IPv4 Only</span>
                            <span class="shoal-inline-switch-desc">
                              Don't connect to peers over IPv6.
                            </span>
                          </div>
                          <Switch
                            aria-label="IPv4 Only"
                            checked={ipv4Only()}
                            onCheckedChange={setIpv4Only}
                          >
                            <SwitchThumb />
                          </Switch>
                        </div>
                      </div>
                    </details>

                    <div class="shoal-dialog-footer">
                      <Button
                        type="submit"
                        data-variant="solid"
                        disabled={saving() || restarting()}
                      >
                        {saving() ? "Saving & Restarting…" : "Save & Restart rqbit"}
                      </Button>
                    </div>
                  </form>
                </Show>

                <Show when={automation()}>
                  {(auto) => (
                    <div class="shoal-stat-card" style={{ gap: "0.625rem", padding: "0.875rem" }}>
                      <div
                        style={{
                          display: "flex",
                          "align-items": "center",
                          "justify-content": "space-between",
                          gap: "0.5rem",
                          "flex-wrap": "wrap",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            "flex-direction": "column",
                            gap: "0.125rem",
                          }}
                        >
                          <span class="shoal-section-title">Automation</span>
                          <span class="shoal-section-desc">
                            Auto-move and seed limits keep running with the browser closed.
                          </span>
                        </div>
                        <StatusPill state={auto().running ? "running" : "stopped"} />
                      </div>

                      <div class="shoal-info-list">
                        <div class="shoal-info-row">
                          <span class="shoal-info-key">Last check</span>
                          <span class="shoal-info-val">{formatIsoRelative(auto().lastTickAt)}</span>
                        </div>
                        <Show when={auto().activeMoveHashes.length > 0}>
                          <div class="shoal-info-row">
                            <span class="shoal-info-key">Active moves</span>
                            <span class="shoal-info-val">{auto().activeMoveHashes.length}</span>
                          </div>
                        </Show>
                      </div>

                      <Show when={auto().lastError}>
                        {(err) => (
                          <div class="shoal-space-warning" role="alert">
                            {err()}
                          </div>
                        )}
                      </Show>

                      <Show when={recentActions().length > 0}>
                        <div class="shoal-form-stack" style={{ gap: "0.375rem" }}>
                          <span class="shoal-section-title">Recent actions</span>
                          <div class="shoal-watch-list">
                            <For each={recentActions()}>
                              {(action) => (
                                <div class="shoal-watch-item">
                                  <span class="shoal-watch-file" title={action.torrentName}>
                                    {action.torrentName}
                                  </span>
                                  <span class="shoal-watch-meta">
                                    <span class="shoal-limit-chip">{action.kind}</span>
                                    <span>{action.detail}</span>
                                    <span class="mono">{formatIsoRelative(action.timestamp)}</span>
                                  </span>
                                </div>
                              )}
                            </For>
                          </div>
                        </div>
                      </Show>
                    </div>
                  )}
                </Show>
              </>
            )}
          </Show>
        </Show>
      </div>
    </>
  )
}
