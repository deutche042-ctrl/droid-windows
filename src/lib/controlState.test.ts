import { describe, expect, it } from "vitest";
import {
  applyControlStateEvent,
  initialControlState,
  nextControlSeq,
  shouldApplyControlEvent,
} from "./controlState";

describe("control-state event reducer", () => {
  it("activates for a whole task and clears only for the owning run", () => {
    const active = applyControlStateEvent(initialControlState, {
      active: true,
      runId: "run-a",
      conversationId: "conv-a",
      seq: 1,
    });
    expect(active).toEqual({
      active: true,
      suspended: false,
      runId: "run-a",
      conversationId: "conv-a",
    });

    // A late stop event for another run must not clear the current glow.
    const staleOtherRun = applyControlStateEvent(active, {
      active: false,
      runId: "run-old",
      conversationId: "conv-old",
      seq: 2,
    });
    expect(staleOtherRun).toEqual(active);

    // Re-delivered activation from the same task is idempotent.
    const repeated = applyControlStateEvent(active, {
      active: true,
      runId: "run-a",
      conversationId: "conv-a",
      seq: 3,
    });
    expect(repeated).toEqual(active);

    const ended = applyControlStateEvent(active, {
      active: false,
      runId: "run-a",
      conversationId: "conv-a",
      seq: 4,
    });
    expect(ended).toEqual(initialControlState);
  });

  it("take control suspends and clears active; activation while suspended is ignored", () => {
    const active = applyControlStateEvent(initialControlState, {
      active: true,
      runId: "run-a",
      conversationId: "conv-a",
    });
    const suspended = applyControlStateEvent(active, { suspended: true, active: false, seq: 2 });
    expect(suspended).toEqual({
      active: false,
      suspended: true,
      runId: null,
      conversationId: null,
    });

    const ignored = applyControlStateEvent(suspended, {
      active: true,
      runId: "run-b",
      conversationId: "conv-b",
      seq: 3,
    });
    expect(ignored.active).toBe(false);
    expect(ignored.suspended).toBe(true);

    const resumed = applyControlStateEvent(suspended, { suspended: false, active: false, seq: 4 });
    expect(resumed).toEqual(initialControlState);
  });

  it("filters stale or duplicate sequence numbers", () => {
    expect(shouldApplyControlEvent(0, { seq: 1 })).toBe(true);
    expect(shouldApplyControlEvent(5, { seq: 5 })).toBe(false);
    expect(shouldApplyControlEvent(5, { seq: 4 })).toBe(false);
    expect(shouldApplyControlEvent(5, { seq: 6 })).toBe(true);
    expect(shouldApplyControlEvent(5, {})).toBe(true);
    expect(nextControlSeq(5, { seq: 3 })).toBe(5);
    expect(nextControlSeq(5, { seq: 9 })).toBe(9);
    expect(nextControlSeq(5, {})).toBe(5);
  });

  it("clears control when the owning lease expires but keeps another run's control", () => {
    const active = applyControlStateEvent(initialControlState, {
      active: true,
      runId: "run-a",
      conversationId: "conv-a",
      seq: 10,
    });
    const otherExpired = applyControlStateEvent(active, {
      active: false,
      expired: true,
      runId: "run-b",
      conversationId: "conv-b",
      seq: 11,
    });
    expect(otherExpired).toEqual(active);

    const expired = applyControlStateEvent(active, {
      active: false,
      expired: true,
      runId: "run-a",
      conversationId: "conv-a",
      seq: 12,
    });
    expect(expired).toEqual(initialControlState);
  });

  it("idle lease expiry clears the owning task and ignores a stale owner", () => {
    const active = applyControlStateEvent(initialControlState, {
      active: true,
      runId: "run-a",
      conversationId: "conv-a",
      leaseId: 7,
      seq: 7,
    });
    expect(active.active).toBe(true);

    const stale = applyControlStateEvent(active, {
      active: false,
      expired: true,
      runId: "run-old",
      conversationId: "conv-old",
      seq: 8,
    });
    expect(stale).toEqual(active);

    const expired = applyControlStateEvent(active, {
      active: false,
      suspended: false,
      expired: true,
      runId: "run-a",
      conversationId: "conv-a",
      seq: 9,
    });
    expect(expired).toEqual(initialControlState);
  });

  it("an unsequenced legacy event still updates state (without ordering protection)", () => {
    const active = applyControlStateEvent(initialControlState, {
      active: true,
      runId: "run-a",
      conversationId: "conv-a",
    });
    const ended = applyControlStateEvent(active, { active: false });
    expect(ended.active).toBe(false);
    expect(ended.runId).toBeNull();
  });
});
