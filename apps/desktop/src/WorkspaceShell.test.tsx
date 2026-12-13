// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { I18nProvider } from "./i18n";
import { WorkspaceShell, useWorkspacePage, useWorkspaceStatus, type PageId } from "./WorkspaceShell";
import { RunOutputResize } from "./RunOutputTools";

function Device({ page }: { page: PageId }) {
  useWorkspaceStatus("phone", page === "phone", "recording", "recording");
  return null;
}

it("keeps one keyboard navigation row, protects recording and remembers each task independently", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const detach = vi.fn();
  const close = vi.fn();
  function Fixture({ task }: { task: string }) {
    const { page, select } = useWorkspacePage(task);
    return <I18nProvider language="en"><WorkspaceShell task={task} page={page} select={select}
      desktop open onClose={close} onDetach={detach}><Device page={page} /></WorkspaceShell></I18nProvider>;
  }
  const render = (task: string) => act(async () => root.render(<Fixture task={task} />));
  const tabs = () => host.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  const dialogs = HTMLDialogElement.prototype;
  const old = { showModal: dialogs.showModal, close: dialogs.close };
  Object.assign(dialogs, { showModal(this: HTMLDialogElement) { this.open = true; }, close(this: HTMLDialogElement) { this.open = false; } });
  try {
    await render("a");
    const row = host.querySelector("header");
    expect(tabs()).toHaveLength(5);
    expect(host.querySelector<HTMLButtonElement>(".review-detach")?.disabled).toBe(true);
    await act(async () => { tabs()[0]!.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })); });
    expect(document.activeElement).toBe(tabs()[4]);
    expect(tabs()[4]!.dataset.status).toBe("recording");
    await act(async () => tabs()[3]!.click());
    expect(tabs()[4]!.getAttribute("aria-selected")).toBe("true");
    await act(async () => document.querySelector<HTMLButtonElement>("dialog footer button")!.click());
    expect(tabs()[4]!.getAttribute("aria-selected")).toBe("true");
    await act(async () => tabs()[3]!.click());
    await act(async () => document.querySelector<HTMLButtonElement>("dialog footer button:last-child")!.click());
    expect(tabs()[3]!.getAttribute("aria-selected")).toBe("true");
    expect(tabs()[4]!.dataset.status).not.toBe("recording");
    await act(async () => host.querySelector<HTMLButtonElement>(".review-detach")!.click());
    expect(detach).toHaveBeenCalledWith({ preview: "browser" });
    await render("b");
    expect(tabs()[0]!.getAttribute("aria-selected")).toBe("true");
    await act(async () => tabs()[2]!.click());
    await render("a");
    expect(tabs()[3]!.getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector("header")).toBe(row);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    Object.assign(dialogs, old);
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});

it("resizes terminal output within bounds and restores the initial proportion", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  const set = vi.fn();
  try {
    await act(async () => root.render(<RunOutputResize value={84} set={set} />));
    const bar = host.querySelector('[role="separator"]')!;
    for (const key of ["ArrowUp","Home","ArrowDown"]) bar.dispatchEvent(new KeyboardEvent("keydown", {key,bubbles:true}));
    bar.dispatchEvent(new MouseEvent("dblclick", {bubbles:true}));
    expect(set.mock.calls).toEqual([[85],[20],[79],[45]]);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
