import type {
  AddTorrentOptions,
  AddTorrentResponse,
  DhtStats,
  JSONLogLine,
  LimitsConfig,
  ListTorrentsResponse,
  PeerStatsSnapshot,
  SessionStats,
  TorrentDetails,
  TorrentFile,
  TorrentListItem,
  TorrentStats,
} from "../types/rqbit"
import { formatSpeedMbps, parseMagnetDisplayName } from "../utils/format"
import type {
  DiskUsageInfo,
  FolderListResponse,
  WatchFolderConfig,
  WatchImportRecord,
  WatchStatusResponse,
} from "./rqbit-client"

export type {
  DiskUsageInfo,
  FolderListResponse,
  WatchFolderConfig,
  WatchImportRecord,
  WatchStatusResponse,
}

interface DemoTorrentRecord {
  id: number
  info_hash: string
  name: string
  output_folder: string
  total_pieces: number
  files: TorrentFile[]
  state: "initializing" | "paused" | "live" | "error"
  error: string | null
  finished: boolean
  progress_bytes: number
  total_bytes: number
  uploaded_bytes: number
  baseDownMbps: number
  baseUpMbps: number
  livePeers: number
  seenPeers: number
}

function makeFile(name: string, length: number, included = true, padding = false): TorrentFile {
  return {
    name,
    components: name.split("/"),
    length,
    included,
    attributes: {
      symlink: false,
      hidden: false,
      padding,
      executable: false,
    },
  }
}

const GB = 1024 ** 3
const MB = 1024 ** 2

