import { LucideIcon } from "../LucideIcon";

interface PageButtonProps {
  label: string;
  current: boolean;
  accessibleName?: string;
  count?: number;
  title?: string;
  paddingLeft?: number;
  onSelect(): void;
}

export function PageButton({ label, current, accessibleName, count, title, paddingLeft, onSelect }: PageButtonProps) {
  return (
    <button
      type="button"
      className="folder-row"
      aria-label={accessibleName}
      aria-current={current ? "page" : undefined}
      title={title}
      style={paddingLeft === undefined ? undefined : { paddingLeft }}
      onClick={onSelect}
    >
      <span className="tree-slot" />
      <span className="folder-icon">
        <LucideIcon name="folder" />
      </span>
      <span className="row-name">{label}</span>
      {count !== undefined && <span className="count">{count}</span>}
    </button>
  );
}
