export interface TorrentFileAttributes {
  symlink: boolean
  hidden: boolean
  padding: boolean
  executable: boolean
}

export interface TorrentFile {
  name: string
  components: string[]
  length: number
  included: boolean
  attributes: TorrentFileAttributes
}

export interface TorrentDetails {
  id?: number
  name: string | null
  info_hash: string
  files?: TorrentFile[] | null
  total_pieces?: number
  output_folder: string
}

export interface Speed {
  mbps: number
  human_readable: string
}

export interface AggregatePeerStats {
  queued: number
  connecting: number
  live: number
  seen: number
  dead: number
  not_needed: number
}

export interface LiveTorrentStats {
  snapshot: {
    have_bytes: number
    downloaded_and_checked_bytes: number
    downloaded_and_checked_pieces: number
    fetched_bytes: number
    uploaded_bytes: number
    initially_needed_bytes: number
    remaining_bytes: number
    total_bytes: number
    total_piece_download_ms: number
    peer_stats: AggregatePeerStats
  }
  average_piece_download_time: {
    secs: number
    nanos: number
  } | null
  download_speed: Speed
  upload_speed: Speed
  all_time_download_speed: Speed
  time_remaining: {
    human_readable: string
    duration?: {
      secs: number
    }
  } | null
}

export type TorrentLifecycleState = "initializing" | "paused" | "live" | "error"

export interface TorrentStats {
  state: TorrentLifecycleState
  error: string | null
  file_progress: number[]
  progress_bytes: number
  finished: boolean
  initializing_paused?: boolean
  total_bytes: number
  live: LiveTorrentStats | null
}

export interface TorrentListItem {
  id: number
  info_hash: string
  name: string | null
  output_folder: string
  total_pieces: number
  stats?: TorrentStats
}

export interface ListTorrentsResponse {
  torrents: TorrentListItem[]
}

export interface AddTorrentResponse {
  id: number | null
  details: TorrentDetails
  output_folder: string
  seen_peers?: string[]
}

export type ConnectionKind = "tcp" | "utp" | "socks"

export interface PeerCounters {
  incoming_connections: number
  fetched_bytes: number
  uploaded_bytes: number
  total_time_connecting_ms: number
  connection_attempts: number
  connections: number
  errors: number
  fetched_chunks: number
  downloaded_and_checked_pieces: number
  total_piece_download_ms: number
  times_stolen_from_me: number
  times_i_stole: number
}

export interface PeerStats {
  counters: PeerCounters
  state: string
  conn_kind: ConnectionKind | null
  client_name: string | null
}

export interface PeerStatsSnapshot {
  peers: Record<string, PeerStats>
}

export interface ConnectionStatSingle {
  attempts: number
  successes: number
  errors: number
}

export interface ConnectionStatsPerFamily {
  v4: ConnectionStatSingle
  v6: ConnectionStatSingle
}

export interface ConnectionStats {
  tcp: ConnectionStatsPerFamily
  utp: ConnectionStatsPerFamily
  socks: ConnectionStatsPerFamily
}

export interface SessionCounters {
  fetched_bytes: number
  uploaded_bytes: number
  blocked_incoming: number
  blocked_outgoing: number
}

export interface SessionStats {
  counters: SessionCounters
  peers: AggregatePeerStats
  connections: ConnectionStats
  download_speed: Speed
  upload_speed: Speed
  uptime_seconds: number
}

export interface LimitsConfig {
  upload_bps?: number | null
  download_bps?: number | null
}

export interface PeerConnectionOptions {
  connect_timeout?: number | null
  read_write_timeout?: number | null
  keep_alive_interval?: number | null
}

export interface AddTorrentOptions {
  paused?: boolean
  only_files_regex?: string | null
  only_files?: number[] | null
  overwrite?: boolean
  list_only?: boolean
  output_folder?: string | null
  sub_folder?: string | null
  initial_peers?: string[] | null
  peer_opts?: PeerConnectionOptions | null
}

export interface DhtStats {
  id?: string
  outstanding_requests?: number
  routing_table_size?: number
  routing_table_size_v4?: number
  routing_table_size_v6?: number
  seen_peers?: number
  is_persistent?: boolean
  [key: string]: unknown
}

export interface JSONLogLine {
  level: string
  timestamp: string
  target: string
  fields: {
    message?: string
    [key: string]: unknown
  }
}
