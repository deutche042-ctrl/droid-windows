import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Markdown } from "./Markdown";

function mockClipboard(): ReturnType<typeof vi.fn> {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  return writeText;
}

describe("Markdown renderer", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders headings, inline formatting, lists, quotes and tables", () => {
    const text = [
      "# Title",
      "",
      "A paragraph with **bold**, *italic*, ~~strike~~, `code`, and a [safe link](https://example.com).",
      "",
      "- first",
      "- second",
      "",
      "> quoted text",
      "",
      "| Name | Value |",
      "| --- | --- |",
      "| alpha | 1 |",
    ].join("\n");
    render(<Markdown text={text} />);

    expect(screen.getByRole("heading", { level: 1, name: "Title" })).toBeInTheDocument();
    expect(screen.getByText("bold", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText("italic", { selector: "em" })).toBeInTheDocument();
    expect(screen.getByText("strike", { selector: "del" })).toBeInTheDocument();
    expect(screen.getByText("code", { selector: "code" })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "safe link" });
    expect(link).toHaveAttribute("href", "https://example.com");
    expect(link).toHaveAttribute("rel", "noreferrer noopener");
    expect(screen.getByText("first")).toBeInTheDocument();
    expect(screen.getByText("quoted text", { selector: "blockquote" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "alpha" })).toBeInTheDocument();
  });

  it("renders fenced code blocks and copies their contents", async () => {
    const writeText = mockClipboard();
    const { container } = render(
      <Markdown text={["Before", "", "```ts", "const value = 1;", "console.log(value);", "```", "", "After"].join("\n")} />,
    );

    expect(screen.getByText("ts")).toBeInTheDocument();
    expect(container.querySelector("pre code")?.textContent).toBe("const value = 1;\nconsole.log(value);");

    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("const value = 1;\nconsole.log(value);"));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("does not enable unsafe links and never interprets raw HTML", () => {
    const { container } = render(
      <Markdown text={["[unsafe](javascript:alert(1))", "", "<script>alert('x')</script>", "", "![alt](file:///etc/passwd)"].join("\n")} />,
    );

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(container.textContent).toContain("unsafe");
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("<script>alert('x')</script>");
    expect(container.querySelector("img")).toBeNull();
  });

  it("handles long messages and nested lists", () => {
    const longText = "word ".repeat(400);
    const { container } = render(<Markdown text={[longText, "", "1. one", "  - nested"].join("\n")} />);
    expect(container.textContent).toContain("word word");
    expect(screen.getByText("nested")).toBeInTheDocument();
  });
});
