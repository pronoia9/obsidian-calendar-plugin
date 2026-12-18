import type { Moment } from "moment";
import type { TFile } from "obsidian";
import {
  getAllDailyNotes,
  getAllWeeklyNotes,
  getDailyNote,
} from "obsidian-daily-notes-interface";
import { get, writable } from "svelte/store";

import { PropertyIndex } from "src/io/createdDates";
import { defaultSettings, ISettings } from "src/settings";

import { getDateUIDFromFile } from "./utils";

function createDailyNotesStore() {
  let hasError = false;
  let byFilename: Record<string, TFile> = {};
  const byProperty = new PropertyIndex();
  return {
    byProperty,
    forDate(date: Moment): TFile[] {
      if (get(settings).dateSource === "property")
        return byProperty.forDate(date);
      const note = getDailyNote(date, byFilename);
      return note ? [note] : [];
    },
    reindex: () => {
      const { dateSource, dateProperty } = get(settings);
      if (dateSource === "property") {
        byFilename = {};
        byProperty.rebuild(window.app, dateProperty);
        return;
      }
      byProperty.clear();
      try {
        byFilename = getAllDailyNotes();
        hasError = false;
      } catch (err) {
        if (!hasError) {
          // Avoid error being shown multiple times
          console.log("[Calendar] Failed to find daily notes folder", err);
        }
        byFilename = {};
        hasError = true;
      }
    },
  };
}

function createWeeklyNotesStore() {
  let hasError = false;
  const store = writable<Record<string, TFile>>(null);
  return {
    reindex: () => {
      try {
        const weeklyNotes = getAllWeeklyNotes();
        store.set(weeklyNotes);
        hasError = false;
      } catch (err) {
        if (!hasError) {
          // Avoid error being shown multiple times
          console.log("[Calendar] Failed to find weekly notes folder", err);
        }
        store.set({});
        hasError = true;
      }
    },
    ...store,
  };
}

export const settings = writable<ISettings>(defaultSettings);
export const dailyNotes = createDailyNotesStore();
export const weeklyNotes = createWeeklyNotesStore();

function createSelectedFileStore() {
  const store = writable<string>(null);

  return {
    setFile: (file: TFile) => {
      const id = getDateUIDFromFile(file, get(settings));
      store.set(id);
    },
    ...store,
  };
}

export const activeFile = createSelectedFileStore();
