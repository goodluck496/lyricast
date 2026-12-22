import { Pipe, PipeTransform } from '@angular/core';
import { tokenizeSearchQuery } from '@lyri-cast/common';

export type HighlightMode = '' | 'full' | 'song' | 'bible' | string;

export interface HighlightMatchPlan {
  plainText: string;
  matchStart: number;
  matchEnd: number;
  highlightRegex: RegExp;
}

const CYRILLIC_TO_HOMOGLYPH_PATTERN: Record<string, string> = {
  а: '[аa]',
  в: '[вb]',
  е: '[еёeë]',
  к: '[кk]',
  м: '[мm]',
  н: '[нh]',
  о: '[оo]',
  р: '[рp]',
  с: '[сc]',
  т: '[тt]',
  у: '[уy]',
  х: '[хx]',
  ө: '[өѳ]',
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildNormalizedTokenPattern(token: string): string {
  return Array.from(token)
    .map((ch) => CYRILLIC_TO_HOMOGLYPH_PATTERN[ch] ?? escapeRegExp(ch))
    .join('');
}

function buildNormalizedPhraseRegex(tokens: readonly string[]): RegExp | null {
  if (tokens.length === 0) {
    return null;
  }

  if (tokens.length > 1) {
    const phrase = tokens
      .map((token) => buildNormalizedTokenPattern(token))
      .join('(?:[\\s\\p{P}\\p{S}\\u00A0\\u202F]+)');
    return new RegExp(phrase, 'igu');
  }

  return new RegExp(buildNormalizedTokenPattern(tokens[0]), 'igu');
}

function buildNormalizedTermsRegex(tokens: readonly string[]): RegExp | null {
  if (tokens.length <= 1) {
    return null;
  }

  const uniqueTokens = Array.from(new Set(tokens)).sort(
    (a, b) => b.length - a.length
  );
  const pattern = uniqueTokens
    .map((token) => buildNormalizedTokenPattern(token))
    .join('|');
  return new RegExp(`(?:${pattern})`, 'igu');
}

function wrapWithUnicodeWordBoundaries(pattern: string): string {
  // JS \b doesn't work well with Cyrillic. Use Unicode property escapes.
  // Treat letters/numbers/underscore as "word" characters.
  const wordChar = '[\\p{L}\\p{N}_]';
  return `(?<!${wordChar})${pattern}(?!${wordChar})`;
}

function buildDefaultRegex(
  searchTerm: string,
  type: HighlightMode = ''
): RegExp | null {
  const normalized = (searchTerm ?? '').trim();
  if (!normalized) return null;

  const terms = normalized.split(/\s+/g).filter(Boolean);

  if (type === 'full') {
    const escaped = escapeRegExp(normalized);
    return new RegExp(wrapWithUnicodeWordBoundaries(`(${escaped})`), 'igu');
  }

  if (terms.length > 1) {
    const escapedTerms = terms.map((t) => escapeRegExp(t));
    // allow whitespace and punctuation between terms (backend search normalizes punctuation)
    const phrase = escapedTerms.join('(?:[\\s\\p{P}\\p{S}]+)');
    return new RegExp(phrase, 'igu');
  }

  return new RegExp(escapeRegExp(normalized), 'igu');
}

function buildPhraseLocateRegex(searchTerm: string): RegExp | null {
  const normalized = (searchTerm ?? '').trim();
  if (!normalized) return null;

  const terms = normalized.split(/\s+/g).filter(Boolean);
  if (terms.length <= 1) return null;

  const escapedTerms = terms.map((t) => escapeRegExp(t));
  const phrase = escapedTerms.join('(?:[\\s\\p{P}\\p{S}]+)');
  return new RegExp(phrase, 'igu');
}

function buildTermsFallbackRegex(searchTerm: string): RegExp | null {
  const normalized = (searchTerm ?? '').trim();
  if (!normalized) return null;

  const terms = normalized.split(/\s+/g).filter(Boolean);
  if (terms.length <= 1) return null;

  const escaped = terms.map((t) => escapeRegExp(t)).join('|');
  return new RegExp(`(?:${escaped})`, 'igu');
}

function execFirstMatch(regex: RegExp, text: string): RegExpExecArray | null {
  regex.lastIndex = 0;
  return regex.exec(text);
}

export function isNormalizedHighlightMode(type: HighlightMode): boolean {
  return type === 'song' || type === 'bible';
}

export function locateHighlightMatch(
  plainText: string,
  searchTerm: string,
  type: HighlightMode = ''
): HighlightMatchPlan | null {
  if (!plainText || !searchTerm) {
    return null;
  }

  const normalizedMode = isNormalizedHighlightMode(type);
  const normalizedTokens = normalizedMode ? tokenizeSearchQuery(searchTerm) : [];
  const trimmedSearch = searchTerm.trim();
  const terms = trimmedSearch.split(/\s+/g).filter(Boolean);

  const regex = normalizedMode
    ? buildNormalizedPhraseRegex(normalizedTokens)
    : buildDefaultRegex(searchTerm, type);
  if (!regex) {
    return null;
  }

  const phraseLocateRegex = normalizedMode
    ? normalizedTokens.length > 1
      ? regex
      : null
    : type !== 'full'
      ? buildPhraseLocateRegex(searchTerm)
      : null;

  const termsHighlightRegex = normalizedMode
    ? buildNormalizedTermsRegex(normalizedTokens)
    : type !== 'full' && terms.length > 1
      ? buildTermsFallbackRegex(searchTerm)
      : null;

  let locateRegex = phraseLocateRegex ?? regex;
  let highlightRegex: RegExp = termsHighlightRegex ?? locateRegex;
  let execMatch = execFirstMatch(locateRegex, plainText);

  if (!execMatch) {
    const fallbackRegex = normalizedMode
      ? termsHighlightRegex
      : buildTermsFallbackRegex(searchTerm);
    if (fallbackRegex) {
      execMatch = execFirstMatch(fallbackRegex, plainText);
      locateRegex = fallbackRegex;
      highlightRegex = fallbackRegex;
    }
  }

  if (!execMatch || execMatch[0].length === 0) {
    return null;
  }

  return {
    plainText,
    matchStart: execMatch.index,
    matchEnd: execMatch.index + execMatch[0].length,
    highlightRegex,
  };
}

export function computeSliceWindow(
  textLength: number,
  matchStart: number,
  matchEnd: number,
  maxStringLength: number
): { sliceStart: number; sliceEnd: number } {
  const safeLimit = Math.max(1, maxStringLength);
  if (textLength <= safeLimit) {
    return { sliceStart: 0, sliceEnd: textLength };
  }

  const matchLen = Math.max(0, matchEnd - matchStart);
  if (matchLen >= safeLimit) {
    const sliceStart = Math.max(0, Math.min(matchStart, textLength - safeLimit));
    return {
      sliceStart,
      sliceEnd: Math.min(textLength, sliceStart + safeLimit),
    };
  }

  const contextBudget = safeLimit - matchLen;
  const before = Math.floor(contextBudget / 2);
  let sliceStart = Math.max(0, matchStart - before);
  let sliceEnd = Math.min(textLength, sliceStart + safeLimit);

  if (sliceEnd - sliceStart < safeLimit) {
    sliceStart = Math.max(0, sliceEnd - safeLimit);
  }

  return { sliceStart, sliceEnd };
}

function collectTextNodes(root: Node): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    if (current instanceof Text) {
      nodes.push(current);
    }
    current = walker.nextNode();
  }
  return nodes;
}