const INITIAL_DEMO_RECORDS: DemoTorrentRecord[] = [
  {
    id: 1,
    info_hash: "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
    name: "The.Life.Aquatic.2004.2160p.Criterion.REMUX.HEVC.mkv",
    output_folder: "/downloads/incoming",
    total_pieces: 420,
    files: [
      makeFile("The.Life.Aquatic.2004.2160p.Criterion.REMUX.HEVC.mkv", Math.round(4.12 * GB)),
      makeFile("Subtitles/English.srt", 142_000),
      makeFile("Subtitles/Russian.srt", 158_000),
      makeFile("Extras/Making.Of.Featurette.mp4", Math.round(320 * MB)),
      makeFile(".pad/0001", 4096, true, true),
    ],
    state: "live",
    error: null,
    finished: false,
    progress_bytes: Math.round(4.06 * GB),
    total_bytes: Math.round(4.44 * GB),
    uploaded_bytes: Math.round(1.18 * GB),
    baseDownMbps: 34.5,
    baseUpMbps: 6.2,
    livePeers: 28,
    seenPeers: 94,
  },
  {
    id: 2,
    info_hash: "d14a028c2a3a2bc9476102bb288234c415a2b01f",
    name: "ArchLinux-2026.12.01-x86_64.iso",
    output_folder: "/downloads/isos",
    total_pieces: 256,
    files: [
      makeFile("archlinux-2026.12.01-x86_64.iso", Math.round(1.18 * GB)),
      makeFile("archlinux-2026.12.01-x86_64.iso.sig", 566),
    ],
    state: "live",
    error: null,
    finished: true,
    progress_bytes: Math.round(1.18 * GB) + 566,
    total_bytes: Math.round(1.18 * GB) + 566,
    uploaded_bytes: Math.round(4.72 * GB),
    baseDownMbps: 0,
    baseUpMbps: 14.8,
    livePeers: 19,
    seenPeers: 162,
  },
  {
    id: 3,
    info_hash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4",
    name: "Nils.Frahm.Spaces.24bit.96kHz.FLAC",
    output_folder: "/downloads/incoming",
    total_pieces: 180,
    files: [
      makeFile("Disc 1/01 - An Aborted Beginning.flac", Math.round(58 * MB)),
      makeFile("Disc 1/02 - Says.flac", Math.round(194 * MB)),
      makeFile("Disc 1/03 - Said and Done.flac", Math.round(212 * MB)),
      makeFile("Disc 2/04 - Hammers.flac", Math.round(126 * MB)),
      makeFile("Disc 2/05 - For - Peter - Toilet Brushes - More.flac", Math.round(310 * MB)),
      makeFile("Artwork/Cover.jpg", Math.round(2.4 * MB)),
    ],
    state: "live",
    error: null,
    finished: false,
    progress_bytes: Math.round(435 * MB),
    total_bytes: Math.round(902.4 * MB),
    uploaded_bytes: Math.round(95 * MB),
    baseDownMbps: 12.4,
    baseUpMbps: 2.1,
    livePeers: 11,
    seenPeers: 41,
  },
  {
    id: 4,
    info_hash: "2c26b46b68ffc68ff99b453c1d30413413422d70",
    name: "Severance.S02.Complete.1080p.WEB-DL.DDP5.1",
    output_folder: "/downloads/tv",
    total_pieces: 512,
    files: [
      makeFile("Season 02/Severance.S02E01.1080p.mkv", Math.round(1.9 * GB)),
      makeFile("Season 02/Severance.S02E02.1080p.mkv", Math.round(2.1 * GB)),
      makeFile("Season 02/Severance.S02E03.1080p.mkv", Math.round(1.85 * GB)),
      makeFile("Season 02/Severance.S02E04.1080p.mkv", Math.round(2.25 * GB)),
      makeFile("Season 02/Subtitles/S02E01.en.srt", 84_000),
      makeFile("Season 02/Subtitles/S02E02.en.srt", 88_000),
    ],
    state: "paused",
    error: null,
    finished: false,
    progress_bytes: Math.round(3.72 * GB),
    total_bytes: Math.round(8.1 * GB),
    uploaded_bytes: Math.round(640 * MB),
    baseDownMbps: 0,
    baseUpMbps: 0,
    livePeers: 0,
    seenPeers: 58,
  },
  {
    id: 5,
    info_hash: "4b227777d4dd1fc61c6f884f48641d02b4d121d3",
    name: "Blender.Open.Movies.Charge.4K.Master.Archive",
    output_folder: "/downloads/movies",
    total_pieces: 320,
    files: [
      makeFile("Master/Charge.4K.60fps.ProRes.mp4", Math.round(2.85 * GB)),
      makeFile("Project/Production.Files.blend.tar.zst", Math.round(1.4 * GB)),
    ],
    state: "live",
    error: null,
    finished: true,
    progress_bytes: Math.round(4.25 * GB),
    total_bytes: Math.round(4.25 * GB),
    uploaded_bytes: Math.round(9.35 * GB),
    baseDownMbps: 0,
    baseUpMbps: 9.4,
    livePeers: 14,
    seenPeers: 89,
  },
  {
    id: 6,
    info_hash: "f5ca38f748a1d6eaf726b8a42fb575c3c71f1864",
    name: "Debian-13.2-netinst-arm64.iso",
    output_folder: "/downloads/isos",
    total_pieces: 96,
    files: [makeFile("debian-13.2-arm64-netinst.iso", Math.round(672 * MB))],
    state: "error",
    error: "Tracker returned unregistered torrent (retry or verify announce URL)",
    finished: false,
    progress_bytes: Math.round(128 * MB),
    total_bytes: Math.round(672 * MB),
    uploaded_bytes: 0,
    baseDownMbps: 0,
    baseUpMbps: 0,
    livePeers: 0,
    seenPeers: 4,
  },
]

function randomHex(len = 40): string {
  const chars = "0123456789abcdef"
  let out = ""
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)]
  }
  return out
}

export class DemoRqbitEngine {
  private records: DemoTorrentRecord[] = INITIAL_DEMO_RECORDS.map((r) => ({
    ...r,
    files: r.files.map((f) => ({ ...f, attributes: { ...f.attributes } })),
  }))
  private nextId = 7
  private limits: LimitsConfig = { download_bps: null, upload_bps: null }
  private startedAt = Date.now()
  private tickCount = 0
  private fsRoot = createDemoFsRoot()
  private watchConfig: WatchFolderConfig = {
    enabled: false,
    folder: "/downloads/incoming",
    pollSeconds: 30,
    deleteAfterAdd: false,
    tagBySubfolder: true,
  }
  private recentImports: WatchImportRecord[] = [
    {
      filename: "movies/Blender.Open.Movies.Charge.torrent",
      tagName: "Movies",
      addedAt: new Date(Date.now() - 3_600_000).toISOString(),
      status: "added",
    },
    {
      filename: "incoming/partial.torrent",
      addedAt: new Date(Date.now() - 86_400_000).toISOString(),
      status: "error",
      message: "Tracker metadata was unreadable",
    },
  ]
  private scanCursor = 0

