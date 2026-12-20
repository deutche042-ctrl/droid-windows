import { Fragment, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { copyTextToClipboard } from "../lib/chat/clipboard";
import { parseMarkdown } from "../lib/chat/markdown";
import type { MarkdownBlock } from "../lib/chat/markdown";

function isSafeHref(url: string): boolean {
  return /^https?:\/\//i.test(url) || /^mailto:/i.test(url);
}

function nextIndexArray(text: string, target: string): number[] {
  const positions = new Array<number>(text.length + 1).fill(-1);
  let next = -1;
  for (let index = text.length - 1; index >= 0; index -= 1) {
    if (text[index] === target) {
      next = index;
    }
    positions[index] = next;
  }
  return positions;
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const nextCloseBracket = nextIndexArray(text, "]");
  const nextCloseParen = nextIndexArray(text, ")");
  let tokenIndex = 0;
  let buffer = "";
  let index = 0;

  const nextKey = (): string => `${keyPrefix}-${tokenIndex++}`;
  const pushText = (value: string): void => {
    buffer += value;
  };
  const flushText = (): void => {
    if (buffer.length > 0) {
      nodes.push(buffer);
      buffer = "";
    }
  };

  while (index < text.length) {
    const char = text[index];

    if (char === "`") {
      const close = text.indexOf("`", index + 1);
      if (close > index + 1) {
        flushText();
        nodes.push(
          <code key={nextKey()} className="md-inline-code">
            {text.slice(index + 1, close)}
          </code>,
        );
        index = close + 1;
        continue;
      }
      pushText(char);
      index += 1;
      continue;
    }

    if (char === "*" && text[index + 1] === "*") {
      const close = text.indexOf("**", index + 2);
      if (close > index + 2) {
        flushText();
        const key = nextKey();
        nodes.push(<strong key={key}>{renderInline(text.slice(index + 2, close), key)}</strong>);
        index = close + 2;
        continue;
      }
      pushText(char);
      index += 1;
      continue;
    }

    if (char === "~" && text[index + 1] === "~") {
      const close = text.indexOf("~~", index + 2);
      if (close > index + 2) {
        flushText();
        const key = nextKey();
        nodes.push(<del key={key}>{renderInline(text.slice(index + 2, close), key)}</del>);
        index = close + 2;
        continue;
      }
      pushText(char);
      index += 1;
      continue;
    }

    if (char === "*" || char === "_") {
      const close = text.indexOf(char, index + 1);
      if (close > index + 1) {
        flushText();
        const key = nextKey();
        nodes.push(<em key={key}>{renderInline(text.slice(index + 1, close), key)}</em>);
        index = close + 1;
        continue;
      }
      pushText(char);
      index += 1;
      continue;
    }

    if (char === "[") {
      const closeBracket = nextCloseBracket[index + 1] ?? -1;
      if (closeBracket > index + 1 && text[closeBracket + 1] === "(") {
        const closeParen = nextCloseParen[closeBracket + 2] ?? -1;
        if (closeParen > closeBracket + 2) {
          const label = text.slice(index + 1, closeBracket);
          const href = text.slice(closeBracket + 2, closeParen).trim();
          flushText();
          const key = nextKey();
          if (isSafeHref(href)) {
            nodes.push(
              <a key={key} href={href} target="_blank" rel="noreferrer noopener">
                {renderInline(label, key)}
              </a>,
            );
          } else {
            nodes.push(<Fragment key={key}>{renderInline(label, key)}</Fragment>);
          }
          index = closeParen + 1;
          continue;
        }
      }
      pushText(char);
      index += 1;
      continue;
    }

    pushText(char);
    index += 1;
  }

  flushText();
  return nodes;
}

function CodeBlock({ block }: { block: Extract<MarkdownBlock, { type: "code" }> }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    if (!copied) {
      return undefined;
    }
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const label = block.language.length > 0 ? block.language : "Code";

  const handleCopy = (): void => {
    void copyTextToClipboard(block.code).then((ok) => {
      if (ok) {
        setCopied(true);
        setCopyFailed(false);
      } else {
        setCopied(false);
        setCopyFailed(true);
      }
    });
  };

  return (
    <div className="md-code-block">
      <div className="md-code-header">
        <span className="md-code-language">{label}</span>
        <div className="md-code-actions">
          {copyFailed && (
            <span className="copy-error" role="alert">
              Copy failed
            </span>
          )}
          <button type="button" className="md-code-copy" onClick={handleCopy} aria-label={copied ? "Copied" : "Copy code"}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      <pre className="md-code-body" tabIndex={0}>
        <code>{block.code}</code>
      </pre>
    </div>
  );
}

function renderBlock(block: MarkdownBlock, index: number): ReactNode {
  const key = `md-block-${index}`;
  switch (block.type) {
    case "paragraph":
      return <p key={key}>{renderInline(block.text, key)}</p>;
    case "heading": {
      const Tag = `h${block.level}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      return (
        <Tag key={key} className={`md-heading md-heading--${block.level}`}>
          {renderInline(block.text, key)}
        </Tag>
      );
    }
    case "code":
      return <CodeBlock key={key} block={block} />;
    case "quote":
      return (
        <blockquote key={key} className="md-quote">
          {renderInline(block.text, key)}
        </blockquote>
      );
    case "rule":
      return <hr key={key} className="md-rule" />;
    case "list": {
      const ListTag = block.ordered ? "ol" : "ul";
      return (
        <ListTag key={key} className="md-list">
          {block.items.map((item, itemIndex) => (
            <li key={`${key}-${itemIndex}`} className="md-list-item" style={{ marginLeft: `${item.depth * 18}px` }}>
              {renderInline(item.text, `${key}-${itemIndex}`)}
            </li>
          ))}
        </ListTag>
      );
    }
    case "table":
      return (
        <div key={key} className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {block.header.map((cell, cellIndex) => (
                  <th key={`${key}-h-${cellIndex}`}>{renderInline(cell, `${key}-h-${cellIndex}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={`${key}-r-${rowIndex}`}>
                  {block.header.map((_, cellIndex) => (
                    <td key={`${key}-r-${rowIndex}-${cellIndex}`}>{renderInline(row[cellIndex] ?? "", `${key}-r-${rowIndex}-${cellIndex}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  const blocks = parseMarkdown(text);
  return (
    <div className={className === undefined ? "markdown" : `markdown ${className}`}>
      {blocks.map((block, index) => renderBlock(block, index))}
    </div>
  );
}
