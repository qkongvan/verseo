
import { SavedArticleRecord, AppState } from "../types";

const STORAGE_KEY = 'seo_master_history_v1';
const APP_STATE_KEY = 'seo_master_app_state_v1';

export const saveArticleToStorage = (record: SavedArticleRecord) => {
  try {
    const existing = getSavedArticlesFromStorage();
    // Prevent strict duplicates (same ID)
    const filtered = existing.filter(item => item.id !== record.id);
    // Add new record to the top
    const updated = [record, ...filtered];
    // Limit storage to last 100 articles (increased for better cluster history)
    const limited = updated.slice(0, 100);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(limited));
  } catch (error) {
    console.error("Failed to save article to local storage", error);
  }
};

export const getSavedArticlesFromStorage = (): SavedArticleRecord[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch (error) {
    console.error("Failed to load articles from local storage", error);
    return [];
  }
};

export const deleteArticleFromStorage = (id: string) => {
  try {
    const existing = getSavedArticlesFromStorage();
    const updated = existing.filter(item => item.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    return updated;
  } catch (error) {
    console.error("Failed to delete article", error);
    return [];
  }
};

// --- History Import/Export Logic ---

export const exportHistoryJSON = () => {
  const data = getSavedArticlesFromStorage();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `seo-master-history-${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const importHistoryJSON = (jsonString: string): boolean => {
  try {
    const data = JSON.parse(jsonString);
    if (!Array.isArray(data)) return false;
    
    const existing = getSavedArticlesFromStorage();
    const existingIds = new Set(existing.map(a => a.id));
    
    // Merge only non-duplicate IDs
    const newArticles = data.filter((a: any) => a.id && !existingIds.has(a.id));
    const merged = [...newArticles, ...existing].slice(0, 100);
    
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    return true;
  } catch (e) {
    console.error("Import failed", e);
    return false;
  }
};

// --- App State Persistence ---

export const saveAppStateToStorage = (state: AppState) => {
  try {
    // We don't save loading states or errors
    const stateToSave = {
      ...state,
      isLoading: false,
      error: null
    };
    localStorage.setItem(APP_STATE_KEY, JSON.stringify(stateToSave));
  } catch (error) {
    console.error("Failed to save app state", error);
  }
};

export const getAppStateFromStorage = (): AppState | null => {
  try {
    const raw = localStorage.getItem(APP_STATE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (error) {
    console.error("Failed to load app state", error);
    return null;
  }
};
