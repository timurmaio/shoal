import { createEffect, createMemo, createSignal, For, Show } from "solid-js"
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

const INFO_ROW_CLASS =
  "flex items-center justify-between gap-3 min-h-9 px-3 py-1.5 border-b border-border last:border-b-0 text-xs"
const INFO_VAL_CLASS = "flex-1 min-w-0 text-end tabular-nums truncate font-mono"
const INLINE_SWITCH_CLASS =
  "flex items-center justify-between gap-3 px-3 py-2.5 border border-border rounded-ui bg-surface [&>[data-slot=switch]]:shrink-0"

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
      class="inline-flex items-center gap-1.5 px-[0.5625rem] py-[0.1875rem] rounded-full border border-[color-mix(in_oklab,var(--pill-color)_38%,var(--ui-border))] bg-[color-mix(in_oklab,var(--pill-color)_12%,var(--ui-background))] text-foreground text-[0.6875rem] font-semibold whitespace-nowrap"
      style={{ "--pill-color": meta().color }}
    >
      <span
        aria-hidden="true"
        class="size-[0.4375rem] rounded-full shrink-0"
        style={{ background: meta().color }}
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
    <div class="flex flex-col gap-3.5">
      <Show
        when={!loading() || engine()}
        fallback={
          <div class="p-4 rounded-ui border border-border bg-surface flex flex-col gap-0.5">
            <span class="text-muted-foreground text-xs">Loading engine status…</span>
          </div>
        }
      >
        <Show when={loadError()}>
          {(err) => (
            <div
              class="px-3 py-2 rounded-ui border border-[color-mix(in_oklab,var(--ui-destructive)_45%,var(--ui-border))] bg-[color-mix(in_oklab,var(--ui-destructive)_10%,var(--ui-background))] text-destructive text-xs leading-[1.4]"
              role="alert"
            >
              {err()}
            </div>
          )}
        </Show>

        <Show
          when={engine()}
          fallback={
            <Show when={!loadError()}>
              <div class="px-4 py-3.5 rounded-ui border border-border bg-surface flex flex-col gap-1.5">
                <span class="text-[0.8125rem] font-semibold">Shoal isn't running the engine</span>
                <span class="text-xs leading-[1.45] text-muted-foreground">
                  Start Shoal with <code>shoal start</code> to manage rqbit, choose a network
                  interface, and keep automation running with the browser closed.
                </span>
              </div>
            </Show>
          }
        >
          {(status) => (
            <>
              <div class="p-3.5 rounded-ui border border-border bg-surface flex flex-col gap-3">
                <div class="flex items-center justify-between gap-3 flex-wrap">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="text-[0.8125rem] font-semibold">rqbit</span>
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

                <div class="flex flex-col border border-border rounded-ui overflow-hidden">
                  <div class={INFO_ROW_CLASS}>
                    <span class="text-muted-foreground shrink-0">Version</span>
                    <span class={INFO_VAL_CLASS}>{status().version || "—"}</span>
                  </div>
                  <div class={INFO_ROW_CLASS}>
                    <span class="text-muted-foreground shrink-0">Process ID</span>
                    <span class={INFO_VAL_CLASS}>{status().pid ?? "—"}</span>
                  </div>
                  <div class={INFO_ROW_CLASS}>
                    <span class="text-muted-foreground shrink-0">Program</span>
                    <span class={INFO_VAL_CLASS} title={status().binaryPath ?? undefined}>
                      {status().binaryPath || "Not found"}
                    </span>
                  </div>
                  <div class={INFO_ROW_CLASS}>
                    <span class="text-muted-foreground shrink-0">Download folder</span>
                    <span class={INFO_VAL_CLASS} title={status().config.downloadDir}>
                      {status().config.downloadDir}
                    </span>
                    <button
                      type="button"
                      class="shrink-0 px-1 py-0.5 border-0 rounded-[calc(var(--ui-radius)*0.75)] bg-transparent text-primary text-xs font-medium cursor-pointer hover:underline hover:underline-offset-[0.1875rem]"
                      onClick={() => props.onEditDownloadFolder()}
                    >
                      Change
                    </button>
                  </div>
                </div>

                <Show when={status().state === "missing-binary"}>
                  <div
                    role="note"
                    class="px-3 py-2 rounded-ui border border-[color-mix(in_oklab,var(--shoal-paused)_45%,var(--ui-border))] bg-[color-mix(in_oklab,var(--shoal-paused)_12%,var(--ui-background))] text-foreground text-xs leading-[1.45]"
                  >
                    <strong>rqbit binary not found.</strong> Install it on macOS with{" "}
                    <code>brew install rqbit</code>, or ensure <code>rqbit</code> is on your{" "}
                    <code>PATH</code>, then click <strong>Restart</strong>.
                  </div>
                </Show>

                <Show when={status().lastError}>
                  {(err) => (
                    <div
                      class="px-3 py-2 rounded-ui border border-[color-mix(in_oklab,var(--ui-destructive)_45%,var(--ui-border))] bg-[color-mix(in_oklab,var(--ui-destructive)_10%,var(--ui-background))] text-destructive text-xs leading-[1.4]"
                      role="alert"
                    >
                      {err()}
                    </div>
                  )}
                </Show>
              </div>

              <Show
                when={status().managed}
                fallback={
                  <p class="m-0 px-3 py-2 rounded-ui bg-muted text-muted-foreground text-xs leading-[1.45]">
                    Shoal is connected to an rqbit you run yourself, so network options are set
                    there.
                  </p>
                }
              >
                <form class="flex flex-col gap-3.5" onSubmit={(e) => void handleSave(e)}>
                  <Field>
                    <FieldLabel for="shoal-bind-device">Network Interface</FieldLabel>
                    <select
                      id="shoal-bind-device"
                      class="w-full h-8 max-[860px]:h-11 px-2.5 border border-input rounded-ui bg-background text-foreground text-ellipsis"
                      value={bindDevice()}
                      onChange={(e) => setBindDevice(e.currentTarget.value)}
                    >
                      <option value="" selected={bindDevice() === ""}>
                        System default (all interfaces)
                      </option>
                      <For each={status().interfaces} keyed={(iface) => iface.name}>
                        {(iface) => (
                          <option value={iface().name} selected={bindDevice() === iface().name}>
                            {formatInterfaceLabel(iface())}
                          </option>
                        )}
                      </For>
                      <Show when={missingConfiguredDevice()}>
                        <option value={bindDevice()} selected={missingConfiguredDevice()}>
                          {bindDevice()} (not currently detected)
                        </option>
                      </Show>
                    </select>
                    <FieldDescription>
                      Torrent traffic uses only this interface. Pick <code>en0</code> to skip a
                      system VPN, or a <code>utun</code> interface to stay on it.
                    </FieldDescription>
                  </Field>

                  <details class="border border-border rounded-ui bg-surface">
                    <summary class="px-3 py-2.5 rounded-ui text-[0.8125rem] font-medium cursor-pointer select-none">
                      Advanced network options
                    </summary>
                    <div class="flex flex-col gap-3.5 px-3 pt-1 pb-3">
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

                      <div class={INLINE_SWITCH_CLASS}>
                        <div class="flex flex-col gap-0.5 min-w-0 [overflow-wrap:anywhere]">
                          <span class="font-medium text-[0.8125rem]">Fast Resume</span>
                          <span class="text-xs text-muted-foreground">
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

                      <div class={INLINE_SWITCH_CLASS}>
                        <div class="flex flex-col gap-0.5 min-w-0 [overflow-wrap:anywhere]">
                          <span class="font-medium text-[0.8125rem]">UPnP Port Forwarding</span>
                          <span class="text-xs text-muted-foreground">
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

                      <div class={INLINE_SWITCH_CLASS}>
                        <div class="flex flex-col gap-0.5 min-w-0 [overflow-wrap:anywhere]">
                          <span class="font-medium text-[0.8125rem]">IPv4 Only</span>
                          <span class="text-xs text-muted-foreground">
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

                  <div class="flex items-center justify-end gap-2 pt-1 max-[640px]:flex-wrap max-[640px]:[&>[data-slot=button]]:flex-auto max-[640px]:[&_[data-slot=button]]:h-11">
                    <Button type="submit" data-variant="solid" disabled={saving() || restarting()}>
                      {saving() ? "Saving & Restarting…" : "Save & Restart rqbit"}
                    </Button>
                  </div>
                </form>
              </Show>

              <Show when={automation()}>
                {(auto) => (
                  <div class="p-3.5 rounded-ui border border-border bg-surface flex flex-col gap-2.5">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                      <div class="flex flex-col gap-0.5">
                        <span class="text-[0.8125rem] font-semibold">Automation</span>
                        <span class="text-xs leading-[1.45] text-muted-foreground">
                          Auto-move and seed limits keep running with the browser closed.
                        </span>
                      </div>
                      <StatusPill state={auto().running ? "running" : "stopped"} />
                    </div>

                    <div class="flex flex-col border border-border rounded-ui overflow-hidden">
                      <div class={INFO_ROW_CLASS}>
                        <span class="text-muted-foreground shrink-0">Last check</span>
                        <span class={INFO_VAL_CLASS}>{formatIsoRelative(auto().lastTickAt)}</span>
                      </div>
                      <Show when={auto().activeMoveHashes.length > 0}>
                        <div class={INFO_ROW_CLASS}>
                          <span class="text-muted-foreground shrink-0">Active moves</span>
                          <span class={INFO_VAL_CLASS}>{auto().activeMoveHashes.length}</span>
                        </div>
                      </Show>
                    </div>

                    <Show when={auto().lastError}>
                      {(err) => (
                        <div
                          class="px-3 py-2 rounded-ui border border-[color-mix(in_oklab,var(--ui-destructive)_45%,var(--ui-border))] bg-[color-mix(in_oklab,var(--ui-destructive)_10%,var(--ui-background))] text-destructive text-xs leading-[1.4]"
                          role="alert"
                        >
                          {err()}
                        </div>
                      )}
                    </Show>

                    <Show when={recentActions().length > 0}>
                      <div class="flex flex-col gap-1.5">
                        <span class="text-[0.8125rem] font-semibold">Recent actions</span>
                        <div class="flex flex-col gap-1.5 max-h-48 overflow-auto">
                          <For each={recentActions()}>
                            {(action) => (
                              <div class="shrink-0 flex flex-col gap-[0.2rem] px-2.5 py-2 border border-border rounded-ui bg-surface">
                                <span
                                  class="truncate text-xs font-semibold"
                                  title={action.torrentName}
                                >
                                  {action.torrentName}
                                </span>
                                <span class="flex flex-wrap items-center gap-1.5 text-muted-foreground text-[0.6875rem]">
                                  <span class="inline-flex items-center px-[0.4rem] py-[0.0625rem] rounded-ui font-mono text-[0.6875rem] text-muted-foreground bg-muted border border-border whitespace-nowrap shrink-0 max-w-40 truncate">
                                    {action.kind}
                                  </span>
                                  <span>{action.detail}</span>
                                  <span class="font-mono tabular-nums">
                                    {formatIsoRelative(action.timestamp)}
                                  </span>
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
  )
}
