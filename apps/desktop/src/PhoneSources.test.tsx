// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "./i18n";
import { PhonePanel } from "./PhonePanel";
import { WorkspaceShell } from "./WorkspaceShell";
import { noDevice } from "./phoneUse";
import { orderedHosts, excludedSources, saveExcludedSources } from "./phoneSources";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), Channel: class {} }));
const sources = { project: "builder", current: "builder", targets: ["other", "builder"], names: { builder:"Build Mac", other:"Other" } };

it("orders the project first and filters additional sources without duplicating local", () => {
  expect(orderedHosts(sources, [])).toEqual(["builder", null, "other"]);
  expect(orderedHosts(sources, ["builder", "other"])).toEqual(["builder", null]);
  expect(orderedHosts({...sources,project:null}, [null])).toEqual([null, "other", "builder"]);
  expect(orderedHosts({...sources,targets:[]}, [])).toEqual([null]);
});

it("routes identical Android serials and tabs by host while another host is offline", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const device = {platform:"android",id:"emulator-5554"};
  const list = {devices:[{...device,name:"Pixel",ready:true}],available:true};
  let current: string | null = "builder";
  let selected: typeof device | null = null;
  const opened: (string | null)[] = [];
  const mock = vi.mocked(invoke);
  mock.mockImplementation(async (_, payload) => {
    const {call} = payload as {call:{type:string;target:string|null;device:typeof device}};
    switch (call.type) {
      case "sources": return {...sources,current};
      case "list": return {...list,target:current,session:{...noDevice,selected}};
      case "discover":
        if(call.target==="other") throw Error("offline");
        return list;
      case "openDevice":
        opened.push(call.target);
        selected=call.device;
        current=call.target;
        return {...noDevice,selected};
      case "frame": return {image:"YQ==",device:selected,version:"first",width:10,height:20};
      case "status": return {...noDevice,selected};
      case "close": selected=null; return noDevice;
      default: return {};
    }
  });
  try {
    await act(async () => root.render(<I18nProvider language="en"><PhonePanel taskId="task" onClose={()=>{}} /></I18nProvider>));
    const labels = () => Array.from(host.querySelectorAll(".phone-source-name"), node=>node.textContent);
    expect(labels()).toEqual(["Build Mac","This computer"]);
    expect(host.textContent).toContain("Other");
    expect(host.textContent).not.toContain("Follow project");
    const click = async (selector:string) => act(async () => host.querySelector<HTMLButtonElement>(selector)!.click());
    await click('[aria-label="Open Pixel · Build Mac"]');
    await click('[aria-label="All devices"]');
    await click('[aria-label="Open Pixel · This computer"]');
    expect(host.querySelectorAll(".phone-tabs [role=tab]")).toHaveLength(2);
    expect(host.querySelector(".phone-tabs [aria-selected=true]")?.textContent).toContain("This computer");
    await click(".phone-tabs [aria-selected=false]");
    expect(opened).toEqual(["builder", null, "builder"]);
    expect(host.querySelector(".phone-tabs [aria-selected=true]")?.textContent).toContain("Build Mac");
    await click('[aria-label="All devices"]');
    await act(async () => saveExcludedSources([null]));
    expect(labels()).toEqual(["Build Mac"]);
    expect(mock).toHaveBeenCalledWith("core_phone_use",{taskId:"task",call:{type:"close",expectedTarget:"builder"}});
  } finally {
    await act(async () => root.unmount());
    host.remove();
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it.each([false, true])("opens device sources from the device toolbar (detached: %s)", async detached => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLDialogElement.prototype.showModal ??= function(this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function(this: HTMLDialogElement) { this.open = false; };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const manage = vi.fn();
  const mock = vi.mocked(invoke).mockReset().mockImplementation(async (name, args) => {
    if (name === "core_execution_target") return [{
      target: { targetId: "builder", displayName: "Build Mac", connection: { destination: "build" } },
      status: { phase: "connected" },
    }];
    if (name === "core_phone_tools") return { ios: true, versions: { npm: "11" } };
    if ((args as { call: { type: string } }).call.type === "sources") return { ...sources, targets: ["builder"] };
    return { devices: [], available: true, target: "builder", session: noDevice };
  });
  try {
    await act(async () => root.render(<I18nProvider language="en">
      <WorkspaceShell task="task" desktop open standalone={detached} page="phone" select={() => {}} onClose={() => {}}>
        <PhonePanel taskId="task" onClose={() => {}} onManageTargets={detached ? undefined : manage} />
      </WorkspaceShell>
    </I18nProvider>));
    const button = host.querySelector<HTMLButtonElement>('.phone-tabs [aria-label="Device sources"]')!;
    await act(async () => button.click());
    const inputs = document.querySelectorAll<HTMLInputElement>(".phone-source-settings input");
    expect(inputs).toHaveLength(2);
    await act(async () => inputs[1]!.click());
    expect(excludedSources()).toEqual(["builder"]);
    expect(mock.mock.calls.filter(([name]) => name === "core_execution_target")).toHaveLength(detached ? 0 : 1);
    await act(async () => document.querySelectorAll<HTMLButtonElement>(".phone-source-settings .phone-link")[1]!.click());
    expect(mock).toHaveBeenCalledWith("core_phone_tools", {
      taskId: detached ? "task" : undefined, call: { target: "builder", action: "inspect" },
    });
    const buttons = [...document.querySelectorAll<HTMLButtonElement>("dialog > footer button")];
    expect(buttons).toHaveLength(detached ? 1 : 2);
    await act(async () => buttons[0]!.click());
    expect(manage).toHaveBeenCalledTimes(detached ? 0 : 1);
    expect(document.querySelector(".phone-source-settings")).toBeNull();
    expect(document.activeElement).toBe(button);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});
