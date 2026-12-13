import { useCallback, useEffect, useMemo, useState } from 'react';
import { compileBook, defaultBooks, type Book } from '../books/bookIndex';
import { deleteBook, loadBooks, saveBook } from '../storage/repos';

/** `bothSides`: look up the opponent's moves of each line too (co-analysis board). */
export function useBooks(enabled: Record<string, boolean>, bothSides = false) {
  const [books, setBooks] = useState<Book[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadBooks()
      .then(setBooks)
      .catch((e) => {
        // IndexedDB unavailable: fall back to the built-in books in memory.
        setError(`Bücher konnten nicht lokal gespeichert werden: ${(e as Error).message}`);
        setBooks(defaultBooks());
      });
  }, []);

  const compiledAll = useMemo(() => books.map((b) => compileBook(b)), [books]);
  const compiled = useMemo(
    () => (bothSides ? books.map((b) => compileBook(b, true)) : compiledAll).filter((c) => enabled[c.id] !== false),
    [books, compiledAll, enabled, bothSides],
  );

  const upsert = useCallback((b: Book) => {
    setBooks((prev) => {
      const i = prev.findIndex((x) => x.id === b.id);
      return i >= 0 ? prev.map((x) => (x.id === b.id ? b : x)) : [...prev, b];
    });
    saveBook(b).catch((e) => setError((e as Error).message));
  }, []);

  const remove = useCallback((id: string) => {
    setBooks((prev) => prev.filter((b) => b.id !== id));
    deleteBook(id).catch((e) => setError((e as Error).message));
  }, []);

  const restoreDefaults = useCallback(() => {
    for (const b of defaultBooks()) upsert(b);
  }, [upsert]);

  return { books, compiled, compiledAll, upsert, remove, restoreDefaults, error };
}
