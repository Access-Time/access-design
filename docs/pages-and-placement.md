# Pages, navigation, and automatic placement

Status: implemented and tested in ticket 03. The canvas appearance, pan, zoom, Fit, and focus are in [canvas.md](canvas.md) (ticket 04).

## Discovery

The local process reads the design folder for each `GET /api/workspace` request. The viewer reads it again after each change below `screens/` (see [live-updates.md](live-updates.md)). Code: `src/workspace/readWorkspace.ts`. Shared rules: `src/design/pages.ts`.

- Every folder below `.design/screens/` is a page. Empty folders are pages too.
- Every file below `.design/screens/` whose name ends in `.html` (any case) is a screen. No registration, workspace file, or coordinate file is read.
- A screen directly inside `screens/` is a root-level screen. Its page path is `""`, and it shows as **Uncategorized**.
- A folder named `library` is an ordinary page.
- Symbolic links are not followed. Other files are ignored.

### Identity and order

- A screen is identified by its normalized path relative to the design folder, with forward slashes, for example `screens/booking/choose.html`. A page is identified by its folder path relative to `screens/`, for example `booking/mobile`.
- Paths are ordered in tree order: segment by segment, by UTF-16 code unit (`comparePaths`). A folder therefore comes directly before its contents: `booking`, `booking/mobile`, `booking-flow`. The order does not depend on locale, title, creation time, or the file system. Numbers are not compared by value, so `10-pay.html` comes before `2-reserve.html`. Use leading zeros when order matters.

### Snapshot

```ts
interface WorkspaceSnapshot {
  pages: { path: string }[];                 // tree order, includes empty folders
  screens: { path: string; page: string }[]; // tree order; page "" for root-level screens
}
```

## Names

- A screen name comes from its `<title>`, then its filename (see [screen-sizing.md](screen-sizing.md)). Navigation reads each screen source for its name, including screens that the canvas does not show.
- A page name comes from its own folder name: `-` and `_` become spaces, and the first letter becomes upper case (`booking-flow` becomes `Booking flow`).
- A canvas group label uses the full page path: `booking/mobile` becomes `Booking / Mobile`. As in the prototype, group labels show only when All pages is chosen. Each group stays a region named by its label.

## Navigation

The Pages panel lists, in this order:

1. **All pages**, with the number of all screens.
2. Every page in tree order, indented by depth, with the number of screens in the page and its descendants. The page's direct screens follow it.
3. **Uncategorized**, with the root-level screens, if there are any.

- Choosing a page shows only the screens in that page and its descendants. Uncategorized shows only root-level screens. Choosing a page clears the focused screen and fits the shown screens.
- Choosing a screen focuses it. If the screen is not on the chosen page, its own page becomes the chosen page. The canvas then centres the screen (see [canvas.md](canvas.md)).
- An empty page shows "No screens on this page. Add an HTML file to this folder to see it here." on the canvas.

## Automatic placement

Code: `src/viewer/components/Canvas/placement.ts`. Positions are derived on every render. They are never stored or written.

1. Take the shown screens (all screens, or those of the chosen page).
2. Group them by the page that holds them directly.
3. Order the groups by page tree order. Put the root-level group last, as in navigation.
4. Within a group, order screens by path.
5. Place all screens in one row with their tops aligned at y = 70. The first screen starts at x = 40. Each next screen starts 90 canvas pixels after the right edge of the previous one, within and between groups.
6. Place each group label at the x of its first screen, 38 pixels above the screen tops.

The spacing values come from the approved prototype. With the comparison fixture of the spec (360, 360, 360, and 860 wide), the screens land at x = 40, 490, 940, and 1390, which are the prototype's coordinates.

The width of each screen is its resolved frame width (metadata, then CSS, then fallback). Until a shown screen renders and reports its width, the 1920 fallback width holds its place. A hidden screen has no remembered width. When a screen's width changes, the screens after it move. The view does not move with them.

Placement is derived for the shown screens. Choosing a page therefore places its screens from the origin again.
