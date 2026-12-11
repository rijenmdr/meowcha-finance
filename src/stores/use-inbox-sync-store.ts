import { create } from "zustand";

interface InboxSyncState {
  syncing: boolean;
  setSyncing: (syncing: boolean) => void;
}

export const useInboxSyncStore = create<InboxSyncState>((set) => ({
  syncing: false,
  setSyncing: (syncing) => set({ syncing }),
}));
