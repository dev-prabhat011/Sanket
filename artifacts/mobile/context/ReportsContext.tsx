import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { normalizeNumber } from '@/lib/callerReputation';

/**
 * Reports the user filed during this session.
 *
 * Deliberately in-memory only: CallShield has no backend and no account, so a
 * report cannot actually reach other users. Keeping it in React state makes the
 * behaviour honest — the count the user just bumped stays bumped while the app
 * is open, and resets on a cold start rather than pretending it was synced.
 */
interface SessionReport {
  count: number;
  categoryId: string;
}

interface ReportsValue {
  /** Extra reports this user filed for a number during the session. */
  reportsFor: (number: string) => number;
  /** Category the user picked, or null when they never reported the number. */
  categoryFor: (number: string) => string | null;
  reportNumber: (number: string, categoryId: string) => void;
}

const ReportsContext = createContext<ReportsValue | null>(null);

export function ReportsProvider({ children }: { children: React.ReactNode }) {
  const [reports, setReports] = useState<Record<string, SessionReport>>({});

  const reportsFor = useCallback(
    (number: string) => reports[normalizeNumber(number)]?.count ?? 0,
    [reports],
  );

  const categoryFor = useCallback(
    (number: string) => reports[normalizeNumber(number)]?.categoryId ?? null,
    [reports],
  );

  const reportNumber = useCallback((number: string, categoryId: string) => {
    const key = normalizeNumber(number);
    setReports((prev) => ({
      ...prev,
      [key]: { count: (prev[key]?.count ?? 0) + 1, categoryId },
    }));
  }, []);

  const value = useMemo<ReportsValue>(
    () => ({ reportsFor, categoryFor, reportNumber }),
    [reportsFor, categoryFor, reportNumber],
  );

  return (
    <ReportsContext.Provider value={value}>{children}</ReportsContext.Provider>
  );
}

export function useReports(): ReportsValue {
  const ctx = useContext(ReportsContext);
  if (!ctx) {
    throw new Error('useReports must be used inside a ReportsProvider');
  }
  return ctx;
}