  tick(deltaSec = 1) {
    this.tickCount++
    const downCapMbps =
      this.limits.download_bps && this.limits.download_bps > 0
        ? this.limits.download_bps / MB
        : Infinity
    const upCapMbps =
      this.limits.upload_bps && this.limits.upload_bps > 0
        ? this.limits.upload_bps / MB
        : Infinity

    for (const r of this.records) {
      if (r.state !== "live") continue
      const jitter = 0.85 + Math.sin(this.tickCount * 0.7 + r.id * 1.9) * 0.18 + Math.random() * 0.08
      if (!r.finished) {
        const down = Math.min(r.baseDownMbps * jitter, downCapMbps)
        const gainBytes = Math.round(down * MB * deltaSec)
        r.progress_bytes = Math.min(r.total_bytes, r.progress_bytes + gainBytes)
        if (r.progress_bytes >= r.total_bytes) {
          r.finished = true
          r.baseDownMbps = 0
          r.baseUpMbps = Math.max(r.baseUpMbps, 5.5)
        }
      }
      const up = Math.min(r.baseUpMbps * jitter, upCapMbps)
      r.uploaded_bytes += Math.round(up * MB * deltaSec)
    }
  }

  private buildStats(r: DemoTorrentRecord): TorrentStats {
    const jitter = 0.88 + Math.sin(this.tickCount * 0.6 + r.id) * 0.14
    const downCap =
      this.limits.download_bps && this.limits.download_bps > 0
        ? this.limits.download_bps / MB
        : Infinity
    const upCap =
      this.limits.upload_bps && this.limits.upload_bps > 0
        ? this.limits.upload_bps / MB
        : Infinity

    const downMbps = r.state === "live" && !r.finished ? Math.min(r.baseDownMbps * jitter, downCap) : 0
    const upMbps = r.state === "live" ? Math.min(r.baseUpMbps * jitter, upCap) : 0
    const remaining = Math.max(0, r.total_bytes - r.progress_bytes)
    const etaSecs = downMbps > 0.01 ? Math.ceil(remaining / (downMbps * MB)) : 0

    let running = r.progress_bytes
    const fileProgress = r.files.map((f) => {
      if (!f.included || f.attributes.padding) return 0
      const alloc = Math.min(f.length, running)
      running = Math.max(0, running - alloc)
      return alloc
    })

    const pct = r.total_bytes > 0 ? r.progress_bytes / r.total_bytes : 0

    return {
      state: r.state,
      error: r.error,
      file_progress: fileProgress,
      progress_bytes: r.progress_bytes,
      finished: r.finished,
      total_bytes: r.total_bytes,
      live:
        r.state === "live"
          ? {
              snapshot: {
                have_bytes: r.progress_bytes,
                downloaded_and_checked_bytes: r.progress_bytes,
                downloaded_and_checked_pieces: Math.round(r.total_pieces * pct),
                fetched_bytes: r.progress_bytes,
                uploaded_bytes: r.uploaded_bytes,
                initially_needed_bytes: r.total_bytes,
                remaining_bytes: remaining,
                total_bytes: r.total_bytes,
                total_piece_download_ms: 420,
                peer_stats: {
                  queued: 6,
                  connecting: 2,
                  live: r.livePeers,
                  seen: r.seenPeers,
                  dead: 9,
                  not_needed: 3,
                },
              },
              average_piece_download_time: { secs: 0, nanos: 380_000_000 },
              download_speed: {
                mbps: downMbps,
                human_readable: formatSpeedMbps(downMbps),
              },
              upload_speed: {
                mbps: upMbps,
                human_readable: formatSpeedMbps(upMbps),
              },
              all_time_download_speed: {
                mbps: downMbps,
                human_readable: formatSpeedMbps(downMbps),
              },
              time_remaining:
                !r.finished && etaSecs > 0
                  ? {
                      human_readable: `${etaSecs}s`,
                      duration: { secs: etaSecs },
                    }
                  : null,
            }
          : null,
    }
  }

  listTorrents(): ListTorrentsResponse {
    return {
      torrents: this.records.map(
        (r): TorrentListItem => ({
          id: r.id,
          info_hash: r.info_hash,
          name: r.name,
          output_folder: r.output_folder,
          total_pieces: r.total_pieces,
          stats: this.buildStats(r),
        })
      ),
    }
  }

