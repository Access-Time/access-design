import { LucideIcon } from "../LucideIcon";

interface ZoomToolbarProps {
  percentage: string;
  showScreenLinks: boolean;
  onZoomOut(): void;
  onZoomIn(): void;
  onFit(): void;
  onToggleShowScreenLinks(): void;
}

export function ZoomToolbar({ percentage, showScreenLinks, onZoomOut, onZoomIn, onFit, onToggleShowScreenLinks }: ZoomToolbarProps) {
  return (
    <div className="floating toolbar" role="toolbar" aria-label="Canvas zoom controls">
      <button type="button" aria-label="Zoom out" onClick={onZoomOut}>
        <LucideIcon name="minus" />
      </button>
      <span className="zoom-label">{percentage}</span>
      <button type="button" aria-label="Zoom in" onClick={onZoomIn}>
        <LucideIcon name="plus" />
      </button>
      <div className="separator" />
      <button type="button" onClick={onFit}>
        Fit
      </button>
      <div className="separator show-links-separator" />
      <button type="button" className="show-links-toggle" aria-pressed={showScreenLinks} onClick={onToggleShowScreenLinks}>
        Show links
      </button>
    </div>
  );
}
