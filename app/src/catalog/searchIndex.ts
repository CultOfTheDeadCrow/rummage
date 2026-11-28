import type { IndexEntry } from '../data/types';

// Search follows Phase 1 D-08 / Phase 2 D-11: a plain substring of the set number or the name,
// ignoring case and accents, no fuzzy matching.

/**
 * NFD-normalise, drop combining marks, lower-case, and map typographic punctuation to plain:
 * curly apostrophes and quotes (U+2018, U+2019, U+201C, U+201D) and the en and em dash.
 */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-');
}

export interface SearchIndex {
  entries: IndexEntry[];
  /** One folded haystack per entry: setNum, a NUL, then the name. The NUL stops a query matching across the boundary. */
  haystacks: string[];
}

export function buildSearchIndex(entries: IndexEntry[]): SearchIndex {
  return {
    entries,
    haystacks: entries.map((e) => fold(e.setNum) + '\u0000' + fold(e.name)),
  };
}

export interface SearchResult {
  results: IndexEntry[];
  /** How many entries matched in all, including the ones beyond `limit`. */
  total: number;
}

// Results keep the index order (newest year first, ties in index order). An empty or
// whitespace-only query matches nothing.
export function searchSets(index: SearchIndex, query: string, limit = 50): SearchResult {
  const needle = fold(query.trim());
  if (needle === '') return { results: [], total: 0 };

  const results: IndexEntry[] = [];
  let total = 0;
  for (let i = 0; i < index.haystacks.length; i++) {
    if (index.haystacks[i].includes(needle)) {
      total++;
      if (results.length < limit) results.push(index.entries[i]);
    }
  }
  return { results, total };
}
