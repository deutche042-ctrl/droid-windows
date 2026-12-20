import { describe, expect, it } from "vitest";
import { parseMarkdown } from "./markdown";
import { conversationTitleFromPrompt, messagePreview, sortConversations } from "./format";
import type { ChatMessage, ConversationSummary } from "./types";

describe("parseMarkdown", () => {
  it("parses fenced code blocks with language and inner fences", () => {
    const blocks = parseMarkdown("```ts\nconst a = 1;\n```\n\nAfter");
    expect(blocks[0]).toEqual({ type: "code", language: "ts", code: "const a = 1;" });
    expect(blocks[1]).toEqual({ type: "paragraph", text: "After" });
  });

  it("parses headings with closing hashes and horizontal rules", () => {
    const blocks = parseMarkdown("## Heading ##\n\n---\n\ntext");
    expect(blocks[0]).toEqual({ type: "heading", level: 2, text: "Heading" });
    expect(blocks[1]).toEqual({ type: "rule" });
    expect(blocks[2]).toEqual({ type: "paragraph", text: "text" });
  });

  it("parses tables only when a separator row follows", () => {
    expect(parseMarkdown("a | b\n--- | ---\n1 | 2")).toEqual([
      { type: "table", header: ["a", "b"], rows: [["1", "2"]] },
    ]);
    expect(parseMarkdown("a | b\nnot a table")).toEqual([{ type: "paragraph", text: "a | b not a table" }]);
  });

  it("parses nested unordered and ordered lists", () => {
    expect(parseMarkdown("- one\n  - nested\n1. two")).toEqual([
      {
        type: "list",
        ordered: false,
        items: [
          { text: "one", depth: 0 },
          { text: "nested", depth: 1 },
        ],
      },
      { type: "list", ordered: true, items: [{ text: "two", depth: 0 }] },
    ]);
  });

  it("preserves longer opening code fences containing shorter inner fences", () => {
    const blocks = parseMarkdown(
      ["````markdown", "```ts", "const value = 1;", "```", "````", "", "After the block"].join("\n"),
    );
    expect(blocks[0]).toEqual({
      type: "code",
      language: "markdown",
      code: ["```ts", "const value = 1;", "```"].join("\n"),
    });
    expect(blocks[1]).toEqual({ type: "paragraph", text: "After the block" });
  });
});

describe("chat format helpers", () => {
  it("derives a bounded title from the first prompt line", () => {
    expect(conversationTitleFromPrompt("\n  plan a trip!  \nsecond line")).toBe("Plan a trip");
    const long = "a".repeat(80);
    expect(conversationTitleFromPrompt(long).length).toBe(60);
    expect(conversationTitleFromPrompt("   ")).toBe("New chat");
  });

  it("summarizes messages and sorts pinned then updated conversations", () => {
    const message: ChatMessage = {
      id: "m1",
      conversationId: "c1",
      role: "assistant",
      text: "A".repeat(120),
      createdAt: "2026-12-20T09:00:00.000Z",
      status: "complete",
    };
    expect(messagePreview(message).length).toBe(80);
    const conversations: ConversationSummary[] = [
      { id: "a", title: "A", preview: "", updatedAt: "2026-12-20T09:00:00.000Z" },
      { id: "b", title: "B", preview: "", updatedAt: "2026-12-20T08:00:00.000Z", pinned: true },
      { id: "c", title: "C", preview: "", updatedAt: "2026-12-20T10:00:00.000Z" },
    ];
    expect(sortConversations(conversations).map((conversation) => conversation.id)).toEqual(["b", "c", "a"]);
  });
});
