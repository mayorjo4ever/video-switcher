import { useCallback, useEffect, useState } from 'react';
import type { Hymn, BibleVerse } from './types';
import { parseHymnLibrary } from './hymnLibrary';
import { parseBibleLibrary } from './bibleLibrary';

const HYMN_PATH_KEY = 'contentLibrary.hymnFilePath';
const BIBLE_PATH_KEY = 'contentLibrary.bibleFilePath';

export function useContentLibrary() {
  const [hymns, setHymns] = useState<Hymn[]>([]);
  const [bible, setBible] = useState<BibleVerse[]>([]);
  const [hymnError, setHymnError] = useState<string | null>(null);
  const [bibleError, setBibleError] = useState<string | null>(null);
  const [loadingHymns, setLoadingHymns] = useState(false);
  const [loadingBible, setLoadingBible] = useState(false);

  // Auto-reload whichever files were picked last time, so the user doesn't
  // have to re-import on every launch.
  useEffect(() => {
    const hymnPath = localStorage.getItem(HYMN_PATH_KEY);
    const biblePath = localStorage.getItem(BIBLE_PATH_KEY);

    if (hymnPath) {
      window.library.readFile(hymnPath).then((file) => {
        if (!file) return;
        try {
          setHymns(parseHymnLibrary(JSON.parse(file.content)));
        } catch (err) {
          setHymnError(err instanceof Error ? err.message : 'Failed to parse hymn file');
        }
      });
    }
    if (biblePath) {
      window.library.readFile(biblePath).then((file) => {
        if (!file) return;
        try {
          setBible(parseBibleLibrary(JSON.parse(file.content)));
        } catch (err) {
          setBibleError(err instanceof Error ? err.message : 'Failed to parse Bible file');
        }
      });
    }
  }, []);

  const importHymns = useCallback(async () => {
    setLoadingHymns(true);
    setHymnError(null);
    try {
      const file = await window.library.pickFile('Select hymn library JSON');
      if (!file) return;
      const parsed = parseHymnLibrary(JSON.parse(file.content));
      setHymns(parsed);
      localStorage.setItem(HYMN_PATH_KEY, file.path);
    } catch (err) {
      setHymnError(err instanceof Error ? err.message : 'Failed to load hymn file');
    } finally {
      setLoadingHymns(false);
    }
  }, []);

  const importBible = useCallback(async () => {
    setLoadingBible(true);
    setBibleError(null);
    try {
      const file = await window.library.pickFile('Select Bible JSON');
      if (!file) return;
      const parsed = parseBibleLibrary(JSON.parse(file.content));
      setBible(parsed);
      localStorage.setItem(BIBLE_PATH_KEY, file.path);
    } catch (err) {
      setBibleError(err instanceof Error ? err.message : 'Failed to load Bible file');
    } finally {
      setLoadingBible(false);
    }
  }, []);

  return {
    hymns,
    bible,
    hymnError,
    bibleError,
    loadingHymns,
    loadingBible,
    importHymns,
    importBible,
  };
}
