import { Canvas } from "../Canvas";
import { PagesPanel } from "../PagesPanel";
import { useApp } from "./useApp";

export function App() {
  const {
    data,
    embedded,
    pageLinks,
    selectedPage,
    focusedScreen,
    viewRequest,
    panelOpen,
    screenListsKey,
    feed,
    screens,
    selectPage,
    focusScreen,
    clearFocus,
    togglePanel,
    message,
  } = useApp();
  return (
    <div className={embedded ? "surface surface-embedded" : "surface"}>
      {embedded && (
        <nav className="floating export-page-links" aria-label="Exported pages">
          {pageLinks.map(({ path, title }) => (
            <button
              key={path === null ? "all" : `page:${path}`}
              type="button"
              aria-current={selectedPage === path ? "page" : undefined}
              onClick={() => selectPage(path)}
            >
              {title}
            </button>
          ))}
        </nav>
      )}
      {data && !embedded && (
        <PagesPanel
          data={data}
          selectedPage={selectedPage}
          focusedScreen={focusedScreen}
          open={panelOpen}
          screenListsKey={screenListsKey}
          onToggle={togglePanel}
          onSelectPage={selectPage}
          onFocusScreen={focusScreen}
        />
      )}
      <Canvas
        screens={screens}
        changes={feed}
        focusedScreen={focusedScreen}
        viewRequest={viewRequest}
        panelOpen={panelOpen}
        onClearFocus={clearFocus}
        message={message}
      />
    </div>
  );
}
