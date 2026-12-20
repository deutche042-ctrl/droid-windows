/**
 * Small, dependency-free Markdown block parser for the Droid chat renderer.
 * It covers the block forms used by Droid answers (fenced code, headings,
 * lists, quotes, horizontal rules, simple tables and paragraphs) and never
 * interprets raw HTML. Inline formatting lives in components/Markdown.tsx.
 */

export type MarkdownBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: "code"; language: string; code: string }
  | { type: "list"; ordered: boolean; items: Array<{ text: string; depth: number }> }
  | { type: "quote"; text: string }
  | { type: "rule" }
  | { type: "table"; header: string[]; rows: string[][] };

const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const RULE_RE = /^([-*_])(\s*\1){2,}$/;
const TABLE_SEPARATOR_RE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/;

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith("|")) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableStart(lines: string[], index: number): boolean {
  const current = lines[index];
  const next = lines[index + 1];
  if (current === undefined || next === undefined) {
    return false;
  }
  return current.includes("|") && TABLE_SEPARATOR_RE.test(next) && splitTableRow(current).length > 1;
}

function listDepth(indent: string): number {
  const expanded = indent.replace(/\t/g, "  ");
  return Math.floor(expanded.length / 2);
}

export function parseMarkdown(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (line.trim().length === 0) {
      index += 1;
      continue;
    }

    const fenceMatch = /^\s*(`{3,})(.*)$/.exec(line);
    if (fenceMatch !== null) {
      const delimiterLength = (fenceMatch[1] ?? "```").length;
      const language = (fenceMatch[2] ?? "").trim().split(/\s+/)[0] ?? "";
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length) {
        const codeLine = lines[index] ?? "";
        const closingMatch = /^\s*(`{3,})\s*$/.exec(codeLine);
        if (closingMatch !== null && (closingMatch[1] ?? "").length >= delimiterLength) {
          index += 1;
          break;
        }
        codeLines.push(codeLine);
        index += 1;
      }
      blocks.push({ type: "code", language, code: codeLines.join("\n") });
      continue;
    }

    const headingMatch = HEADING_RE.exec(line);
    if (headingMatch !== null) {
      const level = Math.min(6, Math.max(1, (headingMatch[1] ?? "#").length)) as 1 | 2 | 3 | 4 | 5 | 6;
      const text = (headingMatch[2] ?? "").trim().replace(/\s+#+\s*$/, "");
      blocks.push({ type: "heading", level, text });
      index += 1;
      continue;
    }

    if (RULE_RE.test(line.trim())) {
      blocks.push({ type: "rule" });
      index += 1;
      continue;
    }

    if (isTableStart(lines, index)) {
      const header = splitTableRow(line);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length) {
        const rowLine = lines[index] ?? "";
        if (rowLine.trim().length === 0 || !rowLine.includes("|")) {
          break;
        }
        rows.push(splitTableRow(rowLine));
        index += 1;
      }
      blocks.push({ type: "table", header, rows });
      continue;
    }

    if (line.trimStart().startsWith(">")) {
      const quoteLines: string[] = [];
      while (index < lines.length) {
        const quoteLine = lines[index] ?? "";
        if (!quoteLine.trimStart().startsWith(">")) {
          break;
        }
        quoteLines.push(quoteLine.trimStart().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push({ type: "quote", text: quoteLines.join(" ").trim() });
      continue;
    }

    const listMatch = LIST_RE.exec(line);
    if (listMatch !== null) {
      const ordered = /\d/.test(listMatch[2] ?? "");
      const items: Array<{ text: string; depth: number }> = [];
      while (index < lines.length) {
        const itemLine = lines[index] ?? "";
        const itemMatch = LIST_RE.exec(itemLine);
        if (itemMatch === null || /\d/.test(itemMatch[2] ?? "") !== ordered) {
          break;
        }
        items.push({
          text: (itemMatch[3] ?? "").trim(),
          depth: listDepth(itemMatch[1] ?? ""),
        });
        index += 1;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    const paragraphLines: string[] = [];
    while (index < lines.length) {
      const paragraphLine = lines[index] ?? "";
      if (
        paragraphLine.trim().length === 0 ||
        /^\s*```/.test(paragraphLine) ||
        HEADING_RE.test(paragraphLine) ||
        RULE_RE.test(paragraphLine.trim()) ||
        LIST_RE.test(paragraphLine) ||
        paragraphLine.trimStart().startsWith(">") ||
        isTableStart(lines, index)
      ) {
        break;
      }
      paragraphLines.push(paragraphLine.trim());
      index += 1;
    }
    if (paragraphLines.length > 0) {
      blocks.push({ type: "paragraph", text: paragraphLines.join(" ") });
    }
  }

  return blocks;
}
