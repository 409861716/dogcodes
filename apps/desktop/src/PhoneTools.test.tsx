// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "./i18n";
import { PhonePanel } from "./PhonePanel";
import { PhoneTools } from "./PhoneTools";
import { noDevice } from "./phoneUse";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), Channel: class {} }));
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const device = { platform: "ios", id: "sim" };
const mock = vi.mocked(invoke);
const actions = () => mock.mock.calls.filter(([name]) => name === "core_phone_tools")
  .map(([, args]) => (args as { call: { action: string } }).call.action);

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  mock.mockReset();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open(perform: (action: string) => unknown, physical = false) {
  mock.mockImplementation(async (name, args) => {
    const { call } = args as { call: { type: string; target: string; action: string } };
    if (name === "core_phone_tools") {
      if (call.target !== "mac") throw Error("wrong host");
      return perform(call.action);
    }
    if (call.type === "list") return {
      devices: [{ ...device, name: "iPhone", ready: true, physical }],
      session: { ...noDevice, selected: device }, target: "mac", iosAvailable: true,
    };
    if (call.type === "frame") return { image: "YQ==", device, width: 1, height: 2 };
    return {};
  });
  await act(async () => root.render(<I18nProvider language="en"><PhonePanel taskId="test" onClose={() => {}} /></I18nProvider>));
}

it("checks the selected host and skips installed iOS tools", async () => {
  await open(() => ({ input: true, reader: true }));
  for (const visible of [false, true]) {
    await act(async () => root.render(<I18nProvider language="en"><PhonePanel taskId="test" visible={visible} onClose={() => {}} /></I18nProvider>));
  }
  expect(actions()).toEqual(["status"]);
  expect(host.querySelector("img")).toBeTruthy();
});

it("shows the install phase, blocks preview on input failure, then checks again on retry", async () => {
  let reject!: (reason: Error) => void;
  let installed = false;
  await open(action => {
    if (action === "status") return { input: false, reader: true };
    if (!installed) return new Promise((_, fail) => { reject = fail; });
  });
  expect(host.textContent).toContain("2/3");
  expect(host.textContent).toContain("@expo/serve-sim");
  await act(async () => reject(Error("NPM_MISSING private details")));
  expect(host.textContent).toContain("NPM_MISSING");
  expect(host.textContent).not.toContain("private details");
  expect(host.querySelector("img")).toBeNull();
  installed = true;
  await act(async () => host.querySelector<HTMLButtonElement>(".inline-error-retry")!.click());
  expect(actions()).toEqual(["status", "input", "status", "input"]);
  expect(host.querySelector("img")).toBeTruthy();
});

it("keeps manual preview when the optional reader fails", async () => {
  await open(action => {
    if (action === "status") return { input: true, reader: false };
    throw Error("ENOSPC");
  });
  expect(actions()).toEqual(["status", "reader"]);
  expect(host.textContent).toContain("agent-device");
  expect(host.querySelector("img")).toBeTruthy();
});

it("skips simulator dependencies on physical devices", async () => {
  await open(() => ({}), true);
  expect(actions()).toEqual([]);
});

it("repairs only missing components and refreshes the report without a task", async () => {
  mock.mockImplementation(async (_, args) => {
    const { call } = args as { call: { action: string } };
    if (call.action === "inspect") return { ios: true, versions: { npm: "11" } };
    return { input: false, reader: true };
  });
  await act(async () => root.render(<I18nProvider language="en"><PhoneTools target={null} /></I18nProvider>));
  await act(async () => [...host.querySelectorAll("button")].find(b => b.textContent === "Repair iOS components")!.click());
  expect(actions()).toEqual(["inspect", "status", "input", "inspect"]);
});
