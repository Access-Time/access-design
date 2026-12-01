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
    <div className="surface">
      {data && (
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
