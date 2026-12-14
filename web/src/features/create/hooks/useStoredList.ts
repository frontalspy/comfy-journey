import { useState } from "react";
import { readStored, writeStored } from "../../../storage";

export interface StoredList<T> {
  items: T[];
  /** Applies `change` to the freshest stored list and saves it; false when `change` refused. */
  update: (change: (current: T[]) => T[] | undefined) => boolean;
}

/** A list kept in localStorage: read when the component mounts, written through on every change. */
export function useStoredList<T>(
  key: string,
  parse: (raw: unknown) => T[] | undefined,
): StoredList<T> {
  const [items, setItems] = useState<T[]>(() => readStored(key, parse) ?? []);
  return {
    items,
    update: (change) => {
      // Re-read first: another screen (the Create bar recording history) may have written since.
      const next = change(readStored(key, parse) ?? []);
      if (!next) return false;
      writeStored(key, next);
      setItems(next);
      return true;
    },
  };
}
