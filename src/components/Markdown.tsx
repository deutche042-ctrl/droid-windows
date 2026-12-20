import { Fragment, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { copyTextToClipboard } from "../lib/chat/clipboard";
import { parseMarkdown } from "../lib/chat/markdown";
import type { MarkdownBlock } from "../lib/chat/markdown";

function isSafeHref(url: string): boolean {
  return /^https?:\/\//i.test(url) || /^mailto:/i.test(url);
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~|_[^_]+_|\[[^\]]+\]\([^)]+\))/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null = pattern.exec(text);
  let tokenIndex = 0;

  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${tokenIndex++}`;
    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code key={key} className="md-inline-code">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(<strong key={key}>{renderInline(token.slice(2, -2), key)}</strong>);
    } else if (token.startsWith("~~") && token.endsWith("~~")) {
      nodes.push(<del key={key}>{renderInline(token.slice(2, -2), key)}</del>);
    } else if (token.startsWith("_") && token.endsWith("_")) {
      nodes.push(<em key={key}>{renderInline(token.slice(1, -1), key)}</em>);
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(<em key={key}>{renderInline(token.slice(1, -1), key)}</em>);
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch !== null) {
        const label = linkMatch[1] ?? "";
        const href = (linkMatch[2] ?? "").trim();
        if (isSafeHref(href)) {
          nodes.push(
            <a key={key} href={href} target="_blank" rel="noreferrer noopener">
              {renderInline(label, key)}
            </a>,
          );
        } else {
          nodes.push(<Fragment key={key}>{renderInline(label, key)}</Fragment>);
        }
      } else {
        nodes.push(token);
      }
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
    match = pattern.exec(text);
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function CodeBlock({ block }: { block: Extract<MarkdownBlock, { type: "code" }> }) {
  const [copied, setCopied] = useState(false);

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
      }
    });
  };

  return (
    <div className="md-code-block">
      <div className="md-code-header">
        <span className="md-code-language">{label}</span>
        <button type="button" className="md-code-copy" onClick={handleCopy} aria-label={copied ? "Copied" : "Copy code"}>
          {copied ? "Copied" : "Copy"}
        </button>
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