function resolveTextBoundary(
  textNodes: readonly Text[],
  targetOffset: number,
  isEnd: boolean
): { node: Text; offset: number } | null {
  if (textNodes.length === 0) {
    return null;
  }

  let consumed = 0;
  for (const node of textNodes) {
    const len = node.data.length;
    const within = isEnd
      ? targetOffset <= consumed + len
      : targetOffset < consumed + len;
    if (within) {
      return {
        node,
        offset: Math.max(0, Math.min(len, targetOffset - consumed)),
      };
    }
    consumed += len;
  }

  const last = textNodes[textNodes.length - 1];
  return { node: last, offset: last.data.length };
}

export function highlightTextNodesInElement(
  container: HTMLElement,
  highlightRegex: RegExp,
  htmlClass: string
): void {
  const textNodes = collectTextNodes(container);

  for (const textNode of textNodes) {
    const text = textNode.data;
    if (!text) {
      continue;
    }

    highlightRegex.lastIndex = 0;
    let match = highlightRegex.exec(text);
    if (!match) {
      continue;
    }

    const fragment = document.createDocumentFragment();
    let lastIndex = 0;

    while (match) {
      const matchedText = match[0];
      if (matchedText.length === 0) {
        highlightRegex.lastIndex += 1;
        match = highlightRegex.exec(text);
        continue;
      }

      if (match.index > lastIndex) {
        fragment.appendChild(
          document.createTextNode(text.slice(lastIndex, match.index))
        );
      }

      const span = document.createElement('span');
      span.className = htmlClass;
      span.textContent = matchedText;
      fragment.appendChild(span);

      lastIndex = match.index + matchedText.length;
      match = highlightRegex.exec(text);
    }

    if (lastIndex < text.length) {
      fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
    }

    textNode.parentNode?.replaceChild(fragment, textNode);
  }
}

