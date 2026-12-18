import type { Moment } from "moment";
import type { App, TFile } from "obsidian";

// Keep the written calendar day, including when the timestamp's offset
// differs from the computer's. A midnight conversion could move the note.
const CREATED =
  /^(\d{4}-\d{2}-\d{2})(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/;

export function createdDay(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const day = CREATED.exec(value.trim())?.[1];
  if (!day) return null;
  const utc = new Date(day + "T00:00:00Z");
  return Number.isFinite(utc.valueOf()) && utc.toISOString().startsWith(day)
    ? day
    : null;
}

export function fileDay(app: App, file: TFile): string | null {
  if (file.extension !== "md") return null;
  return createdDay(app.metadataCache.getFileCache(file)?.frontmatter?.created);
}

export function dayKey(date: Moment): string {
  return date.clone().locale("en").format("YYYY-MM-DD");
}

// TFile identity survives path changes. The reverse lookup lets a property
// edit or deletion remove the old day without walking the entire vault.
export class CreatedIndex {
  private days = new Map<string, Set<TFile>>();
  private files = new Map<TFile, string>();

  clear(): void {
    this.days.clear();
    this.files.clear();
  }

  rebuild(app: App): void {
    this.clear();
    for (const file of app.vault.getMarkdownFiles()) {
      this.update(file, fileDay(app, file));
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
