import type {
  BackupAgentsInfo,
  BackupConfig,
  BackupInfo,
} from "../../../src/data/backup";
import { BackupScheduleRecurrence } from "../../../src/data/backup";
import type { ManagerStateEvent } from "../../../src/data/backup_manager";
import type {
  VideoRecording,
  VideoRecordingsList,
} from "../../../src/data/backup_video_recordings";
import { OTHER_VIDEO_SOURCE } from "../../../src/data/backup_video_recordings";
import type { MockHomeAssistant } from "../../../src/fake_data/provide_hass";

const CLOUD_AGENT = "cloud.cloud";

// Fixed "recent" backup state: an automatic backup completed 12h ago to both the
// local and cloud agents, with the next run scheduled for tomorrow. This is the
// healthy state the cloud overview status line and backup sub-page render.
const now = Date.now();
const recent = new Date(now - 12 * 3600 * 1000).toISOString();
const future = new Date(now + 86400000).toISOString();

const backupInfo: BackupInfo = {
  backups: [
    {
      backup_id: "demo-backup-1",
      name: "Automatic backup DEMO",
      date: recent,
      with_automatic_settings: true,
      agents: {
        "backup.local": { size: 1024 * 1024 * 512, protected: true },
        "cloud.cloud": { size: 1024 * 1024 * 512, protected: true },
      },
      failed_agent_ids: [],
      failed_addons: [],
      failed_folders: [],
      extra_metadata: {},
      addons: [],
      database_included: true,
      folders: [],
      homeassistant_included: true,
      homeassistant_version: "2026.9.0",
    },
  ],
  agent_errors: {},
  agent_error_translations: {},
  last_attempted_automatic_backup: recent,
  last_completed_automatic_backup: recent,
  last_action_event: { manager_state: "idle" },
  next_automatic_backup: future,
  next_automatic_backup_additional: false,
  state: "idle",
};

const backupConfig: BackupConfig = {
  automatic_backups_configured: true,
  last_attempted_automatic_backup: recent,
  last_completed_automatic_backup: recent,
  next_automatic_backup: future,
  next_automatic_backup_additional: false,
  create_backup: {
    agent_ids: ["backup.local", CLOUD_AGENT],
    include_addons: [],
    include_all_addons: true,
    include_database: true,
    include_folders: [],
    name: null,
    password: null,
  },
  retention: { copies: 3, days: null },
  schedule: {
    recurrence: BackupScheduleRecurrence.DAILY,
    time: null,
    days: [],
  },
  agents: {
    "backup.local": { protected: true, retention: null },
    "cloud.cloud": { protected: true, retention: null },
  },
};

const agentsInfo: BackupAgentsInfo = {
  agents: [
    { agent_id: "backup.local", name: "This device" },
    { agent_id: "cloud.cloud", name: "Home Assistant Link" },
  ],
};

// Two cameras that save recordings in Media, one that saves them with the
// Home Assistant settings, and one loose video file, so the Video recordings
// tab and the backup data card have something to show.
const DEMO_CAMERAS: {
  id: string;
  name: string;
  folder: string;
  place: "media" | "config";
}[] = [
  {
    id: "camera.front_door",
    name: "Front door",
    folder: "/media/cams/front",
    place: "media",
  },
  {
    id: "camera.backyard",
    name: "Backyard",
    folder: "/media/cams/yard",
    place: "media",
  },
  {
    id: "camera.hall",
    name: "Hall",
    folder: "/config/recordings/hall",
    place: "config",
  },
];

const demoRecordings = (): VideoRecording[] => {
  const items: VideoRecording[] = [];
  DEMO_CAMERAS.forEach((camera, cameraIndex) => {
    for (let day = 0; day < 6; day++) {
      const start = new Date(now - (day * 24 + 3 + cameraIndex) * 3600 * 1000);
      const stamp = start.toISOString().slice(0, 16).replace(/[-:T]/g, "");
      items.push({
        path: `${camera.folder}/${stamp}.mp4`,
        name: `${stamp}.mp4`,
        source: camera.id,
        kind: "recording",
        start: start.toISOString(),
        size: (180 + ((day * 37 + cameraIndex * 53) % 160)) * 1000 * 1000,
        place: camera.place,
      });
      if (day % 2 === 0) {
        items.push({
          path: `${camera.folder}/events/${stamp}-motion.mp4`,
          name: `${stamp}-motion.mp4`,
          source: camera.id,
          kind: "event_clip",
          start: start.toISOString(),
          size: (8 + day) * 1000 * 1000,
          place: camera.place,
        });
      }
    }
  });
  items.push({
    path: "/media/videos/garden-timelapse.mkv",
    name: "garden-timelapse.mkv",
    source: OTHER_VIDEO_SOURCE,
    kind: "video_file",
    start: new Date(now - 9 * 24 * 3600 * 1000).toISOString(),
    size: 640 * 1000 * 1000,
    place: "media",
  });
  return items;
};

