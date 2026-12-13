import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Only the same-origin task window and its active composer participate.
// File objects are structured-cloned, without encoding screenshots as JSON.
const channelName = (task: string) => "dogcodes.workspace.attachments." + task;
export function useWorkspaceReceiver(task: string | null, add: (files: File[]) => void) {
  const receive = useRef(add);
  useLayoutEffect(() => { receive.current = add; });
  useLayoutEffect(() => {
    if (!task || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(channelName(task));
    channel.onmessage = ({data}) => {
      if (data === "probe") channel.postMessage("ready");
      else if (typeof data?.id === "string" && Array.isArray(data.files) && data.files.length &&
          data.files.every((file: unknown) => file instanceof File)) {
        receive.current(data.files);
        channel.postMessage({received: data.id});
      }
    };
    channel.postMessage("ready");
    return () => { channel.postMessage("away"); channel.close(); };
  }, [task]);
}

export function useWorkspaceSender(task: string, failed: () => void) {
  const [connected, setConnected] = useState<BroadcastChannel>();
  const error = useRef(failed);
  useLayoutEffect(() => { error.current = failed; });
  const pending = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(channelName(task));
    const timers = pending.current;
    channel.onmessage = ({data}) => {
      if (data === "ready") setConnected(channel);
      if (data === "away") setConnected(undefined);
      if (data?.received) {
        clearTimeout(timers.get(data.received));
        timers.delete(data.received);
      }
    };
    channel.postMessage("probe");
    return () => {
      timers.forEach(timer => clearTimeout(timer));
      timers.clear();
      channel.close();
      setConnected(undefined);
    };
  }, [task]);
  return connected ? (files: File[]) => {
    const id = crypto.randomUUID();
    try {
      connected.postMessage({id, files});
      pending.current.set(id, setTimeout(() => { pending.current.delete(id); error.current(); }, 4000));
    } catch { error.current(); }
  } : undefined;
}
