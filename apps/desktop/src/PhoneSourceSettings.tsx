import { useEffect, useState } from "react";
import { AppDialog, DialogButton } from "./AppDialog";
import { InlineError } from "./InlineError";
import { tauriTargetApi, type ExecutionTarget } from "./executionTargetClient";
import { excludedSources, saveExcludedSources, type PhoneHost } from "./phoneSources";
import { useI18n } from "./i18n";
import { userFacingError } from "./userFacingError";

export function PhoneSourceSettings({ onClose, onManage }: { onClose: () => void; onManage: () => void }) {
  const { t } = useI18n();
  const [hosts, setHosts] = useState<ExecutionTarget[]>();
  const [excluded, setExcluded] = useState(excludedSources);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void tauriTargetApi.list().then(entries => {
      if (live) setHosts(entries.map(entry => entry.target));
    }).catch(reason => { if (live) setError(userFacingError(reason, t("phoneUse.failed"))); });
    return () => { live = false; };
  }, [t]);
  function toggle(id: PhoneHost) {
    const next = excluded.includes(id) ? excluded.filter(other => other !== id) : [...excluded, id];
    try {
      saveExcludedSources(next);
      setExcluded(next);
    } catch (reason) { setError(userFacingError(reason, t("phoneUse.failed"))); }
  }
  return <AppDialog title={t("phoneUse.sources")} onCancel={onClose} actions={<>
    <DialogButton onClick={onManage}>{t("executionTargets.title")}…</DialogButton>
    <DialogButton tone="primary" onClick={onClose}>{t("common.close")}</DialogButton>
  </>}>
    <div className="phone-source-settings">
      <p>{t("phoneUse.sourceHint")}</p>
      <label><input type="checkbox" checked={!excluded.includes(null)} onChange={() => toggle(null)} />
        <span>{t("phoneUse.local")}</span></label>
      {hosts?.map(host => <label key={host.targetId}>
        <input type="checkbox" checked={!excluded.includes(host.targetId)} onChange={() => toggle(host.targetId)} />
        <span>{host.displayName}<small>SSH · {host.connection.destination}</small></span>
      </label>)}
      {!hosts && !error && <span role="status">{t("executionTargets.loading")}</span>}
      {error && <InlineError>{error}</InlineError>}
    </div>
  </AppDialog>;
}
