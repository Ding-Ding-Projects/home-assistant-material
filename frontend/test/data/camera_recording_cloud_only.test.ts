import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  thisSystemBatchOutcome,
  type ThisSystemBatch,
} from "../../src/data/camera_recording_cloud";

const en = JSON.parse(
  readFileSync(join(__dirname, "../../src/translations/en.json"), "utf8")
);

const batch = (extra: Partial<ThisSystemBatch> = {}): ThisSystemBatch => ({
  at: 1_800_000_000,
  removed_files: 0,
  removed_bytes: 0,
  kept_files: 0,
  failed_checks: 0,
  reason: null,
  drive: null,
  ...extra,
});

describe("keeping recordings only in the cloud", () => {
  it("shows what a batch removed", () => {
    expect(thisSystemBatchOutcome(batch({ removed_files: 3 }))).toBe("done");
    expect(thisSystemBatchOutcome(batch())).toBe("nothing");
  });

  it("says nothing was removed when no cloud place works", () => {
    expect(thisSystemBatchOutcome(batch({ reason: "no_cloud" }))).toBe(
      "no_cloud"
    );
  });

  it("says a cloud place did not answer for any drive problem", () => {
    for (const reason of ["drive_error", "sign_in", "timed_out", "x"]) {
      expect(
        thisSystemBatchOutcome(batch({ reason, drive: "google_drive" }))
      ).toBe("no_answer");
    }
  });

  it("keeps a recording whose cloud copy did not match", () => {
    expect(
      thisSystemBatchOutcome(
        batch({ reason: "check_failed", removed_files: 2, failed_checks: 1 })
      )
    ).toBe("mismatch");
  });

  it("has a line for every outcome", () => {
    const lines = en.ui.panel.config.camera_recording.places
      .cloud_only as Record<string, string>;
    for (const outcome of [
      "done",
      "nothing",
      "mismatch",
      "no_answer",
      "no_cloud",
    ]) {
      expect(lines[`batch_${outcome}`]).toBeTruthy();
    }
  });
});
