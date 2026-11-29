import type { HomeAssistant } from "../../../types";
import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators";

export type WorldSource = {
  dimensionFields: string[];
  dimensionChoices: Record<string, string[]>;
  dimensions: Record<string, Record<string, unknown>>;
  legacy: boolean;
  version: string;
  presets: string[];
  java: number;
  sha256: string;
  generators: Record<string, string>;
  biomes: string[];
  blocks: string[];
  starters: string[];
  structures: string[];
  rules: Record<string, { type: string; min?: number; max?: number }>;
  reports: string;
};

@customElement("ha-minecraft-world-settings")
export class HaMinecraftWorldSettings extends LitElement {
  @property({ attribute: false }) source!: WorldSource;
  @property() preset = "";
  @property({ attribute: false }) hass!: HomeAssistant;
  @state() private values: Record<string, any> = {};
  @state() private ruleFilter = "";
  public get options() {
    return this.values;
  }
  protected willUpdate(changed: Map<PropertyKey, unknown>) {
    if (changed.has("source") || changed.has("preset")) this.values = {};
  }
  private l(key: string) {
    return this.hass.localize(
      `ui.panel.config.minecraft.world.text.${key}` as any
    );
  }
  private set(group: string, key: string, value: unknown) {
    const nested = { ...(group ? this.values[group] : this.values) };
    if (value === undefined) delete nested[key];
    else nested[key] = value;
    if (!group) {
      this.values = nested;
      return;
    }
    const next = { ...this.values };
    if (Object.keys(nested).length) next[group] = nested;
    else delete next[group];
    this.values = next;
  }
  private pick(group: string, key: string, label: string, items: string[]) {
    const value = (group ? this.values[group] : this.values)?.[key] ?? "";
    return html`<label
      >${label}<select
        .value=${value}
        @change=${(e: Event) => this.set(group, key, (e.target as HTMLSelectElement).value || undefined)}
      >
        <option value="">${this.l("use_preset")}</option>
        ${items.map((v) => html`<option .selected=${v === value}>${v}</option>`)}</select
      ><small
        >${group === "rules" ? this.toolHelp("rule") : this.help(key)}</small
      ></label
    >`;
  }
  private toggle(group: string, key: string, label: string) {
    const value = (group ? this.values[group] : this.values)?.[key];
    return html`<label
      >${label}<select
        @change=${(e: Event) => {
          const v = (e.target as HTMLSelectElement).value;
          this.set(group, key, v === "" ? undefined : v === "true");
        }}
      >
        <option value="" .selected=${value === undefined}>
          ${this.l("use_preset")}
        </option>
        <option value="true" .selected=${value === true}>
          ${this.l("on")}
        </option>
        <option value="false" .selected=${value === false}>
          ${this.l("off")}
        </option></select
      ><small
        >${group === "rules" ? this.toolHelp("rule") : this.help(key)}</small
      ></label
    >`;
  }
  private number(
    group: string,
    key: string,
    label: string,
    min: number,
    max: number,
    step = 1
  ) {
    const value = this.values[group]?.[key];
    return html`<label
      >${label}<input
        type="number"
        .value=${value === undefined ? "" : String(value)}
        min=${min}
        max=${max}
        step=${step}
        placeholder=${this.l("use_preset")}
        @change=${(e: Event) => {
          const el = e.target as HTMLInputElement;
          if (!el.value || el.checkValidity())
            this.set(group, key, el.value ? el.valueAsNumber : undefined);
        }}
      /><small
        >${group === "rules" ? this.toolHelp("rule") : this.help(key)}</small
      ></label
    >`;
  }
  private layers() {
    const layers: { block: string; height: number }[] =
      this.values.flat?.layers || [];
    const replace = (i: number, row: { block: string; height: number }) =>
      this.set(
        "flat",
        "layers",
        layers.map((v, n) => (i === n ? row : v))
      );
    const move = (i: number, d: number) => {
      const rows = [...layers];
      [rows[i + d], rows[i]] = [rows[i], rows[i + d]];
      this.set("flat", "layers", rows);
    };
    return html`<h4>${this.l("layers_from_bottom_to_top")}</h4>
      ${layers.map(
        (v, i) =>
          html`<div class="row">
            <select
              title=${this.toolHelp("layer_block")}
              aria-label=${this.l("block")}
              @change=${(e: Event) => replace(i, { ...v, block: (e.target as HTMLSelectElement).value })}
            >
              ${this.source.blocks.map((b) => html`<option .selected=${b === v.block}>${b}</option>`)}
            </select>
            <input
              title=${this.toolHelp("layer_height")}
              type="number"
              aria-label=${this.l("layer_height")}
              min="1"
              max="384"
              .value=${String(v.height)}
              @change=${(e: Event) => replace(i, { ...v, height: (e.target as HTMLInputElement).valueAsNumber })}
            />
            <button
              title=${this.toolHelp("earlier")}
              type="button"
              ?disabled=${i === 0}
              @click=${() => move(i, -1)}
            >
              ${this.l("earlier")}
            </button>
            <button
              title=${this.toolHelp("later")}
              type="button"
              ?disabled=${i === layers.length - 1}
              @click=${() => move(i, 1)}
            >
              ${this.l("later")}
            </button>
            <button
              title=${this.toolHelp("remove")}
              type="button"
              @click=${() => this.set("flat", "layers", layers.length === 1 ? undefined : layers.filter((_, n) => n !== i))}
            >
              ${this.l("remove")}
            </button>
          </div>`
      )}
      <button
        title=${this.toolHelp("add")}
        type="button"
        ?disabled=${!this.source.blocks.length || layers.length >= 64}
        @click=${() => this.set("flat", "layers", [...layers, { block: this.source.blocks.includes("minecraft:stone") ? "minecraft:stone" : this.source.blocks[0], height: 1 }])}
      >
        ${this.l("add_layer")}
      </button>`;
  }
  private dimensionControls() {
    return this.source.dimensionFields.map((key) => {
      const label = this.fieldLabel(key);
      if (key === "min_y")
        return this.number("dimension", key, label, -2032, 2016, 16);
      if (key === "height")
        return this.number("dimension", key, label, 16, 4064, 16);
      if (key === "logical_height")
        return this.number("dimension", key, label, 0, 4064);
      if (key === "ambient_light")
        return this.number("dimension", key, label, 0, 1, 0.01);
      if (key === "coordinate_scale")
        return this.number("dimension", key, label, 0.00001, 30000000, 0.00001);
      if (key === "fixed_time")
        return this.number("dimension", key, label, 0, 23999);
      if (key === "monster_spawn_block_light_limit")
        return this.number("dimension", key, label, 0, 15);
      if (key === "monster_spawn_light_level") {
        const current = this.values.dimension?.[key];
        const uniform = typeof current === "object";
        return html`<label
            >${label}<select
              @change=${(e: Event) => {
                const selected = (e.target as HTMLSelectElement).value;
                this.set(
                  "dimension",
                  key,
                  selected === "uniform"
                    ? { min: 0, max: 7 }
                    : selected === "fixed"
                      ? 0
                      : undefined
                );
              }}
            >
              <option value="" .selected=${current === undefined}>
                ${this.l("use_preset")}
              </option>
              <option value="fixed" .selected=${typeof current === "number"}>
                ${this.l("fixed_threshold")}
              </option>
              <option value="uniform" .selected=${uniform}>
                ${this.l("uniform_range")}
              </option>
            </select></label
          >
          ${uniform ? (["min", "max"] as const).map((bound, i) => html`<label>${i ? this.l("maximum_threshold") : this.l("minimum_threshold")}<input title=${this.help(key)} type="number" min="0" max="15" .value=${String(current[bound])} @change=${(e: Event) => this.set("dimension", key, { ...current, [bound]: (e.target as HTMLInputElement).valueAsNumber })} /></label>`) : typeof current === "number" ? this.number("dimension", key, label, 0, 15) : nothing}`;
      }
      if (key === "effects" || key === "infiniburn")
        return this.pick(
          "dimension",
          key,
          label,
          this.source.dimensionChoices[key] || []
        );
      if (
        [
          "natural",
          "has_ceiling",
          "has_skylight",
          "ultrawarm",
          "bed_works",
          "respawn_anchor_works",
          "has_raids",
          "piglin_safe",
        ].includes(key)
      )
        return this.toggle("dimension", key, label);
      return html`<p>
        ${key} ·
        ${this.l("this_version_specific_field_is_inherited_unchanged_its")}
      </p>`;
    });
  }
  private fieldLabel(key: string) {
    return (
      this.hass.localize(
        `ui.panel.config.minecraft.world.fields.${key}.label` as any
      ) || key
    );
  }
  private toolHelp(key: string) {
    return this.hass.localize(
      `ui.panel.config.minecraft.world.help.${key}` as any
    );
  }
  private help(key: string) {
    return (
      this.hass.localize(
        `ui.panel.config.minecraft.world.fields.${key}.help` as any
      ) || ""
    );
  }
  protected render() {
    const s = this.source,
      gen = s.generators[this.preset];
    const dimension = s.dimensions[this.preset] || {};
    const minimum = Number(
      this.values.dimension?.min_y ?? dimension.min_y ?? -64
    );
    const height = Number(
      this.values.dimension?.height ?? dimension.height ?? 384
    );
    return html`<details>
      <summary title=${this.toolHelp("advanced")}>
        ${this.l("customize_terrain_and_rules")}
      </summary>
      ${s.reports ? html`<p role="status">${s.reports}</p>` : nothing}
      ${["minecraft:flat", "minecraft:noise"].includes(gen) ? this.pick("", "biome", this.l("single_or_flat_biome"), s.biomes) : nothing}
      ${
        gen === "minecraft:flat"
          ? html`<fieldset>
              <legend>${this.l("superflat_terrain")}</legend>
              ${this.pick("flat", "starter", this.l("flat_preset_starter"), s.starters)}
              ${this.layers()}${this.toggle("flat", "features", this.l("features"))}${this.toggle("flat", "lakes", this.l("lakes"))}
              <label
                >${this.l("structure_sets")}<select
                  title=${this.toolHelp("structure_sets")}
                  multiple
                  @change=${(e: Event) =>
                    this.set(
                      "flat",
                      "structures",
                      Array.from(
                        (e.target as HTMLSelectElement).selectedOptions,
                        (o) => o.value
                      )
                    )}
                >
                  ${s.structures.map((v) => html`<option>${v}</option>`)}
                </select></label
              >
            </fieldset>`
          : nothing
      }
      ${
        gen === "minecraft:noise"
          ? html`<fieldset>
              <legend>${this.l("noise_terrain")}</legend>
              ${this.number("noise", "sea_level", this.l("sea_level"), -64, 384)}
              ${this.pick("noise", "default_block", this.l("default_block"), s.blocks)}
              ${this.pick("noise", "default_fluid", this.l("default_fluid"), s.blocks)}
              ${["aquifers_enabled", "ore_veins_enabled", "disable_mob_generation"].map((key) => this.toggle("noise", key, this.fieldLabel(key)))}
            </fieldset>`
          : nothing
      }
      <fieldset>
        <legend>${this.l("dimension")}</legend>
        ${this.dimensionControls()}
      </fieldset>
      <fieldset>
        <legend>${this.l("spawn_and_border")}</legend>
        ${this.number("spawn", "x", "X", -1600000, 1600000)}${this.number("spawn", "y", "Y", minimum, minimum + height - 1)}${this.number("spawn", "z", "Z", -1600000, 1600000)}
        ${this.toggle("", "border", this.l("fit_border_to_square_selection"))}
      </fieldset>
      <fieldset>
        <legend>${this.l("game_rules")}</legend>
        <input
          title=${this.toolHelp("find_rule")}
          type="search"
          placeholder=${this.l("find_a_rule")}
          aria-label=${this.l("find_a_rule")}
          @input=${(e: Event) => {
            this.ruleFilter = (
              e.target as HTMLInputElement
            ).value.toLowerCase();
          }}
        />
        ${Object.entries(s.rules)
          .filter(([k]) => k.toLowerCase().includes(this.ruleFilter))
          .map(([k, v]) =>
            v.type === "brigadier:bool"
              ? this.toggle("rules", k, this.l("game_rule") + " · " + k)
              : v.type === "brigadier:integer"
                ? this.number(
                    "rules",
                    k,
                    this.l("game_rule") + " · " + k,
                    v.min ?? -2147483648,
                    v.max ?? 2147483647
                  )
                : html`<p>${k} · ${this.l("unsupported_parser")} ${v.type}</p>`
          )}
      </fieldset>
    </details>`;
  }
  static styles = css`
    :host {
      display: block;
    }
    fieldset {
      margin: 12px 0;
      min-width: 0;
    }
    label {
      display: block;
      margin: 8px 0;
    }
    select,
    input,
    button {
      font: inherit;
      max-width: 100%;
      min-height: 42px;
    }
    select,
    input {
      display: block;
    }
    summary {
      cursor: pointer;
      padding: 12px 0;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 8px 0;
    }
  `;
}
