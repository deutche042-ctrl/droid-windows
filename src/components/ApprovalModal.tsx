import { useEffect, useRef } from "react";
import { Dash } from "./Dash";
import { CheckIcon, CloseIcon } from "./Icons";

export interface ApprovalRequest {
  id: string;
  runId?: string;
  conversationId?: string;
  tool: string;
  description: string;
  details?: unknown;
}

interface ApprovalModalProps {
  request: ApprovalRequest | null;
  busy?: boolean;
  onApprove: () => void;
  onDeny: () => void;
}

export function ApprovalModal({ request, busy = false, onApprove, onDeny }: ApprovalModalProps) {
  const approveRef = useRef<HTMLButtonElement>(null);
  const denyRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (request !== null) {
      approveRef.current?.focus();
    }
  }, [request]);

  if (request === null) {
    return null;
  }

  let detailsText = "";
  if (request.details !== undefined) {
    try {
      detailsText = JSON.stringify(request.details, null, 2);
      if (detailsText.length > 1800) {
        detailsText = `${detailsText.slice(0, 1800)}\n…`;
      }
    } catch {
      detailsText = "";
    }
  }

  return (
    <div className="modal-scrim approval-scrim" role="presentation">
      <section
        className="approval-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="approval-heading"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onDeny();
          } else if (event.key === "Tab") {
            const first = denyRef.current;
            const last = approveRef.current;
            if (first === null || last === null) {
              return;
            }
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first.focus();
            }
          }
        }}
      >
        <div className="approval-modal__hero">
          <Dash size={64} feel="needs_you" />
          <div>
            <h2 id="approval-heading" className="approval-modal__title">
              Droid needs your approval
            </h2>
            <p className="approval-modal__subtitle">
              {request.tool.replace(/^droid_/, "").replace(/_/g, " ")}
            </p>
          </div>
        </div>
        <p className="approval-modal__description">{request.description}</p>
        {detailsText.length > 0 && <pre className="approval-modal__details">{detailsText}</pre>}
        <div className="approval-modal__actions">
          <button ref={denyRef} type="button" className="secondary-button" disabled={busy} onClick={onDeny}>
            <CloseIcon size={16} />
            <span>Deny</span>
          </button>
          <button ref={approveRef} type="button" className="button-primary approval-modal__approve" disabled={busy} onClick={onApprove}>
            <CheckIcon size={16} />
            <span>Allow once</span>
          </button>
        </div>
      </section>
    </div>
  );
}
