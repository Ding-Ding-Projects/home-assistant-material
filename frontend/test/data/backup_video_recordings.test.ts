import { describe, expect, it } from "vitest";
import type { VideoRecordingsList } from "../../src/data/backup_video_recordings";
import {
  OTHER_VIDEO_SOURCE,
  shortFolder,
  videoOnlyFolders,
  videoSizeByPlace,
} from "../../src/data/backup_video_recordings";

const list: VideoRecordingsList = {
  sources: [
    {
      id: "camera.front",
      name: "Front",
      folders: ["/media/cams/front"],
      places: ["media"],
      in_settings: false,
    },
    {
      id: "camera.garage",
      name: "Garage",
      folders: ["/share/garage"],
      places: ["share"],
      in_settings: false,
    },
    {
      id: "camera.porch",
      name: "Porch",
      folders: ["/config/porch"],
      places: ["config"],
      in_settings: true,
    },
    {
      id: OTHER_VIDEO_SOURCE,
      name: "Other",
      folders: ["/media"],
      places: ["media"],
      in_settings: false,
    },
  ],
  recordings: [],
  totals: {
    "camera.front": { count: 2, size: 100 },
    "camera.garage": { count: 1, size: 40 },
    "camera.porch": { count: 1, size: 7 },
    [OTHER_VIDEO_SOURCE]: { count: 3, size: 5 },
  },
  truncated: false,
  include_camera_recordings: true,
};

describe("shortFolder", () => {
  it("shows the folder the way a person reads it", () => {
    expect(shortFolder("/media/cams/front")).toBe("media/cams/front");
    expect(shortFolder("/homeassistant/porch")).toBe("config/porch");
    expect(shortFolder("/share")).toBe("share");
    expect(shortFolder("/somewhere/else")).toBe("/somewhere/else");
  });
});

describe("videoSizeByPlace", () => {
  it("adds every source when all are chosen", () => {
    expect(videoSizeByPlace(list, null)).toEqual({
      config: 7,
      media: 105,
      share: 40,
      other: 0,
    });
  });

  it("adds only the chosen sources", () => {
    expect(videoSizeByPlace(list, ["camera.garage"])).toEqual({
      config: 0,
      media: 0,
      share: 40,
      other: 0,
    });
  });
});

describe("videoOnlyFolders", () => {
  it("names the folders that hold only video recordings", () => {
    const plan = JSON.stringify({ version: 1, media: { folders: ["cams"] } });
    expect([
      ...videoOnlyFolders({
        extra_metadata: { "backup.video_recordings": plan },
      }),
    ]).toEqual(["media"]);
  });

  it("treats a backup without a plan as whole folders", () => {
    expect(videoOnlyFolders({}).size).toBe(0);
    expect(
      videoOnlyFolders({ extra_metadata: { "backup.video_recordings": "{" } })
        .size
    ).toBe(0);
  });
});
