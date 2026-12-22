import { describe, expect, it } from "vitest";
import type { PoolEvent, PoolJob } from "../image/pool";
import { DEFAULT_SETTINGS } from "../image/settings";
import type { ProcessOutput, Settings } from "../image/types";
import { DockStore } from "./store";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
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
    hear({ type: "error", id: list[1].id, message: "No." });
    hear({ type: "cancelled", id: list[2].id });
    hear({ type: "start", id: list[3].id });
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
    hear({ type: "start", id: list[0].id });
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
    hear({ type: "progress", id: jobs[0].id, progress: 0.4 });
    expect(calls).toBe(1);
    expect(store.rows()).toBe(rows);
    hear({ type: "error", id: jobs[0].id, message: "No." });
    expect(store.rows()).not.toBe(rows);
    expect(store.row(list[0].id)).toMatchObject({ status: "failed", error: "No." });
    stop();
  });
});
