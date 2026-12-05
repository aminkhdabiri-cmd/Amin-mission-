import { createInitialState, type BlockKey, type WorkspaceState } from "@/lib/mission-data";

const DATABASE_NAME = "amin-mission-1406";
const DATABASE_VERSION = 1;
const OBJECT_STORE = "workspace";
const WORKSPACE_KEY = "primary";
const WORKSPACE_FALLBACK_KEY = "amin-mission-1406:workspace";
const SETTINGS_KEY = "amin-mission-1406:settings";

export interface AppSettings {
  theme: "dark" | "light";
  sound: boolean;
  animations: boolean;
  examDate: string;
  blockTimes: Record<BlockKey, string>;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  sound: false,
  animations: true,
  examDate: "2027-06-22",
  blockTimes: {
    main: "۱۴:۰۰ تا ۱۶:۰۰",
    second: "۱۶:۲۰ تا ۱۷:۴۰",
    night: "۱۸:۰۰ تا ۲۰:۰۰",
  },
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB در این مرورگر در دسترس نیست."));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(OBJECT_STORE)) {
        database.createObjectStore(OBJECT_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("بازکردن IndexedDB ناموفق بود."));
    request.onblocked = () => reject(new Error("پایگاه محلی توسط زبانهٔ دیگری قفل شده است."));
  });
}

function isWorkspace(value: unknown): value is WorkspaceState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<WorkspaceState>;
  return candidate.version === 1
    && Array.isArray(candidate.tasks)
    && Array.isArray(candidate.sessions)
    && Array.isArray(candidate.mistakes)
    && Array.isArray(candidate.reports)
    && Array.isArray(candidate.activities)
    && typeof candidate.xp === "number";
}

function readFallback(): WorkspaceState | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(WORKSPACE_FALLBACK_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isWorkspace(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function loadWorkspace(): Promise<WorkspaceState> {
  try {
    const database = await openDatabase();
    const transaction = database.transaction(OBJECT_STORE, "readonly");
    const request = transaction.objectStore(OBJECT_STORE).get(WORKSPACE_KEY);
    const value = await new Promise<unknown>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("خواندن داده‌های برنامه ناموفق بود."));
    });
    database.close();
    if (isWorkspace(value)) return value;
    const fallback = readFallback();
    const initial = fallback ?? createInitialState();
    await saveToIndexedDB(initial).catch(() => undefined);
    return initial;
  } catch {
    const fallback = readFallback();
    return fallback ?? createInitialState();
  }
}

function saveToIndexedDB(state: WorkspaceState): Promise<void> {
  return openDatabase().then((database) => new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(OBJECT_STORE, "readwrite");
    transaction.objectStore(OBJECT_STORE).put(state, WORKSPACE_KEY);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      reject(transaction.error ?? new Error("ذخیره‌سازی IndexedDB ناموفق بود."));
    };
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("تراکنش ذخیره‌سازی لغو شد."));
    };
  }));
}

export async function saveWorkspace(state: WorkspaceState): Promise<void> {
  try {
    await saveToIndexedDB(state);
  } catch {
    // The browser fallback keeps the app usable when IndexedDB is restricted.
  }
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(WORKSPACE_FALLBACK_KEY, JSON.stringify(state));
    } catch {
      // IndexedDB remains the primary store if localStorage reaches its quota.
    }
  }
}

export function loadSettings(): AppSettings {
  if (typeof localStorage === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const saved = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      blockTimes: { ...DEFAULT_SETTINGS.blockTimes, ...saved.blockTimes },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Settings can be changed again when browser storage becomes available.
  }
}
