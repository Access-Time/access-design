import { afterEach, expect, test } from "vitest";
import {
  pauseAnimationsBelowZoom,
  pauseChange,
  pauseWorldAnimations as startPause,
  type WorldAnimationPause,
} from "./worldAnimationPause";

const started: WorldAnimationPause[] = [];

/** Starts a pause that `afterEach` stops, so no test leaves its stylesheet adopted. */
function pauseWorldAnimations(world: HTMLElement, zoom: number): WorldAnimationPause {
  const pause = startPause(world, zoom);
  started.push(pause);
  return pause;
}

afterEach(() => {
  for (const pause of started.splice(0)) pause.stop();
  expect(document.adoptedStyleSheets).toHaveLength(0);
  document.body.replaceChildren();
});

/** A world with one screen element that animates `width` without end. */
function animatedWorld(): { world: HTMLElement; screen: HTMLElement } {
  const world = document.createElement("div");
  const screen = document.createElement("div");
  screen.style.animation = "grow 1s linear infinite";
  const keyframes = document.createElement("style");
  keyframes.textContent = "@keyframes grow { from { width: 10px } to { width: 100px } }";
  world.append(screen);
  document.body.append(keyframes, world);
  return { world, screen };
}

const playState = (element: Element): AnimationPlayState => {
  const [animation] = element.getAnimations();
  if (!animation) throw new Error("The element has no animation.");
  return animation.playState;
};

const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

test("pauses below 25% zoom and runs at 25% and above", () => {
  expect(pauseAnimationsBelowZoom).toBe(0.25);
  expect(pauseChange(false, 0.249)).toEqual({ paused: true, changed: true });
  expect(pauseChange(false, 0.25)).toEqual({ paused: false, changed: false });
  expect(pauseChange(true, 0.25)).toEqual({ paused: false, changed: true });
  expect(pauseChange(true, 0.03)).toEqual({ paused: true, changed: false });
  expect(pauseChange(false, 2)).toEqual({ paused: false, changed: false });
});

test("pauses the world's animations below the threshold and runs them again at the threshold", () => {
  const { world, screen } = animatedWorld();
  const screenStyle = screen.getAttribute("style");
  const pause = pauseWorldAnimations(world, 0.1);
  expect(playState(screen)).toBe("paused");
  pause.show(0.2);
  expect(playState(screen)).toBe("paused");
  pause.show(0.25);
  expect(playState(screen)).toBe("running");
  pause.show(1);
  expect(playState(screen)).toBe("running");
  pause.show(0.24);
  expect(playState(screen)).toBe("paused");
  expect(world.hasAttribute("style")).toBe(false);
  expect(screen.getAttribute("style")).toBe(screenStyle);
});

test("does not touch animations outside the world", () => {
  const { world } = animatedWorld();
  const { screen: outside } = animatedWorld();
  pauseWorldAnimations(world, 0.1);
  expect(playState(outside)).toBe("running");
});

test("keeps the current frame while paused and continues from it", async () => {
  const { world, screen } = animatedWorld();
  const pause = pauseWorldAnimations(world, 1);
  const [animation] = screen.getAnimations();
  animation!.currentTime = 400;
  pause.show(0.1);
  const pausedAt = animation!.currentTime;
  expect(pausedAt).toBeCloseTo(400, -1);
  await nextFrame();
  await nextFrame();
  expect(animation!.currentTime).toBe(pausedAt);
  pause.show(0.5);
  await animation!.ready;
  await nextFrame();
  expect(Number(animation!.currentTime)).toBeGreaterThan(Number(pausedAt));
  expect(Number(animation!.currentTime)).toBeLessThan(Number(pausedAt) + 400);
});

test("pauses animations that start later, including those of pseudo-elements", () => {
  const { world } = animatedWorld();
  pauseWorldAnimations(world, 0.1);
  const later = document.createElement("p");
  later.className = "later";
  const style = document.createElement("style");
  style.textContent = ".later::before { content: ''; animation: grow 1s infinite; } .later { animation: grow 2s infinite; }";
  document.body.append(style);
  world.append(later);
  const animations = later.getAnimations({ subtree: true });
  expect(animations).toHaveLength(2);
  expect(animations.map((animation) => animation.playState)).toEqual(["paused", "paused"]);
});

test("stopping removes the pause and its stylesheet", () => {
  const { world, screen } = animatedWorld();
  const sheets = document.adoptedStyleSheets.length;
  const pause = pauseWorldAnimations(world, 0.1);
  pause.stop();
  expect(playState(screen)).toBe("running");
  expect(document.adoptedStyleSheets).toHaveLength(sheets);
  expect(world.attributes).toHaveLength(0);
});