  getTorrentDetails(id: number): TorrentDetails {
    const r = this.records.find((item) => item.id === id)
    if (!r) throw new Error(`Torrent #${id} not found`)
    return {
      id: r.id,
      name: r.name,
      info_hash: r.info_hash,
      output_folder: r.output_folder,
      total_pieces: r.total_pieces,
      files: r.files.map((f) => ({ ...f, attributes: { ...f.attributes } })),
    }
  }

  getTorrentHaves(id: number): Uint8Array {
    const r = this.records.find((item) => item.id === id)
    if (!r) return new Uint8Array(0)
    const byteLen = Math.ceil(r.total_pieces / 8)
    const bitfield = new Uint8Array(byteLen)
    const pct = r.total_bytes > 0 ? r.progress_bytes / r.total_bytes : 0
    for (let i = 0; i < r.total_pieces; i++) {
      const hash = ((i * 2654435761 + r.id * 97) >>> 0) / 4294967295
      const have = r.finished || i / r.total_pieces < pct * 0.72 || hash < pct
      if (have) {
        bitfield[i >> 3] |= 1 << (7 - (i & 7))
      }
    }
    return bitfield
  }

  getPeerStats(id: number): PeerStatsSnapshot {
    const r = this.records.find((item) => item.id === id)
    if (!r || r.state !== "live") return { peers: {} }
    const clients = [
      "qBittorrent/5.0.3",
      "Transmission/4.0.6",
      "rqbit/8.1.1",
      "Deluge/2.1.1",
      "libtorrent/2.0.11",
      "BiglyBT/3.7.0",
    ]
    const peers: PeerStatsSnapshot["peers"] = {}
    const count = Math.min(8, Math.max(3, Math.floor(r.livePeers / 2)))
    for (let i = 0; i < count; i++) {
      const ip = `${45 + ((r.id * 17 + i * 29) % 180)}.${(i * 53 + 12) % 250}.${
        (r.id * 31 + i * 7) % 250
      }.${10 + i * 19}:${51413 + i * 111}`
      const weight = 1 / (i + 1.4)
      peers[ip] = {
        state: "live",
        conn_kind: i % 3 === 0 ? "utp" : "tcp",
        client_name: clients[(r.id + i) % clients.length],
        counters: {
          incoming_connections: i % 2,
          fetched_bytes: Math.round(r.progress_bytes * 0.28 * weight),
          uploaded_bytes: Math.round(r.uploaded_bytes * 0.32 * weight),
          total_time_connecting_ms: 140 + i * 35,
          connection_attempts: 1,
          connections: 1,
          errors: 0,
          fetched_chunks: 120 + i * 40,
          downloaded_and_checked_pieces: 18 + i * 6,
          total_piece_download_ms: 480,
          times_stolen_from_me: 0,
          times_i_stole: 0,
        },
      }
    }
    return { peers }
  }

  getDhtStats(): DhtStats {
    return {
      id: "8f3c21b9d0a4e7f1234567890abcdef123456789",
      routing_table_size: 248 + (this.tickCount % 15),
      routing_table_size_v4: 192 + (this.tickCount % 11),
      routing_table_size_v6: 56 + (this.tickCount % 4),
      outstanding_requests: 3 + (this.tickCount % 5),
      seen_peers: 1420 + this.tickCount * 4,
    }
  }

  getTorrentMetadata(id: number): { blob: Blob; filename: string } {
    const r = this.records.find((item) => item.id === id)
    if (!r) throw new Error(`Torrent #${id} not found`)
    const payload = `d8:announce28:udp://tracker.opentrackr.org4:infod4:name${r.name.length}:${r.name}ee`
    return {
      blob: new Blob([payload], { type: "application/x-bittorrent" }),
      filename: `${r.name}.torrent`,
    }
  }

  streamLogs(onLine: (line: JSONLogLine, raw: string) => void): () => void {
    const samples: Array<{ level: string; target: string; message: string }> = [
      { level: "INFO", target: "librqbit::session", message: "DHT routing table refreshed (248 nodes)" },
      { level: "DEBUG", target: "librqbit::peer_connection", message: "piece verified and written to disk" },
      { level: "INFO", target: "librqbit::tracker_comms", message: "tracker announce succeeded: 94 peers returned" },
      { level: "WARN", target: "librqbit::tracker_comms", message: "Debian-13.2-netinst-arm64.iso: unregistered torrent" },
      { level: "INFO", target: "librqbit_upnp", message: "UPnP port mapping active on 4225" },
    ]
    let idx = 0
    const emit = () => {
      const sample = samples[idx % samples.length]
      idx++
      const line: JSONLogLine = {
        level: sample.level,
        timestamp: new Date().toISOString(),
        target: sample.target,
        fields: { message: sample.message },
      }
      onLine(line, JSON.stringify(line))
    }
    emit()
    emit()
    const timer = window.setInterval(emit, 2200)
    return () => window.clearInterval(timer)
  }

