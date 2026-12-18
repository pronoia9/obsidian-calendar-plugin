import { AbstractInputSuggest, Notice } from "obsidian";
import type { App, Setting } from "obsidian";
import {
  isDateType,
  isPropertyName,
  noteCounts,
  vaultProperties,
} from "src/io/dateProperties";

// The original Calendar plugin pins API types from before AbstractInputSuggest.
declare module "obsidian" {
  abstract class AbstractInputSuggest<T> {
    constructor(app: App, input: HTMLInputElement);
    abstract getSuggestions(query: string): T[];
    abstract renderSuggestion(value: T, el: HTMLElement): void;
    abstract selectSuggestion(value: T): void;
    close(): void;
  }
}

type Choice = { name: string; widget: string };

export class DatePropertyPicker extends AbstractInputSuggest<Choice> {
  private properties = vaultProperties(this.app);
  private counts = noteCounts(this.app);
  private noMatches = false;

  constructor(
    private app: App,
    private setting: Setting,
    private input: HTMLInputElement,
    private selected: string,
    private save: (name: string) => Promise<void>
  ) {
    super(app, input);
    input.setAttribute("aria-label", "Date property");
    input.placeholder = "Find a date property";
    input.autocomplete = "off";
    input.spellcheck = false;
    this.restore();
    input.addEventListener("focus", () => input.select());
    input.addEventListener("click", () => {
      if (input.value !== this.selected) return;
      input.select();
      // Clicking an already focused field won't fire another focus event.
      input.dispatchEvent(new Event("input"));
    });
    input.addEventListener("blur", () => this.restore());
  }

  private restore(): void {
    this.input.value = this.selected;
    this.noMatches = false;
    this.describeSelection();
  }

  private describeSelection(): void {
    const count = this.counts[this.selected.toLowerCase()] ?? 0;
    this.setting.setDesc(
      count === 0
        ? "No notes use this property"
        : `Used in ${count.toLocaleString()} ${count === 1 ? "note" : "notes"}`
    );
  }

  close(): void {
    super.close();
    // Obsidian also closes an empty list while the user is still typing.
    // In that case keep the query editable until the field loses focus.
    if (!this.noMatches) {
      this.input.value = this.selected;
      this.input.blur();
    }
  }

  getSuggestions(query: string): Choice[] {
    // Focusing the saved name opens the full list. Only an explicit selection
    // changes the setting, so typing never reindexes the vault.
    const name = query.trim();
    const key = name.toLowerCase();
    const term = name === this.selected ? "" : key;
    const choices = Array.from(this.properties.values())
      .filter((p) => isDateType(p.widget) && p.name.toLowerCase().includes(term))
      .sort((a, b) => a.name.localeCompare(b.name));
    const preferred = term || this.selected.toLowerCase();
    const index = choices.findIndex((p) => p.name.toLowerCase() === preferred);
    if (index > 0) choices.unshift(...choices.splice(index, 1));
    if (isPropertyName(name) && !this.properties.has(key)) {
      const custom = { name, widget: "custom" };
      if (term) choices.push(custom);
      else choices.unshift(custom);
    }
    if (choices.length === 0) {
      this.setting.setDesc(
        "Choose a Date or Date & time property, or enter a new name."
      );
    } else if (this.noMatches) {
      this.describeSelection();
    }
    this.noMatches = choices.length === 0;
    return choices;
  }

  renderSuggestion(choice: Choice, el: HTMLElement): void {
    const { name, widget } = choice;
    const selected = name === this.selected;
    el.addClass("calendar-created-choice");
    const label = widget === "custom" ? `Use “${name}”` : name;
    const types = { date: "Date", datetime: "Date & time", custom: "Custom" };
    el.createSpan({ text: selected ? `✓  ${name}` : label });
    el.createSpan({ cls: "suggestion-note", text: types[widget] });
  }

  async selectSuggestion({ name }: Choice): Promise<void> {
    this.close();
    if (name === this.selected) return;
    this.selected = name;
    this.restore();
    try {
      await this.save(name);
    } catch {
      new Notice("Calendar could not save the date property.");
    }
  }
}
