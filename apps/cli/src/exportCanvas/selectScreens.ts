import type { ScreenData } from "@access-design/shared/snapshot";

/** Resolves paths first, then exact display names. Repeated selectors add a screen only once. */
export function selectScreens(screens: readonly ScreenData[], selectors: readonly string[]): ScreenData[] {
  const selected = new Map<string, ScreenData>();
  for (const selector of selectors) {
    const byPath = screens.find((screen) => screen.path === selector);
    const matches = byPath ? [byPath] : screens.filter((screen) => screen.name === selector);
    const [screen] = matches;
    if (!screen) throw new Error(`No screen matches ${JSON.stringify(selector)}. Use its name or path relative to the design folder.`);
    if (matches.length > 1) {
      throw new Error(`Screen name ${JSON.stringify(selector)} is ambiguous. Use one of these paths: ${matches.map((match) => match.path).join(", ")}.`);
    }
    selected.set(screen.path, screen);
  }
  return [...selected.values()];
}
