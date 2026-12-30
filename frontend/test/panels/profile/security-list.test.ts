import { afterEach, describe, expect, it, vi } from "vitest";
import { showConfirmationDialog } from "../../../src/dialogs/generic/show-dialog-box";
import "../../../src/panels/profile/ha-refresh-tokens-card";
import "../../../src/panels/profile/ha-long-lived-access-tokens-card";
import type { HaSecurityList } from "../../../src/panels/profile/ha-security-list";
import type { HomeAssistant } from "../../../src/types";
import type { RefreshToken } from "../../../src/data/refresh_token";

vi.mock("../../../src/dialogs/generic/show-dialog-box", () => ({
  showConfirmationDialog: vi.fn(),
  showAlertDialog: vi.fn(),
}));

afterEach(() => {
  document.body.replaceChildren();
  vi.resetAllMocks();
});

const mount = async (scripts = false) => {
  const card = document.createElement(
    scripts ? "ha-long-lived-access-tokens-card" : "ha-refresh-tokens-card"
  );
  const callWS = vi.fn().mockResolvedValue({});
  card.hass = {
    user: { id: "person" },
    locale: { language: "en" },
    localize: (key: string) => key.split(".").pop(),
    callWS,
  } as unknown as HomeAssistant;
  card.refreshTokens = [
    "Current",
    "Desk",
    "Phone",
    "Backup",
    "Lights",
    "System",
  ].map(
    (client_name, index) =>
      ({
        client_name,
        id: "id" + index,
        is_current: index === 0,
        type:
          index === 5
            ? "system"
            : index >= 3
              ? "long_lived_access_token"
              : "normal",
        last_used_ip: "192.0.2." + index,
        created_at: "2025-01-01T00:00:00Z",
      }) as RefreshToken
  );
  document.body.append(card);
  await card.updateComplete;
  const list =
    card.shadowRoot!.querySelector<HaSecurityList>("ha-security-list")!;
  await list.updateComplete;
  const root = list.shadowRoot!;
  const click = async (selector: string) => {
    root.querySelector<HTMLElement>(selector)!.click();
    await list.updateComplete;
  };
  const search = async (value: string) => {
    const field = root.querySelector("ha-input-search")!;
    field.value = value;
    field.dispatchEvent(new Event("input"));
    await list.updateComplete;
  };
  const logout = vi.fn();
  card.addEventListener("hass-logout", logout);
  vi.mocked(showConfirmationDialog).mockResolvedValue(true);
  return { callWS, logout, root, click, search, list };
};

describe("profile security lists", () => {
  it("filters sessions, clears hidden selections and excludes the current browser", async () => {
    const { root, click, search, callWS } = await mount();
    expect(root.querySelectorAll("li")).toHaveLength(3);
    expect(root.querySelector<HTMLInputElement>("li input")!.disabled).toBe(
      true
    );
    await click(".bar input");
    expect(root.querySelectorAll("li.selected")).toHaveLength(2);
    await search("/^desk$/i");
    expect(root.querySelectorAll("li.selected")).toHaveLength(0);
    expect(root.querySelectorAll("li")).toHaveLength(1);
    await click(".bar input");
    await click(".bar .danger");
    await vi.waitFor(() =>
      expect(callWS).toHaveBeenCalledExactlyOnceWith({
        type: "auth/delete_refresh_token",
        refresh_token_id: "id1",
      })
    );
  });
  it("blocks invalid patterns and respects cancellation", async () => {
    const { root, click, search, callWS } = await mount(true);
    await search("/[/");
    expect(root.querySelector("[role=alert]")).toBeTruthy();
    expect(
      root.querySelector<HTMLButtonElement>(".actions button")!.disabled
    ).toBe(true);
    await search("192.0.2.4");
    expect(root.querySelectorAll("li")).toHaveLength(1);
    vi.mocked(showConfirmationDialog).mockResolvedValue(false);
    await click(".actions button");
    expect(showConfirmationDialog).toHaveBeenCalledOnce();
    expect(callWS).not.toHaveBeenCalled();
  });
  it("revokes all scripts across filters without touching other types", async () => {
    const { click, search, callWS, logout } = await mount(true);
    await search("light");
    await click(".actions button");
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(2));
    expect(callWS.mock.calls.map(([msg]) => msg.refresh_token_id)).toEqual([
      "id4",
      "id3",
    ]);
    expect(logout).not.toHaveBeenCalled();
  });
  it("keeps this browser connected and selects only unsuccessful rows for retry", async () => {
    const { click, callWS, logout, root } = await mount();
    callWS.mockRejectedValueOnce(new Error("offline"));
    await click(".actions button:last-child");
    await vi.waitFor(() =>
      expect(root.querySelectorAll("li.selected")).toHaveLength(1)
    );
    expect(root.querySelector("li.selected")!.textContent).toContain("Desk");
    expect(logout).not.toHaveBeenCalled();
  });
  it("logs out the current browser last only for the explicit all action", async () => {
    const { click, callWS, logout } = await mount();
    await click(".actions button:last-child");
    await vi.waitFor(() => expect(logout).toHaveBeenCalledOnce());
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(callWS.mock.invocationCallOrder[1]).toBeLessThan(
      logout.mock.invocationCallOrder[0]
    );
  });
});
