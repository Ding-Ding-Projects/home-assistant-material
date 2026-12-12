import type { HomeAssistant } from "../types";

/**
 * Video recordings a backup can take on their own, without the rest of the
 * Media and Share folders. Each camera camera recording saves is a source,
 * and so are the other video files in Media.
 */

/** The source for the video files in Media that no camera saved. */
export const OTHER_VIDEO_SOURCE = "media_video_files";

/** File types counted as video files in Media. */
export const VIDEO_EXTENSIONS = [
  ".mp4",
  ".mkv",
  ".mov",
  ".avi",
  ".m4v",
  ".webm",
  ".ts",
  ".mts",
  ".m2ts",
  ".wmv",
  ".flv",
  ".3gp",
  ".mpg",
  ".mpeg",
  ".ogv",
  ".vob",
];

export type VideoRecordingPlace = "config" | "media" | "share" | "other";

export type VideoRecordingKind =
  "recording" | "event_clip" | "event_image" | "video_file";

export interface VideoRecordingSource {
  id: string;
  name: string;
  /** Folders the source saves to, as paths on the machine. */
  folders: string[];
  places: VideoRecordingPlace[];
  /** True when every folder is in the configuration folder. */
  in_settings: boolean;
}

export interface VideoRecording {
  path: string;
  name: string;
  source: string;
  kind: VideoRecordingKind;
  /** ISO time the recording started, or when the file was last changed. */
  start: string;
  size: number;
  place: VideoRecordingPlace;
}

export interface VideoRecordingsList {
  sources: VideoRecordingSource[];
  recordings: VideoRecording[];
  totals: Record<string, { count: number; size: number }>;
  truncated: boolean;
  /** False when camera recordings are left out of every backup. */
  include_camera_recordings: boolean;
}

export const fetchVideoRecordings = (
  hass: HomeAssistant,
  summary = false
): Promise<VideoRecordingsList> =>
  hass.callWS({ type: "backup/video_recordings/list", summary });

/** Where a path lives, as a person reads it: media/cams/yard. */
export const shortFolder = (path: string): string => {
  const match = /^\/(media|share|config|homeassistant)(\/.*)?$/.exec(path);
  if (!match) {
    return path;
  }
  const base = match[1] === "homeassistant" ? "config" : match[1];
  return `${base}${match[2] ?? ""}`;
};

/** Bytes the chosen sources take, split by where they are kept. */
export const videoSizeByPlace = (
  list: VideoRecordingsList,
  sources: string[] | null
): Record<VideoRecordingPlace, number> => {
  const result: Record<VideoRecordingPlace, number> = {
    config: 0,
    media: 0,
    share: 0,
    other: 0,
  };
  for (const source of list.sources) {
    if (sources && !sources.includes(source.id)) {
      continue;
    }
    const size = list.totals[source.id]?.size ?? 0;
    const place: VideoRecordingPlace =
      source.id === OTHER_VIDEO_SOURCE
        ? "media"
        : (source.places[0] ?? "other");
    result[place] += size;
  }
  return result;
};

const VIDEO_PLAN_KEY = "backup.video_recordings";

/**
 * The folders of a backup that hold only video recordings, because Media or
 * Share was turned off and video recordings were taken on their own.
 */
export const videoOnlyFolders = (data: {
  extra_metadata?: Record<string, unknown>;
}): Set<string> => {
  const raw = data.extra_metadata?.[VIDEO_PLAN_KEY];
  if (typeof raw !== "string") {
    return new Set();
  }
  try {
    const plan = JSON.parse(raw);
    return new Set(
      ["media", "share"].filter(
        (place) => plan && typeof plan[place] === "object" && plan[place]
      )
    );
  } catch (_err) {
    return new Set();
  }
};
