import { useEffect, useState } from "react";
import { deviceKey, phoneCall, type DeviceInventory, type DeviceRef } from "./phoneUse";

export type PhoneHost = string | null;
export type Sources = { targets: string[]; project: PhoneHost; current: PhoneHost; names?: Record<string,string> };
type Snapshot = Pick<DeviceInventory, "devices" | "available" | "iosAvailable">;
const preference = "dogcodes.phone.excludedSources";
const change = "dogcodes:phone-sources";
export const hostKey = (device: DeviceRef & {target?: PhoneHost}) => JSON.stringify([device.target ?? null, deviceKey(device)]);
export function excludedSources(): PhoneHost[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(preference) ?? "[]");
    return Array.isArray(saved) ? saved.filter(id => id === null || typeof id === "string") : [];
  } catch { return []; }
}
export function saveExcludedSources(hosts: PhoneHost[]) {
  localStorage.setItem(preference, JSON.stringify(hosts));
  window.dispatchEvent(new Event(change));
}

export function orderedHosts(sources: Sources, excluded: PhoneHost[]) {
  const connected = [null, ...sources.targets];
  return [...new Set([sources.project, ...connected])]
    .filter(id => connected.includes(id) && (id === sources.project || !excluded.includes(id)));
}

// The active host uses the normal session list (including AVD rebinding).
// Other hosts are read independently and can never modify that session.
export function usePhoneSources(task: string, visible: boolean, browsing: boolean, inventory?: DeviceInventory) {
  const [sources, setSources] = useState<Sources>();
  const [snapshots, setSnapshots] = useState(new Map<PhoneHost, Snapshot>());
  const [excluded, setExcluded] = useState(excludedSources);
  const [failures, setFailures] = useState<PhoneHost[]>([]);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(n => n + 1);
  const primary = inventory?.target;
  useEffect(() => {
    if (!visible) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const update = () => { setExcluded(excludedSources()); refresh(); };
    const storage = (event: StorageEvent) => { if (!event.key || event.key === preference) update(); };
    const run = async () => {
      try {
        if (document.hidden) return;
        const info = await phoneCall<Sources>(task, { type: "sources" });
        if (!live || !Array.isArray(info?.targets) || info.project === undefined) return;
        setSources(info);
        if (!browsing) return;
        const active = info.current;
        const extra = orderedHosts(info, excluded).filter(id => id !== active);
        setPending(extra.length > 0);
        setFailures([]);
        setSnapshots(old => new Map([...old].filter(([id]) => extra.includes(id))));
        await Promise.all(extra.map(async target => {
          try {
            const data = await phoneCall<Snapshot>(task, {type: "discover", target});
            if (live) setSnapshots(old => new Map(old).set(target, data));
          } catch {
            if (!live) return;
            setSnapshots(old => { const next = new Map(old); next.delete(target); return next; });
            setFailures(old => [...old, target]);
          }
        }));
      } catch {
        // A legacy host still provides its normal inventory.
      } finally {
        if (live) {
          setPending(false);
          if (browsing) timer = setTimeout(run, 15000);
        }
      }
    };
    setExcluded(previous => {
      const saved = excludedSources();
      return JSON.stringify(previous) === JSON.stringify(saved) ? previous : saved;
    });
    void run();
    window.addEventListener(change, update);
    window.addEventListener("storage", storage);
    window.addEventListener("focus", refresh);
    return () => {
      live = false;
      clearTimeout(timer);
      window.removeEventListener(change, update);
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", refresh);
    };
  }, [task, visible, browsing, excluded, revision]);

  const active = primary === undefined ? sources?.current ?? null : primary;
  const hosts = sources ? orderedHosts(sources, excluded) : [active];
  const devices = hosts.flatMap(target => {
    const data = target === active ? inventory : snapshots.get(target);
    return (data?.devices ?? []).map(device => ({...device, target}));
  });
  return { devices, active, names: sources?.names ?? {}, hosts, pending, failures, refresh,
    available: inventory?.available || hosts.some(id => snapshots.get(id)?.available) };
}
