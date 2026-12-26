export interface SearchShardInfo {
  id: string;
  file: string;
  count: number;
  bytes: number;
  sha256: string;
}

export interface Manifest {
  version: number;
  generatedAt: string;
  driveFolder: string;
  buildMode: 'full' | 'incremental';
  shardSize: number;
  shardsCount?: number;
  mediaShardsCount?: number;
  smallChatBundles?: string[];
  mediaBundles?: string[];
  thumbPacks?: string[];
  thumbIndexFile?: string | null;
  thumbIndexBytes?: number;
  thumbIndexSha256?: string;
  totalChats: number;
  totalMessages: number;
  totalDeleted: number;
  totalEdited: number;
  totalMedia: number;
  totalCalls?: number;
  chatsFile: string;
  chatsBytes: number;
  chatsSha256: string;
  callsFile?: string;
  callsBytes?: number;
  callsSha256?: string;
  statsFile?: string;
  statsBytes?: number;
  statsSha256?: string;
  searchShards: SearchShardInfo[];
}

export interface VaultStatsSummary {
  generatedAt: string;
  firstMsgTs: number;
  lastMsgTs: number;
  totalChats: number;
  totalMessages: number;
  totalDeleted: number;
  totalEdited: number;
  totalMedia: number;
  totalCalls: number;
  byYear: Record<string, { total: number; deleted: number; media: number; fromMe: number }>;
  byHour: number[];
  mediaBreakdown: {
    photos: number;
    videos: number;
    audio: number;
    documents: number;
    stickers: number;
    gifs: number;
  };
  topChats: {
    chatId: number;
    name: string;
    isGroup: boolean;
    msgCount: number;
    deletedCount: number;
    mediaCount: number;
  }[];
  topReactions: { emoji: string; count: number }[];
}

export interface CallLogItem {
  id: number;
  chatId: number | null;
  name: string;
  ts: number;
  fromMe: boolean;
  video: boolean;
  duration: number;
  result: number;
  isGroup: boolean;
}

export interface ChatShardRef {
  id: string;
  file: string;
  bundleKey?: string;
  count: number;
  minTs: number;
  maxTs: number;
  bytes: number;
  sha256: string;
}

export type MediaCategory = 'media' | 'files' | 'links' | 'voice' | 'gifs' | 'starred' | 'deleted' | 'imports';

export type ImportBadgeMode = 'simple' | 'named';

export interface ImportBatchInfo {
  id: number;
  source: string;
  importedAt: number;
  mark: string;
  msgCount: number;
  mediaCount: number;
  minTs: number;
  maxTs: number;
}

export interface MediaShardRef {
  id: string;
  file: string;
  bundleKey?: string;
  count: number;
  bytes: number;
  sha256: string;
}

export interface ChatMediaCounts {
  media: number;
  files: number;
  links: number;
  voice: number;
  gifs: number;
  starred?: number;
  deleted: number;
}

export interface MediaIndexItem {
  id: number;
  ts: number;
  t: number;
  f: boolean;
  cats: MediaCategory[];
  s?: string;
  m?: MediaMeta;
  urls?: string[];
  vo?: boolean;
  star?: boolean;
  del?: boolean;
  delBy?: string;
  delAt?: number;
  imp?: boolean;
  tr?: string;
  cap?: string;
  txt?: string;
}

export interface ChatSummary {
  chatId: number;
  jid: string;
  name: string;
  isGroup: boolean;
  isNewsletter: boolean;
  isHidden: boolean;
  isArchived: boolean;
  sortTs: number;
  msgCount: number;
  deletedCount: number;
  editedCount: number;
  mediaCount: number;
  importedCount?: number;
  phoneCount?: number;
  importBatches?: ImportBatchInfo[];
  lastTs: number;
  lastMsgPreview: string;
  shards: ChatShardRef[];
  mediaCounts?: ChatMediaCounts;
  mediaShards?: MediaShardRef[];
}

export interface QuoteRef {
  k?: string | null;
  f: boolean;
  s: string;
  t: number;
  txt: string;
}

export interface ReactionItem {
  e: string;
  c: number;
  me: boolean;
}

export interface PollOption {
  n: string;
  v: number;
}

export interface LocationInfo {
  lat: number;
  lon: number;
  name: string;
}

export interface MediaMeta {
  path: string | null;
  name: string | null;
  mime: string | null;
  size: number;
  dur: number;
  w: number;
  h: number;
  hash: string | null;
  fromMe: boolean;
  driveId: string | null;
}

export interface ChatMessage {
  id: number;
  k?: string | null;
  ts: number;
  f: boolean;
  t: number;
  s?: string;
  txt?: string;
  cap?: string;
  tr?: string;
  star?: boolean;
  del?: boolean;
  delKind?: 'revoked' | 'vanished';
  delBy?: string;
  delAt?: number;
  ed?: number;
  revs?: { ts: number; txt: string }[];
  vo?: boolean;
  imp?: boolean;
  impB?: number;
  impMark?: string;
  q?: QuoteRef;
  rx?: ReactionItem[];
  poll?: PollOption[];
  loc?: LocationInfo;
  m?: MediaMeta;
}

export interface SearchEntry {
  id: number;
  c: number;
  t: number;
  f: number;
  s: string;
  b: string;
  d: number;
  st?: number;
}

export type ChatFilterTab = 'all' | 'personal' | 'groups' | 'archived' | 'hidden' | 'imported';
