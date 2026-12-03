import type { Chapter, Character, EntityKind, Note, ResolvedEntity, ResolverMap, Storyline } from "../types";

export interface WikiToken {
  name: string;
  start: number;
  end: number;
  raw: string;
}

export interface WikiOccurrence extends WikiToken {
  blockId: string;
  blockIndex: number;
  snippet: string;
}

export interface BlockText {
  blockId: string;
  blockIndex: number;
  text: string;
}

type JsonValue = unknown;
type JsonRecord = Record<string, JsonValue>;

const WIKI_PATTERN = /\[\[([^\]\n]+?)\]\]/g;

function asRecord(value: JsonValue): JsonRecord | null {
  return typeof value === "object" && value !== null ? (value as JsonRecord) : null;
}

/** Reconstructs inline content as plain text, preserving wiki tokens. */
export function inlineContentToText(content: JsonValue): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) {
    const record = asRecord(content);
    if (!record) return "";
    if (record.type === "wikiLink") {
      const props = asRecord(record.props);
      return `[[${typeof props?.name === "string" ? props.name : ""}]]`;
    }
    if (record.type === "text" && typeof record.text === "string") return record.text;
    if (record.content !== undefined) return inlineContentToText(record.content);
    return "";
  }
  return content.map((item) => inlineContentToText(item)).join("");
}

export function parseBody(body: string): JsonRecord[] {
  try {
    const parsed: JsonValue = JSON.parse(body);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((block): block is JsonRecord => asRecord(block) !== null);
  } catch {
    return [];
  }
}

export function blockToPlainText(block: JsonRecord): string {
  const own = inlineContentToText(block.content);
  const children = Array.isArray(block.children)
    ? block.children
        .map((child) => {
          const record = asRecord(child);
          return record ? blockToPlainText(record) : "";
        })
        .filter(Boolean)
        .join("\n")
    : "";
  return [own, children].filter((part) => part.length > 0).join("\n");
}

/** Top-level block text, one entry per block, preserving block ids. */
export function blockTexts(body: string): BlockText[] {
  return parseBody(body).map((block, index) => ({
    blockId: typeof block.id === "string" ? block.id : `block-${index}`,
    blockIndex: index,
    text: blockToPlainText(block),
  }));
}

export function blocksToPlainText(body: string): string {
  const blocks = parseBody(body);
  return blocks
    .map((block) => blockToPlainText(block))
    .filter((text) => text.length > 0)
    .join("\n");
}

export function stripWikiTokens(text: string): string {
  return text.replace(WIKI_PATTERN, "$1");
}

export function countWords(text: string): number {
  const plain = stripWikiTokens(text).replace(/\[\[|\]\]/g, " ");
  const matches = plain.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu);
  return matches ? matches.length : 0;
}

export function chapterWordCount(body: string): number {
  return countWords(blocksToPlainText(body));
}

/** Journal word count excludes the inserted date-heading blocks. */
export function journalWordCount(body: string): number {
  const blocks = parseBody(body).filter((block) => {
    const id = typeof block.id === "string" ? block.id : "";
    return !(block.type === "heading" && id.startsWith("journal-heading-"));
  });
  return countWords(
    blocks
      .map((block) => blockToPlainText(block))
      .filter(Boolean)
      .join("\n"),
  );
}

export function readingMinutes(words: number): number {
  return words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0;
}

export function findWikiTokens(text: string): WikiToken[] {
  const tokens: WikiToken[] = [];
  WIKI_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = WIKI_PATTERN.exec(text)) !== null) {
    const name = match[1].trim();
    if (!name) continue;
    tokens.push({
      name,
      start: match.index,
      end: match.index + match[0].length,
      raw: match[0],
    });
  }
  return tokens;
}

export function snippetAround(
  text: string,
  start: number,
  end: number,
  radius = 52,
): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const from = Math.max(0, start - radius);
  const to = Math.min(text.length, end + radius);
  let snippet = text.slice(from, to).replace(/\s+/g, " ").trim();
  if (from > 0) snippet = `…${snippet}`;
  if (to < text.length) snippet = `${snippet}…`;
  return snippet;
}

