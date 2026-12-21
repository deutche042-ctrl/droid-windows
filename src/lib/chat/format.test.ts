import { describe, expect, it } from "vitest";
import { sortConversations } from "./format";
import type { ConversationSummary } from "./types";

function summary(overrides: Partial<ConversationSummary>): ConversationSummary {
  return {
    id: "conv",
    title: "Chat",
    preview: "",
    updatedAt: "2026-12-20T09:00:00.000Z",
    ...overrides,
  };
}

describe("sortConversations", () => {
  it("orders active pinned first, recent next, archived last", () => {
    const sorted = sortConversations([
      summary({ id: "archived", archived: true, updatedAt: "2026-12-21T09:00:00.000Z" }),
      summary({ id: "recent", updatedAt: "2026-12-21T10:00:00.000Z" }),
      summary({ id: "pinned", pinned: true, updatedAt: "2026-12-19T09:00:00.000Z" }),
      summary({
        id: "archived-pinned",
        archived: true,
        pinned: true,
        updatedAt: "2026-12-22T09:00:00.000Z",
      }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual([
      "pinned",
      "recent",
      "archived-pinned",
      "archived",
    ]);
  });
});
