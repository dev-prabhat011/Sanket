import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  clearCalls,
  loadCalls,
  saveCalls,
  sortNewestFirst,
  type CallRecord,
} from '@/lib/callStorage';

interface CallHistoryValue {
  calls: CallRecord[];
  loading: boolean;
  /** Prepend a finished call and persist the new log. */
  addCall: (call: CallRecord) => Promise<void>;
  getCall: (id: string) => CallRecord | undefined;
  resetHistory: () => Promise<void>;
}

const CallHistoryContext = createContext<CallHistoryValue | null>(null);

export function CallHistoryProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Hydrate from AsyncStorage once on mount (seeds demo history first run).
  useEffect(() => {
    let active = true;
    loadCalls().then((stored) => {
      if (!active) return;
      setCalls(stored);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const addCall = useCallback(async (call: CallRecord) => {
    // Update React state immediately so Recents feels instant, then write
    // the same array to disk so it survives an app reload.
    let next: CallRecord[] = [];
    setCalls((prev) => {
      next = sortNewestFirst([call, ...prev]);
      return next;
    });
    await saveCalls(next);
  }, []);

  const resetHistory = useCallback(async () => {
    await clearCalls();
    setLoading(true);
    const reseeded = await loadCalls();
    setCalls(reseeded);
    setLoading(false);
  }, []);

  const getCall = useCallback(
    (id: string) => calls.find((call) => call.id === id),
    [calls],
  );

  const value = useMemo<CallHistoryValue>(
    () => ({ calls, loading, addCall, getCall, resetHistory }),
    [calls, loading, addCall, getCall, resetHistory],
  );

  return (
    <CallHistoryContext.Provider value={value}>
      {children}
    </CallHistoryContext.Provider>
  );
}

export function useCallHistory(): CallHistoryValue {
  const ctx = useContext(CallHistoryContext);
  if (!ctx) {
    throw new Error('useCallHistory must be used inside a CallHistoryProvider');
  }
  return ctx;
}
