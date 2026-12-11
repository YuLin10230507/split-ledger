type Listener = (payload: { type: string; groupId: string; timestamp: string }) => void;

class RealtimeHub {
  private channels = new Map<string, Set<Listener>>();

  subscribe(groupId: string, listener: Listener): () => void {
    let set = this.channels.get(groupId);
    if (!set) {
      set = new Set();
      this.channels.set(groupId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.channels.delete(groupId);
      }
    };
  }

  broadcast(groupId: string, type: string): void {
    const payload = { type, groupId, timestamp: new Date().toISOString() };
    const listeners = this.channels.get(groupId);
    if (!listeners) return;
    for (const listener of listeners) {
      try {
        listener(payload);
      } catch {
        // Ignore broken listener
      }
    }
  }
}

const globalForRealtime = globalThis as unknown as {
  __splitLedgerRealtime?: RealtimeHub;
};

export const realtimeHub =
  globalForRealtime.__splitLedgerRealtime ?? new RealtimeHub();

if (!globalForRealtime.__splitLedgerRealtime) {
  globalForRealtime.__splitLedgerRealtime = realtimeHub;
}
