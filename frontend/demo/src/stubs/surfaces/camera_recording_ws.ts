import type {
  RecordingCameraStatus,
  RecordingDestinationStatus,
  RecordingLibrary,
  RecordingLibraryItem,
  TestClipResult,
} from "../../../../src/data/camera_recording";
import type {
  CloudUploadStatus,
  ThisSystemStatus,
} from "../../../../src/data/camera_recording_cloud";
import { DEFAULT_WATCH_SETTINGS } from "../../../../src/data/camera_watched";
import type { MockHomeAssistant } from "../../../../src/fake_data/provide_hass";
import { demoAssetUrl } from "../../util/demo-asset-url";
import { CAMERAS, NAS_ENTRY, USB_ENTRY } from "./camera_recording";

const GB = 1024 ** 3;
const now = () => Math.floor(Date.now() / 1000);

const camera = (
  entityId: string,
  extra: Partial<RecordingCameraStatus> = {}
): RecordingCameraStatus => ({
  entity_id: entityId,
  state: "recording",
  error: null,
  mode: "all_day",
  effective_mode: "all_day",
  mode_reason: null,
  pre: 5,
  post: 10,
  max_clip: 120,
  sources: [],
  sources_chosen: null,
  source_options: [],
  light_possible: true,
  light_reason: null,
  provider_only: false,
  continuous_possible: true,
  cap_hit: null,
  events_today: 6,
  bytes_today: 2.1 * GB,
  event_clips: 0,
  live_enabled: false,
  live_reason: "not_needed",
  live_choice: null,
  clip_seconds: 30,
  clips_per_hour: 10,
  live_left: 10,
  waiting: 0,
  segments: 1240,
  bytes: 38 * GB,
  newest: now() - 20,
  oldest: now() - 14 * 86400,
  ...extra,
});

const destinations = (): RecordingDestinationStatus[] => [
  {
    entry_id: NAS_ENTRY,
    title: "Network share",
    destination: "smb://192.0.2.20/recordings",
    label: "Network share",
    keep_days: 14,
    default_mode: "all_day",
    max_bytes: 500 * GB,
    segment_seconds: 60,
    used_bytes: 96 * GB,
    free_bytes: 404 * GB,
    last_copy: new Date(Date.now() - 60000).toISOString(),
    error: null,
    cameras: [
      camera("camera.garden_gate"),
      camera("camera.side_path", {
        mode: "light",
        effective_mode: "light",
        events_today: 3,
        bytes_today: 0.2 * GB,
        bytes: 5 * GB,
        segments: 210,
      }),
    ],
  },
  {
    entry_id: USB_ENTRY,
    title: "USB drive",
    destination: "/media/usb-recordings",
    label: "USB drive",
    keep_days: 7,
    default_mode: "light",
    max_bytes: 120 * GB,
    segment_seconds: 60,
    used_bytes: 31 * GB,
    free_bytes: 89 * GB,
    last_copy: new Date(Date.now() - 120000).toISOString(),
    error: null,
    cameras: [
      camera("camera.workshop", {
        mode: "light",
        effective_mode: "light",
        events_today: 11,
        bytes_today: 0.6 * GB,
        bytes: 9 * GB,
      }),
      camera("camera.garden_gate", { state: "paused", events_today: 0 }),
    ],
  },
];

// The answer of a command the server only knows once it is set up, which the
// page reads as "nothing set up here yet".
const notSetUp = () =>
  Promise.reject({ code: "unknown_command", message: "Unknown command." });

// Google Drive is on and up to date; OneDrive is set up but not running. Recordings
// stay on this system until the This system switch is turned off.
const thisSystem: ThisSystemStatus = {
  keep: true,
  changed_at: null,
  cloud_ready: true,
  targets: ["google_drive"],
  next_batch_at: null,
  last_batch: null,
  running: null,
};

