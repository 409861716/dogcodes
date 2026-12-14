import { useEffect, useState, type RefObject } from "react";
import { AppDialog, DialogButton } from "./AppDialog";
import { PhoneTools } from "./PhoneTools";
import { InlineError } from "./InlineError";
import { tauriTargetApi } from "./executionTargetClient";
import { phoneCall } from "./phoneUse";
import { excludedSources, saveExcludedSources, type PhoneHost, type Sources } from "./phoneSources";
import { useI18n } from "./i18n";
import { userFacingError } from "./userFacingError";

type Host = { id: string; name: string; destination?: string; connected: boolean };

async function loadHosts(detachedTask?: string): Promise<Host[]> {
  // Detached windows can see connected host names but cannot read SSH settings.
  if (detachedTask) {
    const { targets, names } = await phoneCall<Sources>(detachedTask, { type: "sources" });
    return targets.map(id => ({ id, name: names?.[id] ?? id, connected: true }));
  }
  return (await tauriTargetApi.list()).map(({ target, status }) => ({
    id: target.targetId, name: target.displayName, destination: target.connection.destination,
    connected: status?.phase === "connected",
  }));
}

export function PhoneSourceSettings({ onClose, onManage, detachedTask, returnFocus }: {
  returnFocus?: RefObject<HTMLElement | null>;
  onClose: () => void; onManage?: () => void; detachedTask?: string;
}) {
  const { t } = useI18n();
  const [hosts, setHosts] = useState<Host[]>();
  const [inspecting, setInspecting] = useState<PhoneHost>();
  const [excluded, setExcluded] = useState(excludedSources);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void loadHosts(detachedTask).then(entries => {
      if (live) setHosts(entries);
    }).catch(reason => { if (live) setError(userFacingError(reason, t("phoneUse.failed"))); });
    return () => { live = false; };
  }, [t, detachedTask]);
  function toggle(id: PhoneHost) {
    const next = excluded.includes(id) ? excluded.filter(other => other !== id) : [...excluded, id];
    try {
      saveExcludedSources(next);
      setExcluded(next);
    } catch (reason) { setError(userFacingError(reason, t("phoneUse.failed"))); }
  }
  return <AppDialog title={t("phoneUse.sources")} returnFocus={returnFocus} onCancel={onClose} actions={<>
    {onManage && <DialogButton onClick={onManage}>{t("executionTargets.title")}…</DialogButton>}
    <DialogButton tone="primary" onClick={onClose}>{t("common.close")}</DialogButton>
  </>}>
    <div className="phone-source-settings">
      <p>{t("phoneUse.sourceHint")}</p>
      {[{ id: null, name: t("phoneUse.local"), destination: "", connected: true },
        ...(hosts ?? [])].map(({ id, name, destination, connected }) => (
        <div key={id ?? "local"}>
          <div className="phone-source-row">
            <label><input type="checkbox" checked={!excluded.includes(id)} onChange={() => toggle(id)} />
              <span>{name}{destination && <small>SSH · {destination}</small>}</span>
            </label>
            {connected && <button type="button" className="phone-link" aria-expanded={inspecting === id}
              onClick={() => setInspecting(inspecting === id ? undefined : id)}>{t("phoneUse.helper")}</button>}
          </div>
          {inspecting === id && <PhoneTools target={id} taskId={detachedTask} />}
        </div>
      ))}
      {!hosts && !error && <span role="status">{t("executionTargets.loading")}</span>}
      {error && <InlineError>{error}</InlineError>}
    </div>
  </AppDialog>;
}
