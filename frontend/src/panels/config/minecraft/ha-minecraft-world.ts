import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";
import type { HomeAssistant } from "../../../types";

type Job = {
  staging?: string;
  id: string;
  phase: string;
  completed: number;
  total: number;
  file?: string;
  output?: string;
  bytes?: number;
  message?: string;
};
import type {
  HaMinecraftWorldSettings,
  WorldSource as Source,
} from "./ha-minecraft-world-settings";
import "./ha-minecraft-world-settings";
type Area = { x: number; z: number; width: number; depth: number };

@customElement("ha-minecraft-world")
export class HaMinecraftWorld extends LitElement {
  @property({ attribute: false }) public hass!: HomeAssistant;
  @state() private versions: string[] = [];
  @state() private version = "";
  @state() private source?: Source;
  @state() private preset = "";
  @state() private job?: Job;
  @state() private error = "";
  @state() private copyStatus = "";
  @state() private busy = false;
  @state() private area: Area = { x: -50, z: -50, width: 100, depth: 100 };
  @state() private center = { x: 0, z: 0 };
  private drag?: {
    x: number;
    z: number;
    original: Area;
    mode: "draw" | "move" | "resize";
  };
  private timer?: number;

  private l(key: string) {
    return this.hass.localize(
      `ui.panel.config.minecraft.world.text.${key}` as any
    );
  }
  private help(key: string) {
    return this.hass.localize(
      `ui.panel.config.minecraft.world.help.${key}` as any
    );
  }
  private api<T>(
    action: string,
    data: Record<string, unknown> = {}
  ): Promise<T> {
    return this.hass.callWS({ type: "minecraft_manager/world", action, data });
  }
  private async request(fn: () => Promise<void>) {
    this.busy = true;
    this.error = "";
    this.copyStatus = "";
    try {
      await fn();
    } catch (err: any) {
      this.error = err?.message || String(err);
    } finally {
      this.busy = false;
    }
  }
  protected firstUpdated() {
    void this.refresh();
  }
  public disconnectedCallback() {
    super.disconnectedCallback();
    window.clearTimeout(this.timer);
  }
  public connectedCallback() {
    super.connectedCallback();
    if (this.hasUpdated) void this.refresh();
  }
  private async refresh() {
    window.clearTimeout(this.timer);
    try {
      const job = await this.api<Job>("status");
      this.job = job.id ? job : undefined;
      if (
        this.isConnected &&
        this.job &&
        !["complete", "failed", "cancelled"].includes(job.phase)
      )
        this.timer = window.setTimeout(() => this.refresh(), 2000);
    } catch (err: any) {
      this.error = err?.message || String(err);
    }
  }
  private async loadVersions() {
    await this.request(async () => {
      const result = await this.api<{ versions: string[] }>("versions");
      this.versions = result.versions;
      this.version = this.versions.includes("1.21.4")
        ? "1.21.4"
        : this.versions[0];
      this.source = undefined;
    });
  }
  private get legacy() {
    const [major, minor] = this.version.split(".").map(Number);
    return major === 1 && minor < 17;
  }
  private legacySettings(event: SubmitEvent) {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    const seed = String(data.get("seed") || "");
    if (!/^[a-zA-Z0-9 _-]{0,64}$/.test(seed)) return;
    const mode = String(data.get("mode"));
    if (!["default", "flat", "largeBiomes", "amplified"].includes(mode)) return;
    const body = [
      "level-seed=" + seed,
      "level-type=" + mode,
      "generate-structures=" + data.has("structures"),
      "",
    ].join("\n");
    const url = URL.createObjectURL(new Blob([body], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "server.properties";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  private async loadSource() {
    await this.request(async () => {
      this.source = await this.api<Source>("source", { version: this.version });
      this.preset = this.source.legacy ? "default" : this.source.presets.includes("minecraft:normal")
        ? "minecraft:normal"
        : this.source.presets[0];
    });
  }
  private changeArea(key: keyof Area, value: number) {
    if (!Number.isInteger(value)) return;
    const dimension = key === "width" || key === "depth";
    this.area = {
      ...this.area,
      [key]: Math.min(
        dimension ? 128 : 100000,
        Math.max(dimension ? 1 : -100000, value)
      ),
    };
    this.center = {
      x: this.area.x + this.area.width / 2,
      z: this.area.z + this.area.depth / 2,
    };
  }
  private point(ev: PointerEvent) {
    const box = (ev.currentTarget as SVGSVGElement).getBoundingClientRect();
    return {
      x: Math.floor(
        this.center.x - 96 + ((ev.clientX - box.left) / box.width) * 192
      ),
      z: Math.floor(
        this.center.z - 96 + ((ev.clientY - box.top) / box.height) * 192
      ),
    };
  }
  private begin(ev: PointerEvent) {
    const point = this.point(ev);
    const a = this.area;
    const inside =
      point.x >= a.x &&
      point.z >= a.z &&
      point.x < a.x + a.width &&
      point.z < a.z + a.depth;
    const corner =
      Math.abs(point.x - a.x - a.width) <= 4 &&
      Math.abs(point.z - a.z - a.depth) <= 4;
    this.drag = {
      ...point,
      original: { ...a },
      mode: corner ? "resize" : inside ? "move" : "draw",
    };
    (ev.currentTarget as Element).setPointerCapture(ev.pointerId);
    this.move(ev);
  }
  private move(ev: PointerEvent) {
    if (!this.drag) return;
    const p = this.point(ev),
      d = this.drag,
      dx = p.x - d.x,
      dz = p.z - d.z,
      a = d.original;
    const pos = (v: number) => Math.min(100000, Math.max(-100000, v));
    const dim = (v: number) => Math.min(128, Math.max(1, v));
    if (d.mode === "move")
      this.area = { ...a, x: pos(a.x + dx), z: pos(a.z + dz) };
    else if (d.mode === "resize")
      this.area = { ...a, width: dim(a.width + dx), depth: dim(a.depth + dz) };
    else
      this.area = {
        x: pos(Math.min(d.x, p.x)),
        z: pos(Math.min(d.z, p.z)),
        width: dim(Math.abs(dx) + 1),
        depth: dim(Math.abs(dz) + 1),
      };
  }
  private key(ev: KeyboardEvent) {
    const horizontal = ["ArrowLeft", "ArrowRight"].includes(ev.key);
    if (!horizontal && !["ArrowUp", "ArrowDown"].includes(ev.key)) return;
    ev.preventDefault();
    const key = ev.shiftKey
      ? horizontal
        ? "width"
        : "depth"
      : horizontal
        ? "x"
        : "z";
    this.changeArea(
      key,
      this.area[key] + (["ArrowLeft", "ArrowUp"].includes(ev.key) ? -1 : 1)
    );
  }
  private async start(ev: SubmitEvent) {
    ev.preventDefault();
    const fields = new FormData(ev.currentTarget as HTMLFormElement);
    await this.request(async () => {
      this.job = await this.api<Job>("start", {
        ...Object.fromEntries(fields),
        ...this.area,
        version: this.version,
        custom:
          this.shadowRoot?.querySelector<HaMinecraftWorldSettings>(
            "ha-minecraft-world-settings"
          )?.options || {},
        structures: fields.has("structures"),
        hardcore: fields.has("hardcore"),
        eula: fields.has("eula"),
      });
      await this.refresh();
    });
  }
  private async download() {
    const job = this.job!;
    await this.request(async () => {
      const picker = (window as any).showSaveFilePicker;
      if (!picker && job.bytes! > 128 * 1024 ** 2)
        throw new Error(this.l("use_a_browser_with_a_save_picker_for"));
      const stream = picker
        ? await (await picker({ suggestedName: job.file })).createWritable()
        : undefined;
      const chunks: ArrayBuffer[] = [];
      try {
        let offset = 0;
        while (offset < job.bytes!) {
          const result = await this.api<{ data: string }>("download", {
            id: job.id,
            offset,
          });
          const bytes = Uint8Array.from(atob(result.data), (c) =>
            c.charCodeAt(0)
          );
          if (!bytes.length || offset + bytes.length > job.bytes!)
            throw new Error("Archive length mismatch");
          if (stream) await stream.write(bytes);
          else chunks.push(bytes.buffer);
          offset += bytes.length;
        }
        if (stream) await stream.close();
        else {
          const url = URL.createObjectURL(
            new Blob(chunks, { type: "application/zip" })
          );
          const link = document.createElement("a");
          link.href = url;
          link.download = job.file!;
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        }
      } catch (err) {
        if (stream) await stream.abort();
        throw err;
      }
    });
  }
  private async copyFolder() {
    const job = this.job!;
    await this.request(async () => {
      const picker = (window as any).showDirectoryPicker;
      if (!picker)
        throw new Error(
          this.l("folder_browsing_requires_a_supported_browser_and_secure")
        );
      const parent = await picker({ mode: "readwrite" });
      const { files } = await this.api<{
        files: { name: string; size: number; sha256: string }[];
      }>("files", { id: job.id });
      if (
        files.some(
          (f) =>
            f.size > 128 * 1024 ** 2 ||
            f.name
              .split("/")
              .some(
                (part) =>
                  !part || part === "." || part === ".." || /[\\\\:]/.test(part)
              )
        )
      )
        throw new Error(this.l("a_file_cannot_be_copied_safely_in_this"));
      if (typeof parent.move !== "function")
        throw new Error(this.l("folder_atomic_unavailable"));
      const suffix = crypto.randomUUID();
      const name = "world-" + job.id + "-" + suffix;
      try {
        await parent.getDirectoryHandle(name);
        throw new Error(
          this.l("the_selected_folder_already_contains_this_world")
        );
      } catch (err: any) {
        if (err.name !== "NotFoundError") throw err;
      }
      const pendingName = ".incomplete-" + suffix;
      const target = await parent.getDirectoryHandle(pendingName, {
        create: true,
      });
      for (const [index, file] of files.entries()) {
        const parts = file.name.split("/");
        const filename = parts.pop()!;
        let dir = target;
        for (const part of parts)
          dir = await dir.getDirectoryHandle(part, { create: true });
        const handle = await dir.getFileHandle(filename, { create: true });
        const stream = await handle.createWritable();
        try {
          for (let offset = 0; offset < file.size;) {
            const result = await this.api<{ data: string }>("download", {
              id: job.id,
              index,
              offset,
            });
            const bytes = Uint8Array.from(atob(result.data), (c) =>
              c.charCodeAt(0)
            );
            if (!bytes.length || offset + bytes.length > file.size)
              throw new Error("Unexpected file length");
            await stream.write(bytes);
            offset += bytes.length;
          }
          await stream.close();
        } catch (err) {
          await stream.abort().catch(() => {});
          throw err;
        }
        const saved = await handle.getFile();
        const hash = Array.from(
          new Uint8Array(
            await crypto.subtle.digest("SHA-256", await saved.arrayBuffer())
          ),
          (n) => n.toString(16).padStart(2, "0")
        ).join("");
        if (hash !== file.sha256)
          throw new Error(
            this.l("folder_copy_did_not_match_the_verified_host")
          );
      }
      await target.move(name);
      this.copyStatus = this.l("verified_folder_copy") + ": " + name;
    });
  }
  protected render() {
    const a = this.area,
      j = this.job;
    const active = j && !["complete", "failed", "cancelled"].includes(j.phase);
    return html`<h2>${this.l("world_generator")}</h2>
      <p>${this.l("generate_a_new_java_world_on_this_host")}</p>
      <button
        title=${this.help("discover")}
        ?disabled=${this.busy || active}
        @click=${this.loadVersions}
      >
        ${this.l("discover_official_releases")}
      </button>
      ${
        this.versions.length
          ? html`<label
                >${this.l("java_release")}<select
                  title=${this.help("release")}
                  .value=${this.version}
                  ?disabled=${this.busy || active}
                  @change=${(e: Event) => {
                    this.version = (e.target as HTMLSelectElement).value;
                    this.source = undefined;
                  }}
                >
                  ${this.versions.map((v) => html`<option .selected=${v === this.version}>${v}</option>`)}
                </select></label
              ><button
                title=${this.help("inspect")}
                ?disabled=${this.busy || active || this.legacy}
                @click=${this.loadSource}
              >
                ${this.l("download_and_inspect_official_server")}
              </button>`
          : nothing
      }
      ${
        this.legacy
          ? html`<p>
                ${this.l("this_release_has_no_vanilla_forceload_command_or")}
              </p>
              <form @submit=${this.legacySettings}>
                <label
                  >${this.l("seed")}<input
                    title=${this.help("seed")}
                    name="seed"
                    maxlength="64"
                /></label>
                <label
                  >${this.l("legacy_world_type_support_varies_by_release")}<select
                    title=${this.help("preset")}
                    name="mode"
                  >
                    ${["default", "flat", "largeBiomes", "amplified"].map((v) => html`<option>${v}</option>`)}
                  </select></label
                >
                <label
                  ><input
                    title=${this.help("structures")}
                    type="checkbox"
                    name="structures"
                    checked
                  />${this.l("generate_structures")}</label
                >
                <button title=${this.help("properties")}>
                  ${this.l("download_basic_settings")}
                </button>
              </form>`
          : nothing
      }
      ${
        this.source
          ? html`<p>
                Java ${this.source.java || "?"} · SHA-256
                <code>${this.source.sha256}</code>
              </p>
              <form @submit=${this.start}>
                <fieldset ?disabled=${this.busy || active}>
                  <label
                    >${this.l("world_preset")}<select
                      title=${this.help("preset")}
                      name="preset"
                      @change=${(e: Event) => {
                        this.preset = (e.target as HTMLSelectElement).value;
                      }}
                    >
                      ${this.source.presets.map((v) => html`<option .selected=${v === this.preset}>${v}</option>`)}
                    </select></label
                  >
                  <label
                    >${this.l("seed_blank_for_random")}<input
                      title=${this.help("seed")}
                      name="seed"
                      maxlength="64"
                  /></label>
                  <button
                    title=${this.help("random")}
                    type="button"
                    @click=${(ev: Event) => {
                      const field = (
                        ev.currentTarget as HTMLButtonElement
                      ).form?.elements.namedItem("seed") as HTMLInputElement;
                      field.value = String(
                        crypto.getRandomValues(new Uint32Array(1))[0]
                      );
                    }}
                  >
                    ${this.l("random_seed")}
                  </button>
                  <label
                    >${this.l("difficulty")}<select
                      title=${this.help("difficulty")}
                      name="difficulty"
                    >
                      ${["peaceful", "easy", "normal", "hard"].map((v) => html`<option .value=${v} .selected=${v === "normal"}>${this.l(v)}</option>`)}
                    </select></label
                  >
                  <label
                    >${this.l("game_mode")}<select
                      title=${this.help("gamemode")}
                      name="gamemode"
                    >
                      ${["survival", "creative", "adventure", "spectator"].map((v) => html`<option .value=${v}>${this.l(v)}</option>`)}
                    </select></label
                  >
                  <label
                    ><input
                      title=${this.help("structures")}
                      name="structures"
                      type="checkbox"
                      checked
                    />${this.l("generate_structures")}</label
                  >
                  <label
                    ><input
                      title=${this.help("hardcore")}
                      name="hardcore"
                      type="checkbox"
                    />${this.l("hardcore")}</label
                  >
                  <h3>${this.l("generation_area")}</h3>
                  <div class="area">
                    ${(["x", "z", "width", "depth"] as const).map((key, i) => html`<label>${[this.l("starting_x"), this.l("starting_z"), this.l("width_chunks"), this.l("depth_chunks")][i]}<input title=${this.help(key)} type="number" required min=${i < 2 ? -100000 : 1} max=${i < 2 ? 100000 : 128} .value=${String(a[key])} @change=${(e: Event) => this.changeArea(key, (e.target as HTMLInputElement).valueAsNumber)} /></label>`)}
                  </div>
                  <p>
                    ${a.width * 16} × ${a.depth * 16} ${this.l("blocks")} ·
                    ${a.width * a.depth} ${this.l("chunks")}
                  </p>
                  <svg
                    aria-description=${this.help("rectangle")}
                    viewBox=${`${this.center.x - 96} ${this.center.z - 96} 192 192`}
                    preserveAspectRatio="none"
                    tabindex="0"
                    role="group"
                    aria-label=${this.l("generation_area_arrows_move_shift_and_arrows_resize")}
                    @keydown=${this.key}
                    @pointerdown=${this.begin}
                    @pointermove=${this.move}
                    @pointerup=${() => {
                      this.drag = undefined;
                    }}
                    @pointercancel=${() => {
                      this.drag = undefined;
                    }}
                  >
                    <defs>
                      <pattern
                        id="grid"
                        width="8"
                        height="8"
                        patternUnits="userSpaceOnUse"
                      >
                        <path
                          d="M8 0H0V8"
                          fill="none"
                          stroke="currentColor"
                          stroke-width=".3"
                        />
                      </pattern>
                    </defs>
                    <rect
                      x=${this.center.x - 96}
                      y=${this.center.z - 96}
                      width="192"
                      height="192"
                      fill="url(#grid)"
                    />
                    <rect
                      x=${a.x}
                      y=${a.z}
                      width=${a.width}
                      height=${a.depth}
                      fill="var(--primary-color)"
                      fill-opacity=".35"
                      stroke="currentColor"
                    />
                    <circle
                      cx=${a.x + a.width}
                      cy=${a.z + a.depth}
                      r="2"
                      fill="currentColor"
                    />
                  </svg>
                  ${this.source.legacy ? nothing : html`<ha-minecraft-world-settings .source=${this.source} .preset=${this.preset} .hass=${this.hass}></ha-minecraft-world-settings>`}
                  <label
                    >${this.l("output")}<select
                      title=${this.help("output")}
                      name="output"
                    >
                      <option value="zip">ZIP</option>
                      <option value="folder">
                        ${this.l("folder_host_copy_and_optional_browser_copy")}
                      </option>
                    </select></label
                  >
                  <label
                    ><input
                      title=${this.help("eula")}
                      type="checkbox"
                      required
                      name="eula"
                    />${this.l("i_accept_the")}
                    <a
                      href="https://aka.ms/MinecraftEULA"
                      target="_blank"
                      rel="noopener noreferrer"
                      >Minecraft EULA</a
                    ></label
                  >
                  <button title=${this.help("start")} type="submit">
                    ${this.l("generate_world")}
                  </button>
                </fieldset>
              </form>`
          : nothing
      }
      ${
        j
          ? html`<section aria-live="polite">
              <h3>${this.l("generation_job")}</h3>
              <p>${this.l("phase_" + j.phase)} · ${j.completed} / ${j.total}</p>
              <progress max=${j.total} value=${j.completed}></progress>
              ${j.staging ? html`<p>${this.l("retained_staging_directory")} <code>minecraft_world_exports/${j.staging}</code></p>` : nothing}
              ${j.message ? html`<p>${j.message}</p>` : nothing}
              ${
                active && j.phase !== "saving"
                  ? html`<button
                      title=${this.help("cancel")}
                      @click=${() =>
                        this.request(async () => {
                          await this.api("cancel", { id: j.id });
                          await this.refresh();
                        })}
                    >
                      ${this.l("cancel_generation")}
                    </button>`
                  : nothing
              }
              ${j.file ? html`<p><code>minecraft_world_exports/${j.file}</code></p>` : nothing}
              ${j.phase === "complete" && j.output === "zip" ? html`<button title=${this.help("zip")} ?disabled=${this.busy} @click=${this.download}>${this.l("save_zip")}</button>` : nothing}
            </section>`
          : nothing
      }
      ${j?.phase === "complete" && j.output === "folder" ? html`<button title=${this.help("folder")} ?disabled=${this.busy} @click=${this.copyFolder}>${this.l("browse_and_copy_verified_folder")}</button>` : nothing}
      ${this.copyStatus ? html`<p role="status">${this.copyStatus}</p>` : nothing}
      ${this.error ? html`<p role="alert">${this.error}</p>` : nothing}`;
  }
  static styles = css`
    :host {
      display: block;
      max-width: 54rem;
    }
    fieldset {
      min-width: 0;
      padding: 0;
      border: 0;
    }
    label {
      display: block;
      margin: 12px 0;
    }
    input,
    select,
    button {
      font: inherit;
      max-width: 100%;
    }
    input:not([type="checkbox"]),
    select,
    button {
      min-height: 44px;
      padding: 0 8px;
    }
    input:not([type="checkbox"]),
    select {
      display: block;
      box-sizing: border-box;
    }
    button {
      cursor: pointer;
    }
    .area {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
      gap: 8px;
    }
    code {
      overflow-wrap: anywhere;
    }
    svg {
      display: block;
      width: min(100%, 26rem);
      aspect-ratio: 1;
      touch-action: none;
    }
  `;
}
