import { Canvas } from "../Canvas";
import { PagesPanel } from "../PagesPanel";
import { useApp } from "./useApp";

export function App() {
  const {
    data,
    selectedPage,
    focusedScreen,
    viewRequest,
    panelOpen,
    feed,
    screens,
    selectPage,
    focusScreen,
    clearFocus,
    togglePanel,
    message,
  } = useApp();
  return (
    <div className="surface">
      {data && (
        <PagesPanel
          data={data}
          selectedPage={selectedPage}
          focusedScreen={focusedScreen}
          open={panelOpen}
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
        showGroupLabels={selectedPage === null}
        onClearFocus={clearFocus}
        message={message}
      />
    </div>
  );
}
