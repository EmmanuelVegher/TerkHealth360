// IndexedDB-backed persistent storage for scanned paper folder drafts.
// Handles 50–200+ scanned pages reliably without hitting localStorage's 5 MB limit.

const DB_NAME = 'ffh_record_migration_draft_db';
const STORE_NAME = 'drafts';
const DRAFT_KEY = 'active_folder_pages';
const CHECKPOINT_KEY = 'active_extraction_checkpoint';
const DB_VERSION = 1;

export interface ExtractionCheckpoint {
  completedPageIds: string[];
  mergedPatient: any;
  merged: Record<string, any[]>;
  firstExistingMatch: any;
  firstExistingFamily: any;
  lastConfidence: number;
  aiNotesParts: string[];
  completedBatches: number;
  totalBatches: number;
  savedAt: string;
}

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveScannedPagesDraft<T>(pages: T[]): Promise<void> {
  try {
    const db = await openDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({ pages, savedAt: new Date().toISOString() }, DRAFT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('[ScannedFolderStorage] Could not save draft:', err);
  }
}

export async function loadScannedPagesDraft<T>(): Promise<{ pages: T[]; savedAt?: string }> {
  try {
    const db = await openDraftDb();
    const record: any = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(DRAFT_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (record && Array.isArray(record.pages)) {
      return { pages: record.pages as T[], savedAt: record.savedAt };
    }
  } catch (err) {
    console.warn('[ScannedFolderStorage] Could not load draft:', err);
  }
  return { pages: [] };
}

export async function clearScannedPagesDraft(): Promise<void> {
  try {
    const db = await openDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(DRAFT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('[ScannedFolderStorage] Could not clear draft:', err);
  }
}

export async function saveExtractionCheckpoint(checkpoint: ExtractionCheckpoint): Promise<void> {
  try {
    const db = await openDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({ ...checkpoint, savedAt: new Date().toISOString() }, CHECKPOINT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('[ScannedFolderStorage] Could not save extraction checkpoint:', err);
  }
}

export async function loadExtractionCheckpoint(): Promise<ExtractionCheckpoint | null> {
  try {
    const db = await openDraftDb();
    const record: any = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(CHECKPOINT_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (record && Array.isArray(record.completedPageIds)) {
      return record as ExtractionCheckpoint;
    }
  } catch (err) {
    console.warn('[ScannedFolderStorage] Could not load extraction checkpoint:', err);
  }
  return null;
}

export async function clearExtractionCheckpoint(): Promise<void> {
  try {
    const db = await openDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(CHECKPOINT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('[ScannedFolderStorage] Could not clear extraction checkpoint:', err);
  }
}