export function extractWikiOccurrences(body: string): WikiOccurrence[] {
  const occurrences: WikiOccurrence[] = [];
  for (const block of blockTexts(body)) {
    for (const token of findWikiTokens(block.text)) {
      occurrences.push({
        ...token,
        blockId: block.blockId,
        blockIndex: block.blockIndex,
        snippet: snippetAround(block.text, token.start, token.end),
      });
    }
  }
  return occurrences;
}

export function buildResolver(
  characters: Character[],
  notes: Note[],
  storylines: Storyline[],
): ResolverMap {
  const map: ResolverMap = new Map();
  const add = (kind: EntityKind, id: string, name: string) => {
    const normalized = name.trim().toLocaleLowerCase();
    if (!normalized || map.has(normalized)) return;
    map.set(normalized, { id, kind, name: name.trim() });
  };
  characters.forEach((character) => add("character", character.id, character.name));
  notes.forEach((note) => add("note", note.id, note.title));
  storylines.forEach((storyline) => add("storyline", storyline.id, storyline.title));
  return map;
}

export function resolveName(map: ResolverMap, name: string): ResolvedEntity | undefined {
  return map.get(name.trim().toLocaleLowerCase());
}

export interface ChapterAnalysis {
  chapter: Chapter;
  text: string;
  words: number;
  occurrences: WikiOccurrence[];
  broken: WikiOccurrence[];
}

export function analyzeChapter(chapter: Chapter, resolver: ResolverMap): ChapterAnalysis {
  const text = blocksToPlainText(chapter.body);
  const occurrences = extractWikiOccurrences(chapter.body);
  return {
    chapter,
    text,
    words: countWords(text),
    occurrences,
    broken: occurrences.filter((occurrence) => !resolveName(resolver, occurrence.name)),
  };
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-word, case-insensitive occurrence counting. */
export function countNameMentions(text: string, name: string): number {
  const needle = name.trim();
  if (!needle) return 0;
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])${escapeRegExp(needle)}(?![\\p{L}\\p{N}_])`,
    "giu",
  );
  return text.match(pattern)?.length ?? 0;
}

export function makeSearchSnippet(
  fields: Array<{ text: string; prefix?: string }>,
  query: string,
  radius = 66,
): string {
  const normalized = query.trim().toLocaleLowerCase();
  for (const field of fields) {
    const haystack = field.text;
    const index = haystack.toLocaleLowerCase().indexOf(normalized);
    if (index >= 0) {
      const snippet = snippetAround(haystack, index, index + normalized.length, radius);
      return field.prefix ? `${field.prefix}${snippet}` : snippet;
    }
  }
  const first = fields.find((field) => field.text.trim().length > 0);
  if (!first) return "";
  const snippet = first.text.replace(/\s+/g, " ").trim().slice(0, radius * 2);
  return first.prefix ? `${first.prefix}${snippet}` : snippet;
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

export function highlightSegments(text: string, query: string): HighlightSegment[] {
  const needle = query.trim();
  if (!needle) return [{ text, match: false }];
  const parts: HighlightSegment[] = [];
  const pattern = new RegExp(escapeRegExp(needle), "gi");
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index), match: false });
    }
    parts.push({ text: match[0], match: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), match: false });
  }
  return parts.length ? parts : [{ text, match: false }];
}

export function formatRelativeTime(timestamp: number): string {
  if (!timestamp) return "Not opened yet";
  const now = Date.now();
  const diff = now - timestamp;
  if (diff < 60_000) return "Just now";
  if (diff < 3_600_000) {
    const minutes = Math.floor(diff / 60_000);
    return `${minutes} min ago`;
  }
  const date = new Date(timestamp);
  const today = new Date();
  const sameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate();
  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  if (sameDay) return `Today, ${time}`;
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const sameAsYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (sameAsYesterday) return `Yesterday, ${time}`;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function sortByUpdatedDesc<T extends { updated: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.updated - a.updated);
}

export function ordinal(value: number): string {
  const mod100 = value % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
  switch (value % 10) {
    case 1:
      return `${value}st`;
    case 2:
      return `${value}nd`;
    case 3:
      return `${value}rd`;
    default:
      return `${value}th`;
  }
}
