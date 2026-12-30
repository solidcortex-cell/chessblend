import { useCallback, useRef, useState } from 'react';

/** A list kept in React state and written to browser storage on every change. */
export function useStoredList<T>(read: () => T[], write: (list: T[]) => void) {
  const [list, setList] = useState<T[]>(read);
  const latest = useRef(list);
  const update = useCallback((change: (prev: T[]) => T[]) => {
    const next = change(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    write(next);
    setList(next);
  }, [write]);
  return [list, update] as const;
}
