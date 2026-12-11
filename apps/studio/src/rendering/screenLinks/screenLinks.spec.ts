import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { DesignFolderData } from "@access-design/shared/snapshot";
import { designResourceUrl } from "../../lib/designResourceUrl";
import { serveDesignFiles, type DesignFile } from "../../test/designFiles";
import { prepareScreen } from "../prepareScreen";
import { createScreenLinkFlash, markScreenLinkAvailability, prepareScreenLink, screenLinkAt, screenLinkTarget } from ".";

const mountedScreens: { remove(): void }[] = [];
beforeEach(() => { vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => {
  for (const mounted of mountedScreens.splice(0)) mounted.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const start = { path: "screens/booking/start.html", page: "booking", name: "Start" };
const choose = { path: "screens/booking/choose.html", page: "booking", name: "Choose" };
const list = { path: "screens/library/list.html", page: "library", name: "List" };
const data: DesignFolderData = { pages: [{ path: "booking" }, { path: "library" }], screens: [start, choose, list] };

/** Prepares and mounts the screens at `paths` in one canvas world, as Studio shows them. */
async function mountWorld(files: Record<string, DesignFile>, paths: string[]): Promise<HTMLElement> {
  serveDesignFiles(files);
  const world = document.createElement("div");
  document.body.append(world);
  for (const path of paths) {
    const prepared = await prepareScreen(designResourceUrl(path), path);
    const host = document.createElement("div");
    world.append(host);
    mountedScreens.push(prepared.mount(host));
  }
  return world;
}

function byId(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`The test screens have no #${id}.`);
  return element;
}

const bookingScreens = {
  [start.path]: `
    <div id="next" data-access-design-link="choose.html"><span id="inner">Next</span></div>
    <a id="away" data-access-design-link="../library/list.html">Library</a>
    <a id="gone" data-access-design-link="gone.html">Gone</a>
    <div id="empty" data-access-design-link="">Empty</div>
    <a id="plain" href="choose.html">Plain</a>`,
  [list.path]: '<button id="back" data-access-design-link="../booking/start.html">Back</button>',
};

test("prepares screen links for keyboard focus, with a link role unless the element has an interactive role", () => {
  const host = document.createElement("div");
  host.innerHTML = `
    <div id="card" data-access-design-link="next.html">Card</div>
    <button id="button" data-access-design-link="next.html">Go</button>
    <a id="anchor" href="next.html" data-access-design-link="next.html">Next</a>
    <a id="bare" data-access-design-link="next.html">Bare</a>
    <span id="tab" role="tab" data-access-design-link="next.html">Tab</span>
    <img id="image" role="img" alt="" data-access-design-link="next.html">
    <div id="ranked" tabindex="3" data-access-design-link="">Ranked</div>
    <p id="text">Text</p>`;
  document.body.append(host);
  for (const element of host.querySelectorAll("*")) prepareScreenLink(element);
  const state = (id: string) => {
    const element = byId(id);
    return [element.hasAttribute("data-ad-screen-link"), element.getAttribute("tabindex"), element.getAttribute("role")];
  };
  expect(state("card")).toEqual([true, "0", "link"]);
  expect(state("button")).toEqual([true, "0", null]);
  expect(state("anchor")).toEqual([true, "0", null]);
  expect(state("bare")).toEqual([true, "0", "link"]);
  expect(state("tab")).toEqual([true, "0", "tab"]);
  expect(state("image")).toEqual([true, "0", "link"]);
  expect(state("ranked")).toEqual([true, "0", "link"]);
  expect(state("text")).toEqual([false, null, null]);
  expect(byId("card").getAttribute("data-access-design-link")).toBe("next.html");
});

test("a prepared screen cannot forge Studio states: links, availability, its source screen, or the flash", async () => {
  const world = await mountWorld({ [start.path]: `
    <div id="forged" data-ad-screen-link data-ad-screen-link-unavailable>Forged</div>
    <div id="forgedScreen" data-ad-screen="screens/library/list.html" data-ad-flash-screen-links="1">
      <div id="inner" data-access-design-link="choose.html">Inner</div>
    </div>
    <div id="hidden" data-access-design-link="gone.html" data-ad-screen-link-unavailable>Hidden</div>` }, [start.path]);
  const screen = world.querySelector("[data-ad-screen]");
  expect(byId("forged").hasAttribute("data-ad-screen-link")).toBe(false);
  expect(byId("forged").hasAttribute("data-ad-screen-link-unavailable")).toBe(false);
  expect(byId("forged").getAttribute("tabindex")).toBeNull();
  expect(screenLinkAt(byId("forged"))).toBeUndefined();
  expect(byId("forgedScreen").hasAttribute("data-ad-screen")).toBe(false);
  expect(byId("forgedScreen").hasAttribute("data-ad-flash-screen-links")).toBe(false);
  expect(byId("inner").closest("[data-ad-screen]")).toBe(screen);
  // The link resolves from the real screen, so it leads to the booking screen and not the library one.
  expect(screenLinkAt(byId("inner"))).toEqual({ source: start.path, value: "choose.html" });
  expect(byId("hidden").hasAttribute("data-ad-screen-link-unavailable")).toBe(false);
});

test("finds the closest screen link of an event target with its source screen and raw value", async () => {
  await mountWorld(bookingScreens, [start.path, list.path]);
  expect(screenLinkAt(byId("inner"))).toEqual({ source: start.path, value: "choose.html" });
  expect(screenLinkAt(byId("back"))).toEqual({ source: list.path, value: "../booking/start.html" });
  expect(screenLinkAt(byId("empty"))).toEqual({ source: start.path, value: "" });
  expect(screenLinkAt(byId("plain"))).toBeUndefined();
  expect(screenLinkAt(byId("inner").firstChild)).toBeUndefined();
  expect(screenLinkAt(null)).toBeUndefined();
  expect(screenLinkAt(window)).toBeUndefined();
  expect(screenLinkAt({})).toBeUndefined();
});

test("an authored attribute outside a prepared screen link, or a link outside a mounted screen, is not a screen link", () => {
  const host = document.createElement("div");
  host.innerHTML = '<div data-ad-screen="screens/a.html"><div id="raw" data-access-design-link="b.html">Raw</div></div><div id="loose" data-ad-screen-link data-access-design-link="b.html"></div>';
  document.body.append(host);
  expect(screenLinkAt(byId("raw"))).toBeUndefined();
  expect(screenLinkAt(byId("loose"))).toBeUndefined();
});

test("a screen link leads to a known screen record, and to nothing when its target is not available", () => {
  expect(screenLinkTarget({ source: start.path, value: "choose.html#step" }, data)).toBe(choose);
  expect(screenLinkTarget({ source: start.path, value: "../library/list.html" }, data)).toBe(list);
  expect(screenLinkTarget({ source: start.path, value: "start.html" }, data)).toBe(start);
  for (const value of ["missing.html", "", "https://example.com/", "../../theme.css"]) {
    expect(screenLinkTarget({ source: start.path, value }, data)).toBeUndefined();
  }
  // Each data object is its own set of screens.
  expect(screenLinkTarget({ source: start.path, value: "choose.html" }, { ...data, screens: [start] })).toBeUndefined();
  expect(screenLinkTarget({ source: start.path, value: "choose.html" }, data)).toBe(choose);
});

test("marks each screen link whose target is not available, and unmarks it when the target comes back", async () => {
  const world = await mountWorld(bookingScreens, [start.path, list.path]);
  const unavailable = () => Array.from(world.querySelectorAll("[data-ad-screen-link-unavailable]"), (element) => element.id);

  markScreenLinkAvailability(world, data);
  expect(unavailable()).toEqual(["gone", "empty"]);

  const gone = { path: "screens/booking/gone.html", page: "booking", name: "Gone" };
  markScreenLinkAvailability(world, { ...data, screens: [start, list, gone] });
  expect(unavailable()).toEqual(["next", "empty"]);

  markScreenLinkAvailability(world, data);
  expect(unavailable()).toEqual(["gone", "empty"]);
});

test("a flash marks the world until the flash ends, and a new flash restarts it with a new value", () => {
  vi.useFakeTimers();
  const world = document.createElement("div");
  const value = () => world.getAttribute("data-ad-flash-screen-links");
  const flash = createScreenLinkFlash(world);
  flash.flash();
  const first = value();
  expect(first).not.toBeNull();
  vi.advanceTimersByTime(1500);
  flash.flash();
  // A changed value starts the CSS animation again.
  expect(value()).not.toBe(first);
  expect(value()).not.toBeNull();
  vi.advanceTimersByTime(1599);
  expect(value()).not.toBeNull();
  vi.advanceTimersByTime(1);
  expect(value()).toBeNull();
  flash.flash();
  expect(value()).toBe(first);
  flash.stop();
  expect(value()).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});

test("a click on a screen link with an href does not navigate the document", async () => {
  await mountWorld({ [start.path]: '<a id="next" href="choose.html" data-access-design-link="choose.html">Next</a>' }, [start.path]);
  const before = location.href;
  expect(byId("next").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))).toBe(false);
  byId("next").click();
  expect(location.href).toBe(before);
});

