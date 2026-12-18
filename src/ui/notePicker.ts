import type { Moment } from "moment";
import { App, SuggestModal, TFile } from "obsidian";

export class NotePicker extends SuggestModal<TFile> {
  constructor(
    app: App,
    date: Moment,
    private files: TFile[],
    private choose: (file: TFile, newSplit: boolean) => void
  ) {
    super(app);
    this.setPlaceholder(`${date.format("LL")} · Search ${files.length} notes`);
    this.files.sort(
      (a, b) =>
        a.basename.localeCompare(b.basename) || a.path.localeCompare(b.path)
    );
    this.limit = files.length;
  }

  getSuggestions(query: string): TFile[] {
    const words = query.trim().toLowerCase().split(/\s+/);
    return this.files.filter((file) => {
      const path = file.path.toLowerCase();
      return words.every((word) => path.includes(word));
    });
  }

  renderSuggestion(file: TFile, el: HTMLElement): void {
    el.createDiv({ text: file.basename, cls: "suggestion-title" });
    el.createDiv({ text: file.parent?.path || "/", cls: "suggestion-note" });
  }

  onChooseSuggestion(file: TFile, event: MouseEvent | KeyboardEvent): void {
    this.choose(file, !!(event?.metaKey || event?.ctrlKey));
  }
}
