type Listener = (payload: { type: string; groupId: string; timestamp: string }) => void;

export interface UserRealtimeEvent {
  type: string;
  userId: string;
  timestamp: string;
  meta?: Record<string, unknown>;
}

type UserListener = (payload: UserRealtimeEvent) => void;

class RealtimeHub {
  private channels = new Map<string, Set<Listener>>();
  private userChannels = new Map<string, Set<UserListener>>();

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

  broadcastAllGroups(type: string): void {
    const timestamp = new Date().toISOString();
    for (const [groupId, listeners] of this.channels.entries()) {
      const payload = { type, groupId, timestamp };
      for (const listener of listeners) {
        try {
          listener(payload);
        } catch {
          // Ignore broken listener
        }
      }
    }
  }

  subscribeUser(userId: string, listener: UserListener): () => void {
    let set = this.userChannels.get(userId);
    if (!set) {
      set = new Set();
      this.userChannels.set(userId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.userChannels.delete(userId);
      }
    };
  }

  broadcastUser(userId: string, type: string, meta?: Record<string, unknown>): void {
    const payload: UserRealtimeEvent = {
      type,
      userId,
      timestamp: new Date().toISOString(),
      meta,
    };
    const listeners = this.userChannels.get(userId);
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