test("screen link styles show a pointer and outline without design selectors, and mark the unavailable state", async () => {
  const world = await mountWorld({ [start.path]: `<style>
      a, div { cursor: text; outline: none; }
    </style>
    <div id="next" data-access-design-link="choose.html">Link</div>
    <div id="missing" data-access-design-link="missing.html">Missing</div>
    <div id="other">Other</div>` }, [start.path]);
  markScreenLinkAvailability(world, data);
  const outline = (element: Element) => getComputedStyle(element).outlineStyle;

  expect(getComputedStyle(byId("next")).cursor).toBe("pointer");
  expect(getComputedStyle(byId("other")).cursor).toBe("text");
  expect(getComputedStyle(byId("missing")).cursor).toBe("not-allowed");
  expect(outline(byId("next"))).toBe("none");

  byId("next").focus({ focusVisible: true } as FocusOptions);
  expect(document.activeElement).toBe(byId("next"));
  expect(outline(byId("next"))).toBe("solid");
  byId("missing").focus({ focusVisible: true } as FocusOptions);
  expect(outline(byId("missing"))).toBe("dashed");
  byId("missing").blur();
  expect(outline(byId("missing"))).toBe("none");
});

test("a prepared world flashes every screen link, and only screen links, with the availability marks and the flash curve", async () => {
  const world = await mountWorld({
    [start.path]: `<style>
        a, div { outline: none; }
        #next { background-color: rgb(10, 20, 30); }
      </style>
      <div id="next" data-access-design-link="choose.html">Link</div>
      <div id="missing" data-access-design-link="missing.html">Missing</div>
      <div id="forged" data-ad-screen-link>Forged</div>
      <div id="other">Other</div>`,
    [list.path]: '<button id="back" data-access-design-link="../booking/start.html">Back</button>',
  }, [start.path, list.path]);
  markScreenLinkAvailability(world, data);
  vi.useFakeTimers();
  const link = byId("next");
  const outline = (id: string) => getComputedStyle(byId(id)).outlineStyle;
  const flash = createScreenLinkFlash(world);

  flash.flash();
  expect([outline("next"), outline("back"), outline("missing"), outline("forged"), outline("other")])
    .toEqual(["solid", "solid", "dashed", "none", "none"]);
  const animation = () => getComputedStyle(link).animationName;
  const first = animation();
  expect(first).not.toBe("none");
  // A new flash restarts the animation with another name.
  flash.flash();
  expect(animation()).not.toBe(first);

  // The marks fade in, pulse like a wave, then fade out.
  const [running] = link.getAnimations();
  const outlineColor = () => getComputedStyle(link).outlineColor;
  const faint = /^rgba\(69, 101, 216, 0(\.0\d*)?\)$|^rgba\(0, 0, 0, 0\)$/;
  running!.currentTime = 0;
  expect(outlineColor()).toMatch(faint);
  running!.currentTime = 480;
  expect(outlineColor()).toBe("rgb(69, 101, 216)");
  running!.currentTime = 720;
  expect(outlineColor()).toBe("rgba(69, 101, 216, 0.8)");
  running!.currentTime = 960;
  expect(outlineColor()).toBe("rgb(69, 101, 216)");
  // The flash keeps the author background, so a dark button does not turn see-through.
  expect(getComputedStyle(link).backgroundColor).toBe("rgb(10, 20, 30)");
  running!.currentTime = 1599;
  expect(outlineColor()).toMatch(faint);

  vi.advanceTimersByTime(1600);
  expect([outline("next"), outline("missing")]).toEqual(["none", "none"]);
});
