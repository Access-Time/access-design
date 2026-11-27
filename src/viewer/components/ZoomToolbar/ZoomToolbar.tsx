import { LucideIcon } from "../LucideIcon";

interface ZoomToolbarProps {
  /** The zoom percentage, such as "47%". */
  percentage: string;
  onZoomOut(): void;
  onZoomIn(): void;
  onFit(): void;
}

/** The floating bottom toolbar: zoom out, the zoom percentage, zoom in, and Fit. */
export function ZoomToolbar({ percentage, onZoomOut, onZoomIn, onFit }: ZoomToolbarProps) {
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
    </div>
  );
}
