import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApprovalModal, type ApprovalRequest } from "./ApprovalModal";

const REQUEST: ApprovalRequest = {
  id: "approval-1",
  runId: "run-1",
  conversationId: "conv-1",
  tool: "droid_launch_app",
  description: "Launch application (foreground-affecting): notepad.exe",
  details: { app: "notepad.exe", foreground: true },
};

describe("ApprovalModal", () => {
  it("renders nothing without an active request", () => {
    const { container } = render(
      <ApprovalModal request={null} onApprove={vi.fn()} onDeny={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("focuses Allow once, shows the request details and reports approval or denial", async () => {
    const onApprove = vi.fn();
    const onDeny = vi.fn();
    render(<ApprovalModal request={REQUEST} onApprove={onApprove} onDeny={onDeny} />);
    const dialog = screen.getByRole("alertdialog", { name: "Droid needs your approval" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText("launch app")).toBeInTheDocument();
    expect(screen.getByText(REQUEST.description)).toBeInTheDocument();
    expect(screen.getByText(/"app": "notepad.exe"/)).toBeInTheDocument();

    const allow = screen.getByRole("button", { name: "Allow once" });
    const deny = screen.getByRole("button", { name: "Deny" });
    await waitFor(() => expect(document.activeElement).toBe(allow));

    fireEvent.click(allow);
    expect(onApprove).toHaveBeenCalledTimes(1);
    fireEvent.click(deny);
    expect(onDeny).toHaveBeenCalledTimes(1);
  });

  it("traps Tab between Deny and Allow once and treats Escape as denial", async () => {
    const onApprove = vi.fn();
    const onDeny = vi.fn();
    render(<ApprovalModal request={REQUEST} onApprove={onApprove} onDeny={onDeny} />);
    const dialog = screen.getByRole("alertdialog");
    const allow = screen.getByRole("button", { name: "Allow once" });
    const deny = screen.getByRole("button", { name: "Deny" });

    await waitFor(() => expect(document.activeElement).toBe(allow));
    // Allow is the last focusable element, so Tab wraps to Deny.
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(deny);

    // Deny is the first focusable element, so Shift+Tab wraps to Allow.
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(allow);

    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onDeny).toHaveBeenCalledTimes(1);
    expect(onApprove).not.toHaveBeenCalled();
  });

  it("disables both decisions while a response is in flight", () => {
    const onApprove = vi.fn();
    render(<ApprovalModal request={REQUEST} busy onApprove={onApprove} onDeny={vi.fn()} />);
    const allow = screen.getByRole("button", { name: "Allow once" });
    const deny = screen.getByRole("button", { name: "Deny" });
    expect(allow).toBeDisabled();
    expect(deny).toBeDisabled();
    fireEvent.click(allow);
    fireEvent.click(deny);
    expect(onApprove).not.toHaveBeenCalled();
  });

  it("truncates very long detail payloads", () => {
    render(
      <ApprovalModal
        request={{ ...REQUEST, details: { blob: "x".repeat(2500) } }}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
      />,
    );
    const details = screen.getByText(/"blob"/);
    expect(details.textContent?.length).toBeLessThan(2000);
  });
});
