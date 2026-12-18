import type { Moment } from "moment";
import type { App, TFile } from "obsidian";

// Keep the written calendar day, including when the timestamp's offset
// differs from the computer's. A midnight conversion could move the note.
const ISO_DATE =
  /^(\d{4}-\d{2}-\d{2})(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/;

export function propertyDay(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const day = ISO_DATE.exec(value.trim())?.[1];
  if (!day) return null;
  const utc = new Date(day + "T00:00:00Z");
  return Number.isFinite(utc.valueOf()) && utc.toISOString().startsWith(day)
    ? day
    : null;
}

// Match Obsidian's case-insensitive names, preferring the actual spelling
// in the note. Ignore inherited keys and the cache's position metadata.
export function propertyKey(
  frontmatter: Record<string, unknown>,
  property: string
): string | undefined {
  const name = property.toLowerCase();
  if (!name || name === "position") return undefined;
  if (Object.prototype.hasOwnProperty.call(frontmatter, property)) {
    return property;
  }
  return Object.keys(frontmatter).find((key) => key.toLowerCase() === name);
}

export function fileDay(app: App, file: TFile, property: string): string | null {
  if (file.extension !== "md") return null;
  const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
  if (!frontmatter) return null;
  const key = propertyKey(frontmatter, property);
  return key ? propertyDay(frontmatter[key]) : null;
}

export function dayKey(date: Moment): string {
  return date.clone().locale("en").format("YYYY-MM-DD");
}

// TFile identity survives path changes. The reverse lookup lets a property
// edit or deletion remove the old day without walking the entire vault.
export class PropertyIndex {
  private days = new Map<string, Set<TFile>>();
  private files = new Map<TFile, string>();

  clear(): void {
    this.days.clear();
    this.files.clear();
  }

  rebuild(app: App, property: string): void {
    this.clear();
    for (const file of app.vault.getMarkdownFiles()) {
      this.update(file, fileDay(app, file, property));
    }
  }

  update(file: TFile, day: string | null): void {
    const old = this.files.get(file);
    if (old === day) return;
    if (old) {
      const group = this.days.get(old);
      group.delete(file);
      if (!group.size) this.days.delete(old);
      this.files.delete(file);
    }
    if (day) {
      if (!this.days.has(day)) this.days.set(day, new Set());
      this.days.get(day).add(file);
      this.files.set(file, day);
    }
  }

  forDate(date: Moment): TFile[] {
    return Array.from(this.days.get(dayKey(date)) || []);
  }
}
