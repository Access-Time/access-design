import type { PreparedScreen } from "../rendering";
export function prepared(invalid = false): PreparedScreen {
  return { name: "A", size: { width: 320 }, diagnostics: invalid ? [{ code: "invalid-dimension-metadata", axis: "width", metadataName: "width", values: ["bad"], message: "Invalid width" }] : [], arrangementMetadata: { diagnostics: [] }, dependencies: new Set(["screens/a.html", "assets/a.css"]), fileProblems: [], mount: () => ({ cssSize: {}, remove() {} }) };
}
