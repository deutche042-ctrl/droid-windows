/**
 * Desktop-control state reducer for `control-state` host events.
 *
 * The Rust host owns the task-scoped exclusive lease and emits sequenced
 * events (`seq`). The UI must ignore events older than the last applied one,
 * never show "controlling" while Take Control is suspended, and ignore a late
 * `active: false` that belongs to a different run than the one currently
 * owning control.
 */
export interface ControlStateEvent {
  active?: boolean;
  suspended?: boolean;
  runId?: string | null;
  conversationId?: string | null;
  action?: string;
  foreground?: boolean;
  leaseId?: number;
  expired?: boolean;
  seq?: number;
}

export interface ControlState {
  active: boolean;
  suspended: boolean;
  runId: string | null;
  conversationId: string | null;
}

export const initialControlState: ControlState = {
  active: false,
  suspended: false,
  runId: null,
  conversationId: null,
};

export function shouldApplyControlEvent(lastSeq: number, payload: ControlStateEvent): boolean {
  return typeof payload.seq !== "number" || payload.seq > lastSeq;
}

export function nextControlSeq(lastSeq: number, payload: ControlStateEvent): number {
  return typeof payload.seq === "number" ? Math.max(lastSeq, payload.seq) : lastSeq;
}

export function applyControlStateEvent(current: ControlState, payload: ControlStateEvent): ControlState {
  let next = current;
  if (typeof payload.suspended === "boolean") {
    next = { ...next, suspended: payload.suspended };
  }
  if (payload.suspended === true) {
    return { ...next, active: false, runId: null, conversationId: null };
  }
  if (typeof payload.active === "boolean") {
    if (payload.active) {
      if (!next.suspended) {
        next = {
          ...next,
          active: true,
          runId: payload.runId ?? next.runId,
          conversationId: payload.conversationId ?? next.conversationId,
        };
      }
    } else if (!payload.runId || next.runId === null || next.runId === payload.runId) {
      next = { ...next, active: false, runId: null, conversationId: null };
    }
  }
  return next;
}
