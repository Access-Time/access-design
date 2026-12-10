import { afterEach, expect, test } from "vitest";
import { findScreenLink, markScreenLinkAvailability } from "./screenLinks";

afterEach(() => document.body.replaceChildren());

/** A host with two prepared screens, as Studio mounts them. */
function screens(): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = `
    <div data-ad-screen="screens/booking/start.html">
      <div id="next" data-access-design-link="choose.html" data-ad-screen-link><span id="inner">Next</span></div>
      <a id="away" data-access-design-link="../library/list.html" data-ad-screen-link>Library</a>
      <a id="gone" data-access-design-link="gone.html" data-ad-screen-link>Gone</a>
      <div id="empty" data-access-design-link="" data-ad-screen-link>Empty</div>
      <a id="plain" href="choose.html">Plain</a>
    </div>
    <div data-ad-screen="screens/library/list.html">
      <button id="back" data-access-design-link="../booking/start.html" data-ad-screen-link>Back</button>
    </div>`;
  document.body.append(host);
  return host;
}

const byId = (id: string): Element => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`The test screens have no #${id}.`);
  return element;
};

test("finds the closest screen link of an event target with its source screen and raw value", () => {
  screens();
  expect(findScreenLink(byId("inner"))).toEqual({ source: "screens/booking/start.html", value: "choose.html" });
  expect(findScreenLink(byId("back"))).toEqual({ source: "screens/library/list.html", value: "../booking/start.html" });
  expect(findScreenLink(byId("empty"))).toEqual({ source: "screens/booking/start.html", value: "" });
  expect(findScreenLink(byId("plain"))).toBeUndefined();
  expect(findScreenLink(byId("inner").firstChild)).toBeUndefined();
  expect(findScreenLink(null)).toBeUndefined();
  expect(findScreenLink(window)).toBeUndefined();
});

test("an authored attribute outside a prepared screen link is not a screen link", () => {
  const host = document.createElement("div");
  host.innerHTML = '<div data-ad-screen="screens/a.html"><div id="raw" data-access-design-link="b.html">Raw</div></div><div id="loose" data-ad-screen-link data-access-design-link="b.html"></div>';
  document.body.append(host);
  expect(findScreenLink(byId("raw"))).toBeUndefined();
  expect(findScreenLink(byId("loose"))).toBeUndefined();
});

test("marks each screen link whose target is not a known screen, and unmarks it when the target comes back", () => {
  const host = screens();
  const unavailable = () => Array.from(host.querySelectorAll("[data-ad-screen-link-unavailable]"), (element) => element.id);
  const all = new Set(["screens/booking/start.html", "screens/booking/choose.html", "screens/library/list.html"]);

  markScreenLinkAvailability(host, all);
  expect(unavailable()).toEqual(["gone", "empty"]);

  markScreenLinkAvailability(host, new Set(["screens/booking/start.html", "screens/library/list.html", "screens/booking/gone.html"]));
  expect(unavailable()).toEqual(["next", "empty"]);

  markScreenLinkAvailability(host, all);
  expect(unavailable()).toEqual(["gone", "empty"]);
});
