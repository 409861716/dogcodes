import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { WorkspaceTabs, type WorkspaceTab } from "./WorkspaceTabs";
import { WorkspaceControls } from "./WorkspaceControls";
import type { ReviewView } from "./ReviewPanel";
import { ConfirmDialog } from "./AppDialog";
import { useI18n } from "./i18n";
import "./workspaceShell.css";

export type PageId = WorkspaceTab | "browser" | "phone";
export type WindowView = ReviewView | { preview: "browser" | "phone" };
type Guard = "recording" | "manual";
type Status = "active" | "recording" | "error" | undefined;
const key = (task: string) => "dogcodes.sidebar.page." + task;
export function rememberedPage(task: string | null): PageId {
  try {
    const page = task && localStorage.getItem(key(task));
    if (page === "files" || page === "run" || page === "phone" || page === "browser") return page;
  } catch { /* Storage is optional */ }
  return "changes";
}
export function useWorkspacePage(task: string | null, initial?: PageId) {
  const [choice, setChoice] = useState(() => ({ task, page: initial ?? rememberedPage(task) }));
  const select = useCallback((page: PageId) => {
    if (!task) return;
    try { localStorage.setItem(key(task), page); } catch { /* Session state still works */ }
    setChoice({ task, page });
  }, [task]);
  return { page: task === choice.task ? choice.page : rememberedPage(task), select };
}

type State = {
  task: string | null;
  leave: (action: () => void) => void;
  page: PageId;
  standalone: boolean;
  select: (page: PageId) => void;
  openServer?: (url: string) => void;
  server: React.MutableRefObject<string | undefined>;
  setDetachable: (value: boolean) => void;
  review: React.MutableRefObject<(() => ReviewView) | null>;
  report: (id: PageId, status: Status) => void;
  guard: React.MutableRefObject<Guard | undefined>;
};
export const WorkspaceContext = createContext<State | null>(null);
export function useWorkspaceStatus(id: PageId, active: boolean, status: Status, guard?: Guard, owner?: string) {
  const shell = useContext(WorkspaceContext);
  const report = shell?.report;
  const lock = shell?.guard;
  useEffect(() => {
    if ((!active && (!owner || owner !== shell?.task)) || !report) return;
    report(id, status);
    if (status === "recording") return () => report(id, "active");
  }, [active, status, report, id, owner, shell?.task]);
  useLayoutEffect(() => {
    if (!active || !lock || !guard) return;
    lock.current = guard;
    return () => { lock.current = undefined; };
  }, [active, guard, lock]);
  return shell;
}

export function WorkspaceShell({ task, open, page, select, children, standalone = false, onDetach, onClose, desktop, closeRef }: {
  task: string | null; open: boolean; page: PageId; select: (page: PageId) => void; desktop: boolean;
  children: ReactNode; standalone?: boolean; onDetach?: (view: WindowView) => void; onClose: () => void;
  closeRef?: React.MutableRefObject<(() => void) | null>;
}) {
  const { t } = useI18n();
  const server = useRef<string | undefined>(undefined);
  useLayoutEffect(() => { server.current = undefined; }, [task]);
  const [detachable, setDetachable] = useState(false);
  const review = useRef<State["review"]["current"]>(null);
  const guard = useRef<Guard | undefined>(undefined);
  const [pending, setPending] = useState<{ task: string | null; reason: Guard; action: () => void }>();
  const [indicators, setIndicators] = useState<{ task: string | null; values: Partial<Record<PageId, Status>> }>({ task, values: {} });
  const report = useCallback((id: PageId, status: Status) => {
    setIndicators(old => old.task === task && old.values[id] === status ? old : ({ task, values: { ...(old.task === task ? old.values : {}), [id]: status } }));
  }, [task]);
  function leave(action: () => void) {
    if (guard.current) setPending({ task, reason: guard.current, action });
    else action();
  }
  const close = () => leave(onClose);
  useLayoutEffect(() => {
    if (!closeRef) return;
    closeRef.current = close;
    return () => { closeRef.current = null; };
  });
  useEffect(() => { setPending(undefined); }, [task, open, page]);
  const change = (next: PageId) => { if (next !== page) leave(() => select(next)); };
  const detach = onDetach && (() => leave(() => {
    if (page === "browser" || page === "phone") onDetach({ preview: page });
    else if (review.current) onDetach(review.current());
  }));
  const message = pending?.reason === "manual" ? t("phoneUse.release") : t("browserUse.stopRecording");
  return <WorkspaceContext.Provider value={{ page, task, leave, standalone, select, review, setDetachable, guard, report, server,
    openServer: desktop ? url => { server.current = url; change("browser"); } : undefined }}>
    <section className="workspace-shell" hidden={!open} aria-label={t("workspaceTabs.label")}>
      <header className="workspace-header" data-tauri-drag-region="deep">
        <WorkspaceTabs value={page} onChange={change} indicators={indicators.task === task ? indicators.values : {}}
          onBrowser={desktop ? () => change("browser") : undefined} onPhone={desktop ? () => change("phone") : undefined} />
        <WorkspaceControls standalone={standalone} onClose={close} onDetach={detach} detachDisabled={!detachable && page !== "phone" && page !== "browser"} />
      </header>
      {children}
    </section>
    {open && pending && pending.task === task && <ConfirmDialog title={message} confirmLabel={message}
      onCancel={() => setPending(undefined)} onConfirm={() => { setPending(undefined); pending.action(); }}>
      {t(pending.reason === "manual" ? "workspaceTabs.releaseWarning" : "workspaceTabs.recordWarning")}
    </ConfirmDialog>}
  </WorkspaceContext.Provider>;
}
