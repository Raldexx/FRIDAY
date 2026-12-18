// Storage Analyzer: the shapes Rust sends (disk_scan.rs) and the small helpers around them.

export interface FolderSize { name: string; path: string; bytes: number; files: number }
export interface TypeSize   { ext: string; bytes: number; files: number }
export interface BigFile    { path: string; bytes: number }

export interface ScanResult {
  root:               string;
  total_bytes:        number;
  total_files:        number;
  folders:            FolderSize[];
  root_files_bytes:   number;
  root_files_count:   number;
  types:              TypeSize[];
  other_types_bytes:  number;
  other_types_files:  number;
  biggest:            BigFile[];
  skipped_folders:    number;
  elapsed_ms:         number;
}

export interface ScanStatus {
  state:  'idle' | 'running' | 'done' | 'cancelled' | 'failed';
  root:   string;
  dirs:   number;
  files:  number;
  bytes:  number;
  error:  string | null;
  result: ScanResult | null;
}

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];

/** A size in bytes as short text: "512 B", "1.5 KB", "3.2 GB". */
export function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) { value /= 1024; unit++; }
  return unit === 0 ? `${Math.round(value)} B` : `${value.toFixed(1)} ${UNITS[unit]}`;
}

/** How much of the whole a part is, 0 to 100, for the width of a bar. */
export function percent(part: number, total: number): number {
  if (!(total > 0) || !(part > 0)) return 0;
  return Math.min(100, (part / total) * 100);
}

/** The folder that contains `path`, or null when `path` is already a top (a drive or a share). */
export function parentPath(path: string): string | null {
  const trimmed = path.replace(/[\\/]+$/, '');
  const match = /^(.*)[\\/][^\\/]+$/.exec(trimmed);
  if (!match) return null;                        // "C:" (a drive) or a single name
  const parent = match[1];
  if (/^[\\/]{2}[^\\/]+$/.test(parent)) return null; // "\\server\share" has no parent
  const sep = path.includes('\\') ? '\\' : '/';
  if (parent === '') return sep;                  // "/home" -> "/"
  return /^[A-Za-z]:$/.test(parent) ? parent + sep : parent; // "C:" -> "C:\"
}

/** The last part of a path: the file or folder name. */
export function baseName(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '');
  const match = /[^\\/]+$/.exec(trimmed);
  return match ? match[0] : path;
}

/** A file type as ".txt", or the given text for files that have no extension. */
export function typeLabel(ext: string, noExtension: string): string {
  return ext === '' ? noExtension : `.${ext}`;
}