export function renderPlainFragmentToElement(
  target: HTMLElement,
  plainText: string,
  sliceStart: number,
  sliceEnd: number,
  highlightRegex: RegExp | null,
  htmlClass: string
): void {
  const safeStart = Math.max(0, Math.min(sliceStart, plainText.length));
  const safeEnd = Math.max(safeStart, Math.min(sliceEnd, plainText.length));
  const sliced = plainText.slice(safeStart, safeEnd);

  target.textContent = '';

  if (safeStart > 0) {
    target.appendChild(document.createTextNode('…'));
  }

  const contentSpan = document.createElement('span');
  contentSpan.textContent = sliced;
  if (highlightRegex) {
    highlightTextNodesInElement(contentSpan, highlightRegex, htmlClass);
  }
  while (contentSpan.firstChild) {
    target.appendChild(contentSpan.firstChild);
  }

  if (safeEnd < plainText.length) {
    target.appendChild(document.createTextNode('…'));
  }
}

/***
 * Преобразовывает передаваемый текст `searchTerm` в выделяемый текст, изменяя исходный текст `value`
 * @param {value} - исходный текст
 * @param {searchTerm} - выделяемый текст
 * @param {maxStringLength} - максимальная длина сниппета
 * @param {type} - тип выделения текста: 'full' - только при полном совпадении слова, 'song' / 'bible' - нормализованный режим (пунктуация и е/ё)
 * @example <span [innerHTML]="text | highliter : searchTerm : 150 : 'full'"></span>
 * @example <span [innerHTML]="text | highliter : searchTerm : 150 : 'song'"></span>
 * @example <span [innerHTML]="text | highliter : searchTerm : 150 : 'bible'"></span>
 * @example <span [innerHTML]="text | highliter : searchTerm"></span>
 *
 * @returns {value}
 * - преобразованный текст с выделением
 */
@Pipe({
  name: 'highliter',
  standalone: true,
  pure: true,
})
export class HighlighterPipe implements PipeTransform {
  htmlClass = 'highlighted-text';

  public transform(
    value: string,
    searchTerm: string,
    maxStringLength = 150,
    type: HighlightMode = ''
  ): string {
    if (!searchTerm || !value) {
      return value;
    }

    const tempElement = document.createElement('div');
    if (isNormalizedHighlightMode(type)) {
      tempElement.textContent = value;
    } else {
      tempElement.innerHTML = value;
    }

    const plainText = tempElement.textContent || '';
    const plan = locateHighlightMatch(plainText, searchTerm, type);
    if (!plan) {
      return value;
    }

    const { sliceStart, sliceEnd } = computeSliceWindow(
      plainText.length,
      plan.matchStart,
      plan.matchEnd,
      maxStringLength
    );

    const textNodes = collectTextNodes(tempElement);
    const startBoundary = resolveTextBoundary(textNodes, sliceStart, false);
    const endBoundary = resolveTextBoundary(textNodes, sliceEnd, true);

    const range = document.createRange();
    if (startBoundary && endBoundary) {
      range.setStart(startBoundary.node, startBoundary.offset);
      range.setEnd(endBoundary.node, endBoundary.offset);
    } else {
      range.setStart(tempElement, 0);
      range.setEnd(tempElement, tempElement.childNodes.length);
    }

    const extractedHtml = range.cloneContents();
    const tempContainer = document.createElement('div');
    tempContainer.appendChild(extractedHtml);

    highlightTextNodesInElement(
      tempContainer,
      plan.highlightRegex,
      this.htmlClass
    );

    let truncatedHtml = tempContainer.innerHTML;

    if (sliceStart > 0) {
      truncatedHtml = `…${truncatedHtml}`;
    }
    if (sliceEnd < plainText.length) {
      truncatedHtml = `${truncatedHtml}…`;
    }

    return truncatedHtml;
  }
}