const cloudStatus = (): CloudUploadStatus => ({
  drives: [
    {
      domain: "onedrive",
      set_up: true,
      loaded: false,
      enabled: false,
      send: "events",
      keep_days: 30,
      enabled_at: null,
      folder: ["Camera recordings", "camera", "day"],
      waiting_files: 0,
      waiting_bytes: 0,
      sent_files: 0,
      sent_bytes: 0,
      given_up: 0,
      last_sent: null,
      last_problem: null,
      free_bytes: null,
    },
    {
      domain: "google_drive",
      set_up: true,
      loaded: true,
      enabled: true,
      send: "everything",
      keep_days: 30,
      enabled_at: now() - 7 * 86400,
      folder: ["Camera recordings", "camera", "day"],
      waiting_files: 0,
      waiting_bytes: 0,
      sent_files: 1450,
      sent_bytes: 52 * GB,
      given_up: 0,
      last_sent: {
        entity_id: "camera.garden_gate",
        name: "recording.mp4",
        kind: "recording",
        at: now() - 300,
      },
      last_problem: null,
      free_bytes: 1.2 * 1024 * GB,
    },
  ],
  this_system: {
    ...thisSystem,
    next_batch_at: thisSystem.keep ? null : now() + 40 * 60,
  },
});
// Where each sample camera records to, for the recordings browser.
const LIBRARY_CAMERAS: {
  entity_id: string;
  entry_id: string;
  every: number;
}[] = [
  { entity_id: "camera.garden_gate", entry_id: NAS_ENTRY, every: 15 },
  { entity_id: "camera.side_path", entry_id: NAS_ENTRY, every: 30 },
  { entity_id: "camera.workshop", entry_id: USB_ENTRY, every: 20 },
];

// A steady, made-up number from 0 to 1, so the sample looks the same on
// every visit.
const steady = (seed: number) => {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
};

const segmentName = (start: number) =>
  new Date(start * 1000).toISOString().slice(0, 19).replace(/[-:T]/g, "") +
  ".mp4";

/** Recordings for the browser: one file a camera every few minutes. */
const library = (msg: { start_time: string; end_time: string }) => {
  const begin = Math.floor(new Date(msg.start_time).getTime() / 1000);
  const end = Math.min(
    now() - 60,
    Math.floor(new Date(msg.end_time).getTime() / 1000)
  );
  const recordings: RecordingLibraryItem[] = [];
  const events: RecordingLibrary["events"] = [];
  for (const cam of LIBRARY_CAMERAS) {
    const step = cam.every * 60;
    const folder = cam.entity_id.replace("camera.", "");
    for (
      let start = Math.ceil(begin / step) * step;
      start < end;
      start += step
    ) {
      if (recordings.length > 4000) {
        break;
      }
      const roll = steady(start / step + folder.length);
      if (roll < 0.08) {
        continue;
      }
      const length = step - (roll < 0.2 ? Math.round(roll * step) : 0);
      const old = now() - start > 2 * 86400;
      const name = segmentName(start);
      const awayOnly = cam.entry_id === NAS_ENTRY && old && roll > 0.3;
      recordings.push({
        entry_id: cam.entry_id,
        entity_id: cam.entity_id,
        name,
        start,
        end: start + length,
        size: Math.round((length / 60) * (2.4 + roll * 3) * 1024 * 1024),
        here: !awayOnly,
        away: cam.entry_id === NAS_ENTRY,
        kind: "recording",
        path: awayOnly
          ? null
          : cam.entry_id === USB_ENTRY
            ? `/media/usb-recordings/${folder}/${name}`
            : `/media/camera_recording/${folder}/${name}`,
      });
      if (roll > 0.6) {
        const at = start + Math.round(steady(start) * length);
        events.push({ entity_id: cam.entity_id, start: at, name });
        if (roll > 0.85) {
          events.push({
            entity_id: cam.entity_id,
            start: Math.min(start + length - 5, at + 90),
            name,
          });
        }
      }
      if (roll > 0.93 && cam.entity_id === "camera.side_path") {
        recordings.push({
          entry_id: cam.entry_id,
          entity_id: cam.entity_id,
          name: name.replace(".mp4", "-event.jpg"),
          start: start + 30,
          end: start + 30,
          size: 180 * 1024,
          here: true,
          away: true,
          kind: "event_image",
          path: `/media/camera_recording/${folder}/${name.replace(".mp4", "-event.jpg")}`,
        });
      }
    }
  }
  recordings.sort((a, b) => b.start - a.start);
  events.sort((a, b) => a.start - b.start);
  return {
    places: [
      {
        entry_id: NAS_ENTRY,
        title: "Network share",
        label: "Network share",
        destination: "smb",
        local: false,
      },
      {
        entry_id: USB_ENTRY,
        title: "USB drive",
        label: "USB drive",
        destination: "usb",
        local: true,
      },
    ],
    cameras: LIBRARY_CAMERAS.map(({ entity_id, entry_id }) => ({
      entity_id,
      entry_id,
    })),
    recordings,
    events,
    truncated: false,
  } satisfies RecordingLibrary;
};

