import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { DialogButton } from "./AppDialog";
import { InlineError } from "./InlineError";
import { LoadingStatus } from "./LoadingStatus";
import { useI18n } from "./i18n";
import type { PhoneHost } from "./phoneSources";
import { userFacingError } from "./userFacingError";

type Phase = "status" | "input" | "reader";
type Action = Phase | "inspect" | "updateReader";
type Report = { versions: Record<string, string | null>; ios: boolean };
type Progress = { phase: Action; error?: unknown };
const run = <T,>(target: PhoneHost, action: Action, taskId?: string) =>
  invoke<T>("core_phone_tools", { taskId, call: { target, action } });

async function prepare(target: PhoneHost, progress: (phase: Phase) => void, active: () => boolean, taskId?: string) {
  progress("status");
  const status = await run<Record<"input" | "reader", boolean>>(target, "status", taskId);
  for (const phase of ["input", "reader"] as const) {
    if (!active()) return;
    if (!status[phase]) {
      progress(phase);
      await run(target, phase, taskId);
    }
  }
}

function Feedback({ state, retry }: { state: Progress; retry: () => void }) {
  const { t } = useI18n();
  const { phase, error } = state;
  const name = phase === "input" ? "@expo/serve-sim" : "agent-device";
  const checking = phase === "status" || phase === "inspect";
  if (error !== undefined) {
    // Only show known diagnostics. npm stderr may contain private registry URLs.
    const code = String(error).match(/\b(?:NODE_MISSING|NPM_MISSING|VERSION_CHECK_FAILED|DOGCODES_PHONE_IOS_(?:READER|TOOL)_PATH|EAI_AGAIN|ENOTFOUND|EACCES|ENOSPC|ECONNRESET|ETIMEDOUT|E404|E403)\b/)?.[0];
    const detail = userFacingError(error, t("phoneUse.toolFailed"));
    return <InlineError onRetry={retry}>
      {checking ? t("phoneUse.helper") : name} · {detail}{code && " (" + code + ")"}
    </InlineError>;
  }
  const step = phase === "input" ? "2/3" : phase === "reader" ? "3/3" : phase === "status" ? "1/3" : "";
  const message = phase === "inspect" ? t("phoneUse.helper") : checking ? t("phoneUse.checkTools") : t("phoneUse.installTool", { name });
  return <LoadingStatus>{step} {message}</LoadingStatus>;
}

export function useSimulatorTools(taskId: string, target: PhoneHost, enabled: boolean) {
  const [attempt, retry] = useState(0);
  const [readerRetry, setReaderRetry] = useState<string>();
  const [result, setResult] = useState<{ key: string; state?: Progress }>();
  const key = JSON.stringify([taskId, target, attempt]);
  // Reopening the same panel should resume video without a new check.
  const verified = result?.key === key && !result.state;
  useEffect(() => {
    if (!enabled || verified) return;
    let live = true;
    let phase: Phase = "status";
    void prepare(target, next => {
      phase = next;
      setResult({ key, state: { phase } });
    }, () => live, taskId).then(() => {
      if (live) setResult({ key });
    }).catch(error => {
      if (live) setResult({ key, state: { phase, error: error ?? "" } });
    });
    return () => { live = false; };
  }, [enabled, key, target, taskId, verified]);
  const state: Progress | undefined = enabled ? result?.key === key ? result.state : { phase: "status" } : undefined;
  return {
    // The element reader is optional. Start video as soon as input is available.
    blocked: !!state && state.phase !== "reader" && !(state.phase === "status" && readerRetry === key),
    feedback: state && <Feedback state={state} retry={() => {
      if (state.phase === "reader") setReaderRetry(JSON.stringify([taskId, target, attempt + 1]));
      retry(n => n + 1);
    }} />,
  };
}

export function PhoneTools({ target, taskId }: { target: PhoneHost; taskId?: string }) {
  const { t } = useI18n();
  const [report, setReport] = useState<Report>();
  const [state, setState] = useState<Progress>();
  const [request, setRequest] = useState<{ action: "inspect" | "status" | "updateReader" }>({ action: "inspect" });
  useEffect(() => {
    let live = true;
    let phase: Action = request.action;
    const progress = (next: Action) => {
      phase = next;
      setState({ phase });
    };
    async function execute() {
      // Avoid duplicate writes on development-mode effect replay.
      await Promise.resolve();
      if (!live) return;
      if (request.action === "status") await prepare(target, progress, () => live, taskId);
      if (request.action === "updateReader") {
        progress("updateReader");
        await run(target, "updateReader", taskId);
      }
      if (!live) return;
      progress("inspect");
      const next = await run<Report>(target, "inspect", taskId);
      if (live) { setReport(next); setState(undefined); }
    }
    void execute().catch(error => {
      if (live) setState({ phase, error: error ?? "" });
    });
    return () => { live = false; };
  }, [target, taskId, request]);
  const busy = !!state && state.error === undefined;
  return <div className="phone-tools-report">
    {report && Object.entries(report.versions).map(([name, version]) =>
      <div key={name}><strong>{name}</strong><span>{version || "—"}</span></div>)}
    {state && <Feedback state={state} retry={() => setRequest({ ...request })} />}
    <footer>
      <DialogButton disabled={busy} onClick={() => setRequest({ action: "inspect" })}>{t("reviewPanel.refresh")}</DialogButton>
      {report?.ios && <DialogButton disabled={busy} onClick={() => setRequest({ action: "status" })}>{t("phoneUse.repairIos")}</DialogButton>}
      {report && <DialogButton disabled={busy} onClick={() => setRequest({ action: "updateReader" })}>{t("phoneUse.updateHelper", { name: "agent-device" })}</DialogButton>}
    </footer>
  </div>;
}
