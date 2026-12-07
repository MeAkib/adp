import { XMLParser } from 'fast-xml-parser';

/** Shared XML parser settings: keep every value as a string, attributes without prefix. */
export function createParser(arrayTags: string[]): XMLParser {
  const arrays = new Set(arrayTags);
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    parseAttributeValue: false,
    parseTagValue: false,
    trimValues: false,
    isArray: (name) => arrays.has(name),
  });
}

/**
 * Read the text of a parsed node, including text split around child elements.
 * Attributes have no prefix, so string values are only taken from text keys:
 * "#text" (mixed content) and "t" (Excel text runs). Child objects are walked.
 */
const TEXT_KEYS = new Set(['#text', 't']);
export function textOf(node: unknown): string {
  if (node === undefined || node === null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'object') {
    let out = '';
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (TEXT_KEYS.has(k) || typeof v === 'object') out += textOf(v);
    }
    return out;
  }
  return '';
}

export const asArray = <T>(v: T | T[] | undefined | null): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

const NAMED: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Turn draw.io HTML labels into plain text: <br> → space, tags removed, entities decoded. */
export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(div|p|li)>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return NAMED[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}
