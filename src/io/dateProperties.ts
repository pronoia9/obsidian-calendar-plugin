import type { App } from "obsidian";
import { propertyDay } from "./createdDates";

type Property = { name: string; widget: string };

// Obsidian's property registry isn't part of the fork's pinned API types.
// Keep access here so reading and indexing notes never depend on it.
interface PropertyRegistry {
  getAllProperties?(): Record<string, Property>;
  properties?: Record<string, Property>;
  getPropertyOccurrences?(): Record<string, number>;
}

function registry(app: App): PropertyRegistry | undefined {
  return (app as App & { metadataTypeManager?: PropertyRegistry })
    .metadataTypeManager;
}

export function isPropertyName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    !!name.trim() &&
    !/[\r\n\t]/.test(name) &&
    !["position", "__proto__", "constructor", "prototype", "<<"].includes(
      name.trim().toLowerCase()
    )
  );
}

export function isDateType(widget: string): boolean {
  return widget === "date" || widget === "datetime";
}

export function vaultProperties(app: App): Map<string, Property> {
  const manager = registry(app);
  const properties = manager?.getAllProperties?.() ?? manager?.properties;
  const result = new Map<string, Property>();
  if (properties) {
    for (const prop of Object.values(properties)) {
      if (isPropertyName(prop.name)) result.set(prop.name.toLowerCase(), prop);
    }
    return result;
  }

  // Older hosts may have no registry. Infer suggestions from cached ISO values
  // only, without reading notes from disk or changing the vault's type settings.
  for (const file of app.vault.getMarkdownFiles()) {
    const fm = app.metadataCache.getFileCache(file)?.frontmatter;
    for (const [name, value] of Object.entries(fm ?? {})) {
      if (!isPropertyName(name)) continue;
      const key = name.toLowerCase();
      if (typeof value === "string" && propertyDay(value)) {
        const widget = value.trim().length === 10 ? "date" : "datetime";
        result.set(key, { name, widget });
      } else if (!result.has(key)) {
        result.set(key, { name, widget: "text" });
      }
    }
  }
  return result;
}

export function noteCounts(app: App): Record<string, number> {
  const counts = registry(app)?.getPropertyOccurrences?.();
  if (counts) return counts;
  const result: Record<string, number> = Object.create(null);
  for (const file of app.vault.getMarkdownFiles()) {
    const fm = app.metadataCache.getFileCache(file)?.frontmatter;
    const keys = new Set(Object.keys(fm ?? {}).map((key) => key.toLowerCase()));
    for (const key of keys) result[key] = (result[key] || 0) + 1;
  }
  return result;
}
