import type { Moment } from "moment";
import type { TFile } from "obsidian";
import {
  getAllDailyNotes,
  getAllWeeklyNotes,
  getDailyNote,
} from "obsidian-daily-notes-interface";
import { get, writable } from "svelte/store";

import { CreatedIndex } from "src/io/createdDates";
import { defaultSettings, ISettings } from "src/settings";

import { getDateUIDFromFile } from "./utils";

function createDailyNotesStore() {
  let hasError = false;
  let byFilename: Record<string, TFile> = {};
  const byCreated = new CreatedIndex();
  return {
    byCreated,
    forDate(date: Moment): TFile[] {
      if (get(settings).dateSource === "created")
        return byCreated.forDate(date);
      const note = getDailyNote(date, byFilename);
      return note ? [note] : [];
    },
    reindex: () => {
      if (get(settings).dateSource === "created") {
        byFilename = {};
        byCreated.rebuild(window.app);
        return;
      }
      byCreated.clear();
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
      const id = getDateUIDFromFile(file, get(settings).dateSource);
      store.set(id);
    },
    ...store,
  };
}

export const activeFile = createSelectedFileStore();