  getSessionStats(): SessionStats {
    let totalDown = 0
    let totalUp = 0
    let totalFetched = 0
    let totalUploaded = 0
    let livePeers = 0
    let seenPeers = 0

    for (const r of this.records) {
      const s = this.buildStats(r)
      totalDown += s.live?.download_speed.mbps || 0
      totalUp += s.live?.upload_speed.mbps || 0
      totalFetched += r.progress_bytes
      totalUploaded += r.uploaded_bytes
      if (r.state === "live") {
        livePeers += r.livePeers
      }
      seenPeers += r.seenPeers
    }

    return {
      counters: {
        fetched_bytes: totalFetched,
        uploaded_bytes: totalUploaded,
        blocked_incoming: 0,
        blocked_outgoing: 0,
      },
      peers: {
        queued: 14,
        connecting: 4,
        live: livePeers,
        seen: seenPeers,
        dead: 23,
        not_needed: 7,
      },
      connections: {
        tcp: {
          v4: { attempts: 184, successes: 112, errors: 12 },
          v6: { attempts: 24, successes: 19, errors: 2 },
        },
        utp: {
          v4: { attempts: 96, successes: 64, errors: 8 },
          v6: { attempts: 12, successes: 9, errors: 1 },
        },
        socks: {
          v4: { attempts: 0, successes: 0, errors: 0 },
          v6: { attempts: 0, successes: 0, errors: 0 },
        },
      },
      download_speed: {
        mbps: totalDown,
        human_readable: formatSpeedMbps(totalDown),
      },
      upload_speed: {
        mbps: totalUp,
        human_readable: formatSpeedMbps(totalUp),
      },
      uptime_seconds: Math.floor((Date.now() - this.startedAt) / 1000) + 4_920,
    }
  }

  getLimits(): LimitsConfig {
    return { ...this.limits }
  }

  setLimits(limits: LimitsConfig) {
    this.limits = {
      download_bps: limits.download_bps ?? null,
      upload_bps: limits.upload_bps ?? null,
    }
  }

  uploadTorrent(data: string | File, opts?: AddTorrentOptions): AddTorrentResponse {
    const rawName =
      typeof data === "string"
        ? parseMagnetDisplayName(data) ||
          data.split("/").pop()?.replace(/\.torrent$/i, "") ||
          `Magnet-${this.nextId}`
        : data.name.replace(/\.torrent$/i, "")

    const folder = opts?.output_folder || "/downloads/incoming"
    const size = Math.round((0.8 + Math.random() * 2.6) * GB)
    const files: TorrentFile[] = [
      makeFile(`${rawName}/${rawName}.mkv`, Math.round(size * 0.88)),
      makeFile(`${rawName}/Subtitles/English.srt`, 114_200),
      makeFile(`${rawName}/README.txt`, 8_420),
    ]

    if (opts?.only_files && opts.only_files.length > 0) {
      const allowed = new Set(opts.only_files)
      files.forEach((f, idx) => {
        f.included = allowed.has(idx)
      })
    }

    const hashMatch =
      typeof data === "string" ? data.match(/btih:([a-fA-F0-9]{40})/) : null
    const infoHash = hashMatch ? hashMatch[1].toLowerCase() : randomHex(40)

    if (opts?.list_only) {
      return {
        id: null,
        output_folder: folder,
        seen_peers: ["91.198.174.192:51413", "185.199.108.153:51414"],
        details: {
          name: rawName,
          info_hash: infoHash,
          output_folder: folder,
          total_pieces: 220,
          files,
        },
      }
    }

    const totalIncluded = files.reduce(
      (acc, f) => acc + (f.included && !f.attributes.padding ? f.length : 0),
      0
    )
    const record: DemoTorrentRecord = {
      id: this.nextId++,
      info_hash: infoHash,
      name: rawName,
      output_folder: folder,
      total_pieces: 220,
      files,
      state: opts?.paused ? "paused" : "live",
      error: null,
      finished: false,
      progress_bytes: Math.round(totalIncluded * 0.04),
      total_bytes: totalIncluded || size,
      uploaded_bytes: 0,
      baseDownMbps: 18 + Math.random() * 14,
      baseUpMbps: 2.5 + Math.random() * 3,
      livePeers: 16,
      seenPeers: 54,
    }
    this.records.unshift(record)

    return {
      id: record.id,
      output_folder: record.output_folder,
      details: this.getTorrentDetails(record.id),
    }
  }

