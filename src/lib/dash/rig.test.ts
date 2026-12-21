import { describe, expect, it } from "vitest";
import {
  DashRig,
  FEELS,
  Spring,
  feelByName,
  feelForAgentState,
  feelForChatState,
  workFeel,
} from "./rig";

describe("feelForAgentState", () => {
  it("maps agent activity to the intended Dash feels", () => {
    expect(feelForAgentState({ error: true })).toBe("confused");
    expect(feelForAgentState({ waiting: true, running: true })).toBe("needs_you");
    expect(feelForAgentState({ toolActive: true, running: true })).toBe("working");
    expect(feelForAgentState({ streaming: true })).toBe("thinking");
    expect(feelForAgentState({ running: true })).toBe("working");
    expect(feelForAgentState({ stopped: true })).toBe("idle");
    expect(feelForAgentState({ completed: true })).toBe("happy");
    expect(feelForAgentState({ takeover: true })).toBe("driving");
    expect(feelForAgentState({ running: true, work: "type" })).toBe("typing");
    expect(feelForAgentState({})).toBe("idle");
  });

  it("prioritises waiting for approval over tool and streaming activity", () => {
    expect(feelForAgentState({ waiting: true, toolActive: true, streaming: true })).toBe("needs_you");
    expect(feelForAgentState({ error: true, waiting: true })).toBe("confused");
  });
});

describe("Android Dash.kt parity", () => {
  it("mirrors Work.feel and chatFeel priority rules", () => {
    expect(workFeel("think")).toBe("thinking");
    expect(workFeel("open")).toBe("looking");
    expect(workFeel("look")).toBe("looking");
    expect(workFeel("type")).toBe("typing");
    expect(workFeel("scroll")).toBe("scrolling");
    expect(workFeel("wait")).toBe("waiting");
    expect(workFeel("read")).toBe("reading");
    expect(workFeel("web")).toBe("searching");
    expect(workFeel("write")).toBe("focused");
    expect(workFeel("tap")).toBe("working");
    expect(workFeel("back")).toBe("working");
    expect(workFeel("run")).toBe("working");

    expect(feelForChatState({ working: true, waiting: true, work: "type" })).toBe("needs_you");
    expect(feelForChatState({ working: true, work: "type" })).toBe("typing");
    expect(feelForChatState({ working: true })).toBe("thinking");
    expect(feelForChatState({ outcome: "failed", mood: "love" })).toBe("confused");
    expect(feelForChatState({ outcome: "stopped", mood: "love" })).toBe("idle");
    expect(feelForChatState({ outcome: "done", mood: "love" })).toBe("love");
    expect(feelForChatState({ outcome: "asks" })).toBe("needs_you");
    expect(feelForChatState({ outcome: "done" })).toBe("happy");
    expect(feelForChatState({})).toBe("idle");
  });

  it("defines every Android Feel with its exact targets", () => {
    const expected: Array<[keyof typeof FEELS, string]> = [
      ["idle", "IDLE"],
      ["happy", "HAPPY"],
      ["excited", "EXCITED"],
      ["love", "LOVE"],
      ["curious", "CURIOUS"],
      ["reading", "READING"],
      ["listening", "LISTENING"],
      ["thinking", "THINKING"],
      ["confused", "CONFUSED"],
      ["surprised", "SURPRISED"],
      ["focused", "FOCUSED"],
      ["working", "WORKING"],
      ["looking", "LOOKING"],
      ["typing", "TYPING"],
      ["scrolling", "SCROLLING"],
      ["waiting", "WAITING"],
      ["searching", "SEARCHING"],
      ["straining", "STRAINING"],
      ["needs_you", "NEEDS_YOU"],
      ["driving", "DRIVING"],
      ["shy", "SHY"],
      ["oops", "OOPS"],
      ["sleepy", "SLEEPY"],
      ["asleep", "ASLEEP"],
      ["celebrate", "CELEBRATE"],
      ["content", "CONTENT"],
    ];
    for (const [key, name] of expected) {
      expect(FEELS[key].name).toBe(name);
    }
    expect(FEELS.listening.pulse).toBe(true);
    expect(FEELS.typing.scan).toBe("caret");
    expect(FEELS.surprised.enter).toBe("start");
    expect(FEELS.celebrate.enter).toBe("hop2");
    expect(FEELS.shy.blush).toBe(0.85);
    expect(FEELS.straining.open).toBe(0.2);
    expect(FEELS.asleep.depth).toBe(2.2);
  });

  it("looks up feels by Android-style name and ignores punctuation case", () => {
    expect(feelByName("needs-you")?.name).toBe("NEEDS_YOU");
    expect(feelByName("  OOPS ")?.name).toBe("OOPS");
    expect(feelByName("love")?.name).toBe("LOVE");
    expect(feelByName("unknown")).toBeNull();
  });

  it("keeps listening awake for voice pulse and asleep resisting pokes", () => {
    const listening = new DashRig(FEELS.listening, true);
    expect(listening.isResting()).toBe(false);

    const asleep = new DashRig(FEELS.asleep, false);
    asleep.poke();
    expect(asleep.visibleFeel.name).toBe("ASLEEP");
    asleep.beat(FEELS.surprised, 0.5);
    expect(asleep.visibleFeel.name).toBe("SURPRISED");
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

  it("rests calm needs_you with static call rings like Android while listening stays awake", () => {
    const rig = new DashRig(FEELS.needs_you, true);
    expect(rig.feel.name).toBe("NEEDS_YOU");
    expect(rig.isResting()).toBe(true);
    expect(() => rig.step(1 / 60)).not.toThrow();
  });

  it("enters HAPPY from IDLE with a hop gesture, matching the Home greeting", () => {
    const rig = new DashRig(FEELS.idle, false);
    rig.setFeelByName("happy");
    expect(rig.feel.name).toBe("HAPPY");
    expect(rig.isQuick()).toBe(true);
    // `step` clamps each frame to 0.05 s; advance several frames so the hop
    // gesture passes its crouch phase and lifts him off the ground.
    for (let i = 0; i < 10; i += 1) {
      rig.step(0.05);
    }
    expect(rig.hop.x).toBeGreaterThan(0);
    expect(rig.smile.x).toBeGreaterThan(0);
  });

  it("settles the reduced-motion greeting statically without entrance motion", () => {
    const rig = new DashRig(FEELS.idle, true);
    rig.setFeelByName("happy");
    rig.settle();
    expect(rig.feel.name).toBe("HAPPY");
    expect(rig.hop.x).toBe(0);
    expect(rig.smile.x).toBeCloseTo(FEELS.happy.smile, 5);
    expect(rig.isResting()).toBe(true);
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
