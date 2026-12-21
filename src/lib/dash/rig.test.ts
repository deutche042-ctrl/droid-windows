import { describe, expect, it } from "vitest";
import { DashRig, FEELS, Spring, feelForAgentState } from "./rig";

describe("feelForAgentState", () => {
  it("maps agent activity to the intended Dash feels", () => {
    expect(feelForAgentState({ error: true })).toBe("oops");
    expect(feelForAgentState({ waiting: true, running: true })).toBe("needs_you");
    expect(feelForAgentState({ toolActive: true, running: true })).toBe("working");
    expect(feelForAgentState({ streaming: true })).toBe("thinking");
    expect(feelForAgentState({ running: true })).toBe("working");
    expect(feelForAgentState({ stopped: true })).toBe("idle");
    expect(feelForAgentState({})).toBe("idle");
  });

  it("prioritises waiting for approval over tool and streaming activity", () => {
    expect(feelForAgentState({ waiting: true, toolActive: true, streaming: true })).toBe("needs_you");
    expect(feelForAgentState({ error: true, waiting: true })).toBe("oops");
  });
});

describe("Spring", () => {
  it("snaps to rest under calm mode instead of oscillating forever", () => {
    const spring = new Spring(0, 260, 1, true);
    spring.set(1);
    for (let i = 0; i < 240; i += 1) {
      spring.step(1 / 60);
    }
    expect(spring.x).toBe(1);
    expect(spring.v).toBe(0);
  });

  it("ignores non-positive timesteps", () => {
    const spring = new Spring(0, 260, 1, false);
    spring.set(1);
    spring.step(0);
    expect(spring.x).toBe(0);
    expect(spring.v).toBe(0);
  });
});

describe("DashRig", () => {
  it("rests without redrawing when calm and idle", () => {
    const rig = new DashRig(FEELS.idle, true);
    expect(rig.isResting()).toBe(true);
    expect(rig.step(1 / 60)).toBe(false);
    expect(rig.isResting()).toBe(true);
  });

  it("does not enter motion-only feelings while calm", () => {
    const rig = new DashRig(FEELS.needs_you, true);
    expect(rig.feel.name).toBe("NEEDS_YOU");
    expect(rig.isResting()).toBe(false);
    expect(() => rig.step(1 / 60)).not.toThrow();
  });

  it("animates on normal motion and recovers after a poke", () => {
    const rig = new DashRig(FEELS.idle, false);
    expect(rig.step(1 / 60)).toBe(true);
    rig.poke();
    expect(rig.visibleFeel.name).toBe("HAPPY");
    for (let i = 0; i < 40; i += 1) {
      rig.step(1 / 20);
    }
    expect(rig.visibleFeel.name).toBe("IDLE");
  });

  it("treats zero delta time as no work", () => {
    const rig = new DashRig(FEELS.working, false);
    expect(rig.step(0)).toBe(false);
  });
});
