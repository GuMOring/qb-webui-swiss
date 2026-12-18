export type TorrentState =
  | 'downloading'
  | 'forcedDL'
  | 'metaDL'
  | 'forcedMetaDL'
  | 'stalledDL'
  | 'queuedDL'
  | 'checkingDL'
  | 'allocating'
  | 'uploading'
  | 'forcedUP'
  | 'stalledUP'
  | 'queuedUP'
  | 'checkingUP'
  | 'checkingResumeData'
  | 'moving'
  | 'stoppedDL'
  | 'stoppedUP'
  | 'error'
  | 'missingFiles'
  | 'unknown';

export interface TorrentInfo {
  hash: string;
  infohash_v1: string;
  infohash_v2: string;
  name: string;
  size: number;
  progress: number; // 0..1
  dlspeed: number; // bytes/s
  upspeed: number; // bytes/s
  priority: number; // 0 if completed
  num_seeds: number;
  num_complete: number;
  num_leechs: number;
  num_incomplete: number;
  ratio: number;
  eta: number; // seconds, 8640000 = infinity
  state: TorrentState;
  category: string;
  tags: string[];
  save_path: string;
  added_on: number; // unix seconds
  completion_on: number;
  downloaded: number;
  uploaded: number;
  dl_limit: number; // bytes/s, 0 unlimited
  up_limit: number;
  tracker: string;
  availability: number;
  seq_dl: boolean;
  f_l_piece_prio: boolean;
  auto_tmm: boolean;
  error_msg?: string;
}

export interface TorrentProperties {
  save_path: string;
  creation_date: number;
  piece_size: number;
  pieces_num: number;
  pieces_have: number;
  comment: string;
  created_by: string;
  total_wasted: number;
  total_uploaded: number;
  total_downloaded: number;
  dl_speed_avg: number;
  up_speed_avg: number;
  dl_limit: number; // bytes/s, 0 unlimited
  up_limit: number; // bytes/s, 0 unlimited
  time_elapsed: number;
  seeding_time: number;
  nb_connections: number;
  nb_connections_limit: number;
  share_ratio: number;
  piece_states: number[]; // 0 missing, 1 downloading, 2 downloaded
}

export interface TrackerInfo {
  tier: number;
  url: string;
  status: 'working' | 'disabled' | 'updating' | 'error';
  status_label: string;
  num_peers: number;
  num_seeds: number;
  num_leeches: number;
  num_downloaded: number;
  msg: string;
  next_announce: string;
}

export interface PeerInfo {
  ip: string;
  port: number;
  country: string;
  client: string;
  flags: string;
  connection: string;
  progress: number;
  dl_speed: number;
  up_speed: number;
  downloaded: number;
  uploaded: number;
  relevance: number;
}

export interface TorrentFile {
  index: number;
  name: string;
  size: number;
  progress: number;
  priority: 0 | 1 | 6 | 7; // 0 ignore, 1 normal, 6 high, 7 maximal
  availability: number;
}

export interface SpeedSample {
  time: string;
  dl: number; // MiB/s
  up: number; // MiB/s
}

export interface CategoryInfo {
  name: string;
  savePath: string;
}

export interface ServerState {
  connection_status: 'connected' | 'firewalled' | 'disconnected';
  dht_nodes: number;
  dl_info_speed: number;
  dl_info_data: number;
  dl_rate_limit: number;
  up_info_speed: number;
  up_info_data: number;
  up_rate_limit: number;
  free_space_on_disk: number;
  use_alt_speed_limits: boolean;
  alltime_dl: number;
  alltime_ul: number;
  global_ratio: string;
}