  pause(id: number) {
    const r = this.records.find((item) => item.id === id)
    if (r) r.state = "paused"
  }

  start(id: number) {
    const r = this.records.find((item) => item.id === id)
    if (r) {
      r.state = "live"
      r.error = null
      if (!r.finished && r.baseDownMbps === 0) r.baseDownMbps = 16.5
      if (r.baseUpMbps === 0) r.baseUpMbps = 3.2
      if (r.livePeers === 0) r.livePeers = 12
    }
  }

  updateOnlyFiles(id: number, files: number[]) {
    const r = this.records.find((item) => item.id === id)
    if (!r) return
    const set = new Set(files)
    r.files.forEach((f, idx) => {
      f.included = set.has(idx)
    })
  }

  remove(id: number) {
    this.records = this.records.filter((item) => item.id !== id)
  }

  move(id: number, targetFolder: string, resumeAfterMove: boolean) {
    const r = this.records.find((item) => item.id === id)
    if (!r) throw new Error(`Torrent #${id} not found`)
    const fromFolder = r.output_folder
    r.output_folder = targetFolder
    if (!resumeAfterMove) {
      r.state = "paused"
    }
    return {
      ok: true,
      movedCount: r.files.length,
      fromFolder,
      toFolder: targetFolder,
      newId: r.id,
      preservedMetadata: true,
    }
  }

  getDiskUsage(dirPath: string): DiskUsageInfo {
    return diskUsageFor(normalizeDemoPath(dirPath))
  }

  listFolders(dirPath?: string): FolderListResponse {
    const resolved = resolveExistingDemoPath(this.fsRoot, dirPath)
    const directories = resolved.node.children
      .filter((child) => child.name && !child.name.startsWith("."))
      .map((child) => ({
        name: child.name,
        path: joinDemoPath(resolved.path, child.name),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }))
    return {
      ok: true,
      currentPath: resolved.path,
      parentPath: resolved.path === "/" ? null : parentDemoPath(resolved.path),
      directories,
      disk: diskUsageFor(resolved.path),
    }
  }

  createFolder(parentPath: string, name: string): { ok: true; path: string } {
    const folderName = assertDemoFolderName(name)
    const parent = normalizeDemoPath(parentPath)
    const node = findDemoNode(this.fsRoot, parent)
    if (!node) throw new Error("Parent folder does not exist")
    if (node.children.some((child) => child.name.toLowerCase() === folderName.toLowerCase())) {
      throw new Error("Folder already exists")
    }
    node.children.push({ name: folderName, children: [] })
    node.children.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true })
    )
    return { ok: true, path: joinDemoPath(parent, folderName) }
  }

  getWatchStatus(): WatchStatusResponse {
    return {
      config: { ...this.watchConfig },
      recentImports: this.recentImports.map((item) => ({ ...item })),
    }
  }

  saveWatchConfig(config: WatchFolderConfig): WatchStatusResponse {
    const pollSeconds = Number.isFinite(config.pollSeconds) ? Math.round(config.pollSeconds) : 30
    if (pollSeconds < 5 || pollSeconds > 86_400) {
      throw new Error("pollSeconds must be between 5 and 86400")
    }
    const folder = config.folder?.trim() ?? ""
    if (config.enabled && !folder) {
      throw new Error("folder is required when watch is enabled")
    }
    this.watchConfig = {
      enabled: config.enabled,
      folder,
      pollSeconds,
      deleteAfterAdd: config.deleteAfterAdd,
      tagBySubfolder: config.tagBySubfolder,
      ...(config.rqbitUrl?.trim() ? { rqbitUrl: config.rqbitUrl.trim() } : {}),
      ...(config.authHeader?.trim() ? { authHeader: config.authHeader } : {}),
    }
    return this.getWatchStatus()
  }

  triggerWatchScan(): { ok: true; importedCount: number; recentImports: WatchImportRecord[] } {
    if (!this.watchConfig.enabled || !this.watchConfig.folder.trim()) {
      return { ok: true, importedCount: 0, recentImports: this.getWatchStatus().recentImports }
    }
    const samples = [
      { filename: "movies/The.Life.Aquatic.2160p.torrent", tagName: "Movies" },
      { filename: "tv/Severance.S02E05.torrent", tagName: "TV Shows" },
      { filename: "music/Nils.Frahm.Spaces.torrent", tagName: "Music" },
      { filename: "isos/debian-13.2-netinst.torrent", tagName: "ISOs" },
    ]
    const sample = samples[this.scanCursor % samples.length]
    this.scanCursor++
    const record: WatchImportRecord = {
      filename: this.watchConfig.tagBySubfolder
        ? sample.filename
        : (sample.filename.split("/").pop() ?? sample.filename),
      addedAt: new Date().toISOString(),
      status: "added",
      ...(this.watchConfig.tagBySubfolder ? { tagName: sample.tagName } : {}),
    }
    this.recentImports = [record, ...this.recentImports].slice(0, 20)
    return { ok: true, importedCount: 1, recentImports: this.getWatchStatus().recentImports }
  }
}

