// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { DemoCoreClient } from "./demoClient";

let root: Root, host: HTMLDivElement;

beforeEach(async () => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  HTMLElement.prototype.scrollIntoView = vi.fn();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<App client={new DemoCoreClient()} />));
  await act(async () => { await vi.advanceTimersByTimeAsync(200); });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("keeps the settings gear at the foot of the left rail, without the brand footer", () => {
  const rail = host.querySelector(".sidebar-rail")!;
  const settings = rail.querySelector<HTMLButtonElement>(".preferences-trigger")!;
  expect(settings).not.toBeNull();
  expect(settings.getAttribute("aria-label")).toBeTruthy();
  expect(settings.dataset.tooltip).toBeTruthy();
  expect(settings.hasAttribute("title")).toBe(false);
  expect(rail.lastElementChild?.contains(settings)).toBe(true);
  expect(host.querySelector(".sidebar-panel .preferences-trigger")).toBeNull();
  expect(host.querySelector(".brand-name")).toBeNull();
  expect(host.querySelector(".sidebar")?.textContent).not.toContain("dog.codes");
});

it("shows the agents' quota once, in a status bar across the window foot", () => {
  const bars = host.querySelectorAll(".composer-quota-bar");
  expect(bars).toHaveLength(1);
  const statusBar = host.querySelector(".app-status-bar")!;
  expect(statusBar.contains(bars[0])).toBe(true);
  // A sibling of the shell, so it spans the sidebar and the main area alike.
  expect(statusBar.previousElementSibling?.classList.contains("app-shell")).toBe(true);
  expect(host.querySelector(".composer-dock .composer-quota-bar, .welcome-stage .composer-quota-bar")).toBeNull();
  expect(statusBar.querySelector(".composer-quota-item")).not.toBeNull();
  expect(statusBar.querySelector(".composer-quota-refresh")?.getAttribute("aria-label")).toBeTruthy();
});