export interface AppPreferences {
  // Downloads
  save_path: string;
  temp_path_enabled: boolean;
  temp_path: string;
  auto_tmm_enabled: boolean;
  torrent_content_layout: 'Original' | 'Subfolder' | 'NoSubfolder';
  preallocate_all: boolean;
  incomplete_files_ext: boolean;
  start_paused_enabled: boolean;
  add_to_top_of_queue: boolean;
  export_dir_enabled: boolean;
  export_dir: string;
  export_dir_fin_enabled: boolean;
  export_dir_fin: string;
  autorun_enabled: boolean;
  autorun_program: string;
  excluded_file_names_enabled: boolean;
  excluded_file_names: string;
  // Connection
  listen_port: number;
  upnp: boolean;
  bittorrent_protocol: 'TCP_uTP' | 'TCP' | 'uTP';
  max_connec: number;
  max_connec_per_torrent: number;
  max_uploads: number;
  max_uploads_per_torrent: number;
  proxy_type: 'None' | 'SOCKS5' | 'HTTP';
  proxy_ip: string;
  proxy_port: number;
  // Speed
  dl_limit: number; // KiB/s
  up_limit: number;
  alt_dl_limit: number;
  alt_up_limit: number;
  scheduler_enabled: boolean;
  limit_utp_rate: boolean;
  limit_tcp_overhead: boolean;
  limit_lan_peers: boolean;
  // BitTorrent
  dht: boolean;
  pex: boolean;
  lsd: boolean;
  encryption: 'Prefer' | 'ForceOn' | 'ForceOff';
  anonymous_mode: boolean;
  queueing_enabled: boolean;
  max_active_downloads: number;
  max_active_uploads: number;
  max_active_torrents: number;
  max_ratio_enabled: boolean;
  max_ratio: number;
  max_seeding_time_enabled: boolean;
  max_seeding_time: number;
  // WebUI
  web_ui_address: string;
  web_ui_port: number;
  web_ui_username: string;
  alternative_webui_enabled: boolean;
  alternative_webui_path: string;
  bypass_local_auth: boolean;
  web_ui_csrf_protection_enabled: boolean;
  web_ui_clickjacking_protection_enabled: boolean;
  web_ui_session_timeout: number;
  // RSS
  rss_processing_enabled: boolean;
  rss_refresh_interval: number;
  rss_max_articles_per_feed: number;
  rss_auto_downloading_enabled: boolean;
  // Advanced
  async_io_threads: number;
  hashing_threads: number;
  file_pool_size: number;
  disk_cache: number;
  send_buffer_watermark: number;
  socket_backlog_size: number;
  announce_to_all_trackers: boolean;
  announce_to_all_tiers: boolean;
  recheck_completed_torrents: boolean;
}

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type ThemeMode = ResolvedTheme;
export type ViewMode = 'editorial' | 'compact';
export type DensityMode = 'compact' | 'standard' | 'comfortable';
export type ViewportMode = 'mobile' | 'tablet' | 'desktop';
export type NavSection = 'torrents' | 'rss' | 'search' | 'settings' | 'logs';
export type MobileTab = 'torrents' | 'rss' | 'search' | 'more';
export type WaveSource = 'both' | 'dl' | 'up';
export type StatusFilter =
  | 'all'
  | 'downloading'
  | 'seeding'
  | 'completed'
  | 'stopped'
  | 'active'
  | 'inactive'
  | 'checking'
  | 'errored';
export type InspectorTab = 'general' | 'trackers' | 'peers' | 'files' | 'http' | 'speed';

export interface AppearanceSettings {
  appearanceVersion?: number;
  themePref: ThemePreference;
  defaultView: ViewMode;
  showWaveform: boolean;
  smartNameParsing: boolean;
  showRawFilename: boolean;
  defaultDensity: DensityMode;
  defaultWaveSource: WaveSource;
}

export interface AddTorrentPayload {
  urls: string;
  files: string[];
  rawFiles?: File[];
  savePath: string;
  category: string;
  tags: string;
  contentLayout: 'Original' | 'Subfolder' | 'NoSubfolder';
  dlLimit: number;
  upLimit: number;
  stopCondition: 'None' | 'MetadataReceived' | 'FilesChecked';
  autoTmm: boolean;
  startImmediately: boolean;
  skipChecking: boolean;
  sequentialDownload: boolean;
  firstLastPiecePrio: boolean;
}