interface DemoFsNode {
  name: string
  children: DemoFsNode[]
}

const DEMO_TOTAL_BYTES = 2 * 1024 ** 4
const DEMO_FREE_BYTES = 412 * 1024 ** 3
const DEMO_USED_PERCENT =
  Math.round(((DEMO_TOTAL_BYTES - DEMO_FREE_BYTES) / DEMO_TOTAL_BYTES) * 1000) / 10

function createDemoFsRoot(): DemoFsNode {
  return {
    name: "",
    children: [
      {
        name: "downloads",
        children: [
          { name: "incoming", children: [] },
          { name: "movies", children: [] },
          { name: "tv", children: [] },
          { name: "music", children: [] },
          { name: "isos", children: [] },
        ],
      },
      {
        name: "media",
        children: [{ name: "jellyfin", children: [] }],
      },
    ],
  }
}

function diskUsageFor(dirPath: string): DiskUsageInfo {
  return {
    ok: true,
    path: dirPath,
    totalBytes: DEMO_TOTAL_BYTES,
    freeBytes: DEMO_FREE_BYTES,
    availableBytes: DEMO_FREE_BYTES,
    usedPercent: DEMO_USED_PERCENT,
  }
}

function normalizeDemoPath(input?: string): string {
  const raw = (input ?? "").trim().replace(/\\/g, "/")
  if (!raw || raw === "/") return "/"
  const parts = (raw.startsWith("/") ? raw : `/${raw}`).split("/")
  const resolved: string[] = []
  for (const part of parts) {
    if (!part || part === ".") continue
    if (part === "..") resolved.pop()
    else resolved.push(part)
  }
  return resolved.length === 0 ? "/" : `/${resolved.join("/")}`
}

function parentDemoPath(dirPath: string): string {
  if (dirPath === "/") return "/"
  const index = dirPath.lastIndexOf("/")
  return index <= 0 ? "/" : dirPath.slice(0, index)
}

function joinDemoPath(parent: string, name: string): string {
  return parent === "/" ? `/${name}` : `${parent}/${name}`
}

function findDemoNode(root: DemoFsNode, dirPath: string): DemoFsNode | null {
  if (dirPath === "/") return root
  let node = root
  for (const part of dirPath.split("/").filter(Boolean)) {
    const next = node.children.find((child) => child.name === part)
    if (!next) return null
    node = next
  }
  return node
}

function resolveExistingDemoPath(
  root: DemoFsNode,
  input?: string
): { path: string; node: DemoFsNode } {
  let current = normalizeDemoPath(input)
  for (let i = 0; i < 64; i++) {
    const node = findDemoNode(root, current)
    if (node) return { path: current, node }
    if (current === "/") return { path: "/", node: root }
    current = parentDemoPath(current)
  }
  return { path: "/", node: root }
}

function assertDemoFolderName(name: string): string {
  const trimmed = name.trim()
  if (
    !trimmed ||
    trimmed === "." ||
    trimmed === ".." ||
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    trimmed.includes("..")
  ) {
    throw new Error("Folder name cannot contain / or ..")
  }
  return trimmed
}
