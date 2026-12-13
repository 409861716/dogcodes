import type { ReactNode } from "react";
import { useI18n } from "./i18n";
import "./workspaceControls.css";

export function WorkspaceControls({ onClose, onDetach, detachDisabled, standalone, floating, children }: {
  onClose: () => void;
  onDetach?: () => void;
  standalone?: boolean;
  detachDisabled?: boolean;
  floating?: boolean;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const close = t(standalone ? "reviewPanel.closeWindow" : "reviewPanel.closeSidebar");
  const detach = t(floating === undefined ? "reviewPanel.detach" : floating ? "browserUse.dock" : "browserUse.float");
  return <div className="review-window-controls">
    {children}
    {onDetach && <button type="button" className="review-detach" disabled={detachDisabled} onClick={onDetach} aria-label={detach}
      data-tooltip={floating === undefined ? t("reviewPanel.detachTooltip") : detach}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {floating ? <><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M14 4v16"/></> :
          <><path d="M7 7H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2"/><rect x="9" y="3" width="12" height="12" rx="2"/><path d="M9 7h12"/></>}
      </svg>
    </button>}
    <button type="button" onClick={onClose} aria-label={close} data-tooltip={close}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
        <path d="m7 7 10 10M17 7 7 17"/>
      </svg>
    </button>
  </div>;
}
