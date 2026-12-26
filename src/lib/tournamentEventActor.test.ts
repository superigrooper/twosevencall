import { describe, expect, it } from "vitest";
import {
  getTournamentEventActor,
  getTournamentEventDeviceLabel,
} from "@/lib/tournamentEventActor";

describe("tournament event actor metadata", () => {
  it("labels common desktop and mobile browser combinations", () => {
    expect(
      getTournamentEventDeviceLabel(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1",
      ),
    ).toBe("iPhone · Safari");
    expect(
      getTournamentEventDeviceLabel(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
      ),
    ).toBe("Windows · Chrome");
  });

  it("provides safe generic attribution when no browser exists", () => {
    expect(getTournamentEventActor("system")).toMatchObject({
      source: "system",
      actorName: "Система",
    });
    expect(getTournamentEventActor("app")).toMatchObject({
      source: "app",
      actorName: "Организатор",
      deviceLabel: "Устройство приложения",
    });
  });

  it("keeps supplied remote identity while assigning the remote origin", () => {
    expect(
      getTournamentEventActor("remote", {
        actorName: "Мобильный оператор",
        deviceId: "phone-device-001",
        deviceLabel: "iPhone · Safari",
      }),
    ).toEqual({
      source: "remote",
      actorName: "Мобильный оператор",
      deviceId: "phone-device-001",
      deviceLabel: "iPhone · Safari",
    });
  });
});