const videoRecordingsList = (
  summary: boolean,
  includeCameraRecordings: boolean
): VideoRecordingsList => {
  const recordings = demoRecordings();
  const totals: VideoRecordingsList["totals"] = {};
  recordings.forEach((item) => {
    totals[item.source] ??= { count: 0, size: 0 };
    totals[item.source].count += 1;
    totals[item.source].size += item.size;
  });
  return {
    sources: [
      ...DEMO_CAMERAS.map((camera) => ({
        id: camera.id,
        name: camera.name,
        folders: [camera.folder],
        places: [camera.place],
        in_settings: camera.place === "config",
      })),
      {
        id: OTHER_VIDEO_SOURCE,
        name: "Video files in media",
        folders: ["/media"],
        places: ["media" as const],
        in_settings: false,
      },
    ],
    recordings: summary ? [] : recordings,
    totals,
    truncated: false,
    include_camera_recordings: includeCameraRecordings,
  };
};

export const mockBackup = (hass: MockHomeAssistant) => {
  let includeCameraRecordings = true;
  const cameraRecordingsInfo = () => ({
    include_camera_recordings: includeCameraRecordings,
    config: DEMO_CAMERAS.filter((camera) => camera.place === "config").map(
      (camera) => camera.folder.replace("/config/", "")
    ),
    media: DEMO_CAMERAS.filter((camera) => camera.place === "media").map(
      (camera) => camera.folder.replace("/media/", "")
    ),
    share: [],
  });
  hass.mockWS("backup/camera_recordings/info", () => cameraRecordingsInfo());
  hass.mockWS("backup/camera_recordings/set", (msg) => {
    includeCameraRecordings = !!msg.include_camera_recordings;
    return cameraRecordingsInfo();
  });
  hass.mockWS("backup/video_recordings/list", (msg) =>
    videoRecordingsList(!!msg.summary, includeCameraRecordings)
  );
  // Fresh objects each fetch so re-reading after a mutation actually re-renders
  // (Lit change detection is identity-based; the real WS API returns new
  // objects too).
  hass.mockWS("backup/info", () => ({ ...backupInfo }));
  hass.mockWS("backup/config/info", () => ({ config: { ...backupConfig } }));
  hass.mockWS("backup/agents/info", () => agentsInfo);
  hass.mockWS("backup/config/update", (msg) => {
    const { type, ...update } = msg;
    if (update.create_backup) {
      backupConfig.create_backup = {
        ...backupConfig.create_backup,
        ...update.create_backup,
      };
    }
    if (update.automatic_backups_configured !== undefined) {
      backupConfig.automatic_backups_configured =
        update.automatic_backups_configured;
    }
    if (update.schedule) {
      backupConfig.schedule = { ...backupConfig.schedule, ...update.schedule };
    }
    if (update.retention) {
      backupConfig.retention = update.retention;
    }
    if (update.agents) {
      backupConfig.agents = { ...backupConfig.agents, ...update.agents };
    }
    return null;
  });
  hass.mockWS(
    "backup/subscribe_events",
    (_msg, _hass, onChange?: (event: ManagerStateEvent) => void) => {
      if (!onChange) {
        return () => undefined;
      }
      // A running demo backup reports itself like a real one, so the
      // Backups page shows it as running.
      const send = () =>
        onChange(
          (demoBackupState === "idle"
            ? { manager_state: "idle" }
            : {
                manager_state: demoBackupState,
                reason: null,
                stage: "home_assistant",
                state: "in_progress",
              }) as any
        );
      send();
      return onDemoBackupChange(send);
    }
  );
  // "Back up now" in the demo: the backup runs for a minute, so that what
  // waits for a backup can be seen.
  const startDemoBackup = () => {
    setDemoBackupState("create_backup");
    // A second press starts the minute again instead of ending early.
    clearTimeout(demoBackupTimer);
    demoBackupTimer = setTimeout(
      () => setDemoBackupState("idle"),
      DEMO_BACKUP_MS
    );
    return { backup_job_id: "demo" };
  };
  hass.mockWS("backup/generate", startDemoBackup);
  hass.mockWS("backup/generate_with_automatic_settings", startDemoBackup);
};

const DEMO_BACKUP_MS = 60 * 1000;

/** Whether the demo is making a backup now, and who wants to know. */
let demoBackupState: "idle" | "create_backup" = "idle";

let demoBackupTimer: ReturnType<typeof setTimeout> | undefined;

export const getDemoBackupState = () => demoBackupState;

const demoBackupListeners = new Set<() => void>();

export const onDemoBackupChange = (listener: () => void): (() => void) => {
  demoBackupListeners.add(listener);
  return () => demoBackupListeners.delete(listener);
};

const setDemoBackupState = (state: "idle" | "create_backup") => {
  demoBackupState = state;
  demoBackupListeners.forEach((listener) => listener());
};
