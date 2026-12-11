import { Canvas } from "../Canvas";
import { PagesPanel } from "../PagesPanel";
import { useApp } from "./useApp";

export function App() {
  const {
    data,
    embedded,
    selectedPage,
    focusedScreen,
    viewRequest,
    panelOpen,
    screenListsKey,
    feed,
    files,
    screens,
    selectPage,
    showAllScreens,
    focusScreen,
    clearFocus,
    followScreenLink,
    togglePanel,
    message,
  } = useApp();
  return (
    <div className={embedded ? "surface surface-embedded" : "surface"}>
      {data && (
        <PagesPanel
          data={data}
          selectedPage={selectedPage}
          focusedScreen={focusedScreen}
          open={panelOpen}
          screenListsKey={screenListsKey}
          onToggle={togglePanel}
          onSelectPage={selectPage}
          onShowAllScreens={embedded ? showAllScreens : undefined}
          onFocusScreen={focusScreen}
        />
      )}
      <Canvas
        screens={screens}
        changes={feed}
        files={files}
        focusedScreen={focusedScreen}
        viewRequest={viewRequest}
        panelOpen={panelOpen && !embedded}
        onClearFocus={clearFocus}
        onFollowScreenLink={followScreenLink}
        message={message}
      />
    </div>
  );
}
