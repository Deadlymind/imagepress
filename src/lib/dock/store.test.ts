import { describe, expect, it } from "vitest";
import type { PoolEvent, PoolJob } from "../image/pool";
import { DEFAULT_SETTINGS } from "../image/settings";
import type { ProcessOutput, Settings } from "../image/types";
import { DockStore } from "./store";

/** The first bytes of a file are read before it goes on the press, which takes a few turns. */
const settle = async () => {
  for (let turn = 0; turn < 5; turn += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};
const file = (name: string) => ({ file: new File([name], name, { type: "image/jpeg" }), format: "jpeg" as const });
const at = (quality: number): Settings => ({ ...DEFAULT_SETTINGS, mode: "quality", quality });

/** A dock whose encoder only does what the test says. */
function dock() {
  const jobs: PoolJob[] = [];
  const cancelled: string[] = [];
  let hear: (event: PoolEvent) => void = () => undefined;
  const store = new DockStore(async (listen) => {
    hear = listen;
    return {
      support: { webp: true, avif: false },
      encoder: {
        enqueue: (job) => void jobs.push(job),
        cancel: (id) => void cancelled.push(id),
        cancelAll: () => undefined,
        dispose: () => undefined,
      },
    };
  });
  const finish = (job: PoolJob) => {
    const output = { blob: new Blob([job.key]), thumb: null, width: 1, height: 1 } as ProcessOutput;
    hear({ type: "done", id: job.id, key: job.key, output });
    return output;
  };
  return { store, jobs, cancelled, finish, hear: (event: PoolEvent) => hear(event) };
}

describe("the dock", () => {
  it("presses each image once and keeps the result", async () => {
    const { store, jobs, finish } = dock();
    const list = [{ id: store.take(file("a.jpg")) }, { id: store.take(file("b.jpg")) }];
    store.want(list, at(80));
    store.want(list, at(80));
    await settle();
    expect(jobs).toHaveLength(2);
    const output = finish(jobs[0]);
    expect(store.row(list[0].id)).toMatchObject({ status: "done", stale: false });
    expect(store.row(list[0].id).result?.output).toBe(output);
    expect(store.row(list[1].id).status).toBe("waiting");
  });

  it("believes the first bytes of a file, not its name", async () => {
    const { store, jobs } = dock();
    const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1);
    const list = [{ id: store.take({ file: new File([png], "really-a-png.jpg", { type: "image/jpeg" }), format: "jpeg" }) }, { id: store.take(file("strange.jpg")) }];
    const rows = store.rows();
    store.want(list, at(80));
    await settle();
    expect(jobs.map(({ sourceFormat }) => sourceFormat).sort()).toEqual(["jpeg", "png"]);
    expect(store.source(list[0].id)?.format).toBe("png");
    // What the bytes do not tell keeps its name.
    expect(store.source(list[1].id)?.format).toBe("jpeg");
    expect(store.rows()).not.toBe(rows);
  });

  it("drops the result of earlier settings when an image fails with the new ones", async () => {
    const { store, jobs, finish, hear } = dock();
    const list = [{ id: store.take(file("a.jpg")) }];
    store.want(list, at(80));
    await settle();
    const first = finish(jobs[0]);
    store.want(list, at(40));
    await settle();
    expect(store.row(list[0].id).result?.output).toBe(first);
    hear({ type: "error", id: list[0].id, key: jobs[1].key, message: "No." });
    expect(store.row(list[0].id)).toMatchObject({ status: "failed", result: null, stale: false });
    // Back to the settings it was made with, it is there again.
    store.want(list, at(80));
    expect(store.row(list[0].id)).toMatchObject({ status: "done", stale: false, result: { output: first } });
  });

  it("shows a small copy of an image as soon as there is one", async () => {
    const { store, jobs, hear } = dock();
    const list = [{ id: store.take(file("a.jpg")) }];
    store.want(list, at(80));
    await settle();
    hear({ type: "start", id: jobs[0].id, key: jobs[0].key });
    const thumb = new Blob(["small"]);
    hear({ type: "thumb", id: jobs[0].id, thumb });
    expect(store.row(list[0].id)).toMatchObject({ status: "working", thumb });
    // Also while it waits for other settings.
    store.want(list, at(40));
    expect(store.row(list[0].id)).toMatchObject({ status: "waiting", thumb });
  });

  it("shows an earlier result again without pressing", async () => {
    const { store, jobs, finish } = dock();
    const list = [{ id: store.take(file("a.jpg")) }];
    store.want(list, at(80));
    await settle();
    const first = finish(jobs[0]);
    store.want(list, at(40));
    await settle();
    expect(store.row(list[0].id)).toMatchObject({ status: "waiting", stale: true });
    finish(jobs[1]);
    store.want(list, at(80));
    await settle();
    expect(store.row(list[0].id).result?.output).toBe(first);
    expect(jobs).toHaveLength(2);
  });

  it("does not take the turn of an earlier job for its own", async () => {
    const { store, jobs, finish, hear } = dock();
    const list = [{ id: store.take(file("a.jpg")) }];
    store.want(list, at(80));
    await settle();
    // The settings change, and before the encoder hears of it the image gets its turn with the old ones.
    store.want(list, at(40));
    hear({ type: "start", id: list[0].id, key: jobs[0].key });
    hear({ type: "progress", id: list[0].id, key: jobs[0].key, progress: 0.99 });
    expect(store.row(list[0].id)).toMatchObject({ status: "waiting", progress: 0 });
    await settle();
    // It used to stay at 99% for good, because nobody asked for the new one.
    expect(jobs).toHaveLength(2);
    finish(jobs[0]);
    expect(store.row(list[0].id).status).toBe("waiting");
    const output = finish(jobs[1]);
    expect(store.row(list[0].id)).toMatchObject({ status: "done", stale: false, result: { output } });
  });

  it("does not blame new settings for a failure with the old ones", async () => {
    const { store, jobs, finish, hear } = dock();
    const list = [{ id: store.take(file("a.jpg")) }];
    store.want(list, at(80));
    await settle();
    store.want(list, at(40));
    hear({ type: "error", id: list[0].id, key: jobs[0].key, message: "No." });
    await settle();
    expect(jobs).toHaveLength(2);
    finish(jobs[1]);
    expect(store.row(list[0].id)).toMatchObject({ status: "done", error: undefined });
  });

  it("can stop an image that is not in the line yet", async () => {
    const { store, jobs } = dock();
    const list = [{ id: store.take(file("a.jpg")) }, { id: store.take(file("b.jpg")) }, { id: store.take(file("c.jpg")) }];
    store.want(list.slice(0, 2), at(80));
    store.stop(list[0].id);
    await settle();
    expect(jobs.map(({ id }) => id)).toEqual([list[1].id]);
    expect(store.row(list[0].id).status).toBe("stopped");
    store.want(list, at(80));
    store.stopAll();
    await settle();
    expect(jobs).toHaveLength(1);
    expect(store.row(list[2].id).status).toBe("stopped");
  });

  it("ignores the answer to settings that no longer apply", async () => {
    const { store, jobs, finish } = dock();
    const list = [{ id: store.take(file("a.jpg")) }];
    store.want(list, at(80));
    await settle();
    store.want(list, at(40));
    finish(jobs[0]);
    expect(store.row(list[0].id).result).toBeNull();
  });

  it("marks old results instead of pressing again while live updates are off", async () => {
    const { store, jobs, finish } = dock();
    const old = { id: store.take(file("a.jpg")) };
    store.want([old], at(80), true);
    await settle();
    finish(jobs[0]);
    const fresh = { id: store.take(file("b.jpg")) };
    store.want([old, fresh], at(40), true);
    await settle();
    expect(jobs).toHaveLength(2);
    expect(store.row(old.id)).toMatchObject({ status: "done", stale: true });
    store.want([old, fresh], at(80), true);
    expect(store.row(old.id).stale).toBe(false);
    // A quality for this image alone was asked for by hand.
    store.want([{ ...old, own: { quality: 12 } }, fresh], at(80), true);
    await settle();
    expect(jobs.at(-1)?.settings.quality).toBe(12);
  });

  it("tries one image again with the settings that hold now", async () => {
    const { store, jobs, finish } = dock();
    const list = [{ id: store.take(file("a.jpg")) }, { id: store.take(file("b.jpg")) }];
    store.want(list, at(80), true);
    await settle();
    for (const job of [...jobs]) finish(job);
    store.want(list, at(40), true);
    store.retry(list[0].id);
    await settle();
    expect(jobs).toHaveLength(3);
    expect(jobs[2].settings.quality).toBe(40);
    finish(jobs[2]);
    expect(store.row(list[0].id)).toMatchObject({ status: "done", stale: false });
    expect(store.row(list[1].id)).toMatchObject({ status: "done", stale: true });
  });

  it("catches up with the settings after everything was stopped", async () => {
    const { store, jobs, finish, hear } = dock();
    const list = [{ id: store.take(file("a.jpg")) }, { id: store.take(file("b.jpg")) }];
    store.want(list, at(80));
    await settle();
    for (const job of [...jobs]) finish(job);
    store.want(list, at(40));
    await settle();
    finish(jobs[2]);
    hear({ type: "cancelled", id: list[1].id });
    expect(store.row(list[1].id)).toMatchObject({ status: "stopped", stale: true });
    store.catchUp(list, at(40));
    await settle();
    expect(jobs).toHaveLength(5);
    expect(jobs[4]).toMatchObject({ id: list[1].id, settings: { quality: 40 } });
    // What is up to date, or on the press already, is left alone.
    store.catchUp(list, at(40));
    await settle();
    expect(jobs).toHaveLength(5);
  });

  it("has every file and result when it opens again", async () => {
    const { store, jobs, finish } = dock();
    const list = [{ id: store.take(file("a.jpg")) }, { id: store.take(file("b.jpg")) }];
    store.want(list, at(80));
    await settle();
    const first = finish(jobs[0]);
    store.close();
    store.trim([list[0]]);
    expect(store.source(list[1].id)).toBeUndefined();
    store.want([list[0]], at(80));
    await settle();
    expect(store.row(list[0].id)).toMatchObject({ status: "done", stale: false, result: { output: first } });
    expect(jobs).toHaveLength(2);
    store.want([list[0]], at(30));
    await settle();
    expect(jobs).toHaveLength(3);
  });

  it("starts nothing again that was finished, failed or stopped when it closed", async () => {
    const { store, jobs, finish, hear } = dock();
    const list = ["old.jpg", "failed.jpg", "stopped.jpg", "busy.jpg"].map((name) => ({ id: store.take(file(name)) }));
    store.want(list, at(80), true);
    await settle();
    finish(jobs[0]);
    hear({ type: "error", id: list[1].id, key: jobs[1].key, message: "No." });
    hear({ type: "cancelled", id: list[2].id });
    hear({ type: "start", id: list[3].id, key: jobs[3].key });
    store.want(list, at(40), true);
    store.close();
    store.want(list, at(40), true);
    await settle();
    expect(list.map(({ id }) => store.row(id).status)).toEqual(["done", "failed", "stopped", "waiting"]);
    expect(store.row(list[0].id).stale).toBe(true);
    expect(store.row(list[1].id).error).toBe("No.");
    // Only the one that was cut short goes back on the press.
    expect(jobs.slice(4)).toMatchObject([{ id: list[3].id, settings: { quality: 40 } }]);
  });

  it("marks what was on the press while the settings changed", async () => {
    const { store, jobs, finish } = dock();
    const list = [{ id: store.take(file("a.jpg")) }];
    store.want(list, at(80), true);
    await settle();
    store.want(list, at(40), true);
    finish(jobs[0]);
    expect(store.row(list[0].id)).toMatchObject({ status: "done", stale: true });
  });

  it("does not start an image that left before the encoder was ready", async () => {
    const { store, jobs, cancelled } = dock();
    const list = [{ id: store.take(file("a.jpg")) }];
    store.want(list, at(80));
    store.want([], at(80));
    await settle();
    expect(jobs).toHaveLength(0);
    expect(cancelled).toEqual([list[0].id]);
  });

  it("leaves a stopped image alone until it is tried again", async () => {
    const { store, jobs, hear } = dock();
    const list = [{ id: store.take(file("a.jpg")) }];
    store.want(list, at(80));
    await settle();
    hear({ type: "start", id: list[0].id, key: jobs[0].key });
    hear({ type: "cancelled", id: list[0].id });
    store.want(list, at(80));
    await settle();
    expect(store.row(list[0].id).status).toBe("stopped");
    expect(jobs).toHaveLength(1);
    store.retry(list[0].id);
    await settle();
    expect(jobs).toHaveLength(2);
  });

  it("tells its watchers about news, and counts progress separately", async () => {
    const { store, jobs, hear } = dock();
    const list = [{ id: store.take(file("a.jpg")) }];
    let calls = 0;
    const stop = store.subscribe(() => (calls += 1));
    store.want(list, at(80));
    await settle();
    const rows = store.rows();
    calls = 0;
    hear({ type: "progress", id: jobs[0].id, key: jobs[0].key, progress: 0.4 });
    expect(calls).toBe(1);
    expect(store.rows()).toBe(rows);
    hear({ type: "error", id: jobs[0].id, key: jobs[0].key, message: "No." });
    expect(store.rows()).not.toBe(rows);
    expect(store.row(list[0].id)).toMatchObject({ status: "failed", error: "No." });
    stop();
  });
});