// Files the demo deleted, so they stay gone until the page is reloaded.
const deleted = new Set<string>();

export const mockCameraRecording = (hass: MockHomeAssistant) => {
  hass.mockWS("camera_recording/library", (msg) => {
    const result = library(msg);
    return {
      ...result,
      recordings: result.recordings.filter(
        (item) =>
          !deleted.has(`${item.entry_id}/${item.entity_id}/${item.name}`)
      ),
    };
  });
  hass.mockWS(
    "camera_recording/delete",
    (msg: {
      recordings: { entry_id: string; entity_id: string; name: string }[];
    }) => {
      for (const item of msg.recordings) {
        deleted.add(`${item.entry_id}/${item.entity_id}/${item.name}`);
      }
      return {
        deleted: msg.recordings,
        failed: [],
        freed: msg.recordings.length * 48 * 1024 ** 2,
      };
    }
  );
  // Every recording plays the same short sample clip, and an event picture
  // shows a still from the sample cameras.
  hass.mockWS("auth/sign_path", (msg: { path: string }) => ({
    path: msg.path.startsWith("/api/camera_recording/segment/")
      ? msg.path.endsWith(".jpg")
        ? demoAssetUrl("recordings/event.jpg")
        : demoAssetUrl("recordings/sample.mp4")
      : msg.path.startsWith("/api/camera_recording/preview/")
        ? msg.path.endsWith(".jpg")
          ? demoAssetUrl("recordings/event.jpg")
          : demoAssetUrl(`recordings/still-${demoStill(msg.path)}.jpg`)
        : msg.path,
  }));
  hass.mockWS("camera_recording/status", destinations);
  hass.mockWS("camera_recording/cloud/status", cloudStatus);
  hass.mockWS("camera_recording/cloud/set", cloudStatus);
  hass.mockWS(
    "camera_recording/cloud/this_system",
    (msg: { keep: boolean; only_in_cloud_confirmed?: boolean }) => {
      if (!msg.keep && !msg.only_in_cloud_confirmed) {
        return Promise.reject({
          code: "confirmation_required",
          message: "Confirm first.",
        });
      }
      thisSystem.keep = msg.keep;
      thisSystem.changed_at = now();
      return cloudStatus();
    }
  );
  hass.mockWS("camera_recording/registry/status", notSetUp);
  hass.mockWS(
    "camera_recording/watched/list",
    (msg: { entity_id: string }) => ({
      recorded: msg.entity_id in CAMERAS,
      rows: [],
      entry_id: NAS_ENTRY,
      settings: DEFAULT_WATCH_SETTINGS,
      kept_today: { live_views: 2, snapshots: 14, size: 48 * 1024 ** 2 },
    })
  );
  // Changes are not kept: the page shows the sample places again.
  for (const command of ["pause", "set_mode", "set_live", "set_keep_days"]) {
    hass.mockWS(`camera_recording/${command}`, (msg: { entry_id: string }) =>
      destinations().find((dest) => dest.entry_id === msg.entry_id)!
    );
  }
  hass.mockWS("camera_recording/test_clip", (): TestClipResult => ({
    ok: true,
    reason: null,
    at: now(),
    name: "test-clip.mp4",
    duration: 10,
    size: 3 * 1024 ** 2,
  }));
};

/** Picks one of the demo stills for a recording, the same one every time. */
const demoStill = (path: string) => {
  let hash = 0;
  for (const char of path) {
    hash = (hash * 31 + char.charCodeAt(0)) % 9973;
  }
  return hash % 4;
};
