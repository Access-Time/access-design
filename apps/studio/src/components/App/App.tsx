import { Canvas } from "../Canvas";
import { PagesPanel } from "../PagesPanel";
import { useApp } from "./useApp";

export function App() {
  const {
    data,
    embeddedLayout,
    selectedPage,
    focusedScreen,
    viewRequest,
    panelOpen,
    panelOverCanvas,
    screenListsKey,
    changes,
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
    <div className={embeddedLayout ? "surface surface-embedded" : "surface"}>
      {data && (
        <PagesPanel
          data={data}
          selectedPage={selectedPage}
          focusedScreen={focusedScreen}
          open={panelOpen}
          screenListsKey={screenListsKey}
          onToggle={togglePanel}
          onSelectPage={selectPage}
          onShowAllScreens={showAllScreens}
          onFocusScreen={focusScreen}
        />
      )}
      <Canvas
        screens={screens}
        changes={changes}
        files={files}
        focusedScreen={focusedScreen}
        viewRequest={viewRequest}
        panelOpen={panelOverCanvas}
        onClearFocus={clearFocus}
        onFollowScreenLink={followScreenLink}
        message={message}
      />
    </div>
  );
}
