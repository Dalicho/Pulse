import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bucketize, computeBests, detectPRs, epley1RM, fromKg, sessionSummaries,
  startOfWeek, toKg, volume, averageDurationMinutes, pctChange,
} from "./calc";

const set = (weight_kg: number, reps: number, completed = true) => ({ weight_kg, reps, completed });

test("volume counts only completed sets and equals weight × reps × sets", () => {
  assert.equal(volume([set(100, 5), set(100, 5), set(100, 5)]), 100 * 5 * 3);
  assert.equal(volume([set(100, 5), set(100, 5, false)]), 500);
  assert.equal(volume([]), 0);
});

test("Epley 1RM", () => {
  assert.equal(epley1RM(100, 1), 100);
  assert.equal(epley1RM(100, 10), 100 * (1 + 10 / 30));
  assert.equal(epley1RM(0, 10), 0);
  assert.equal(epley1RM(100, 0), 0);
});

test("unit conversion round-trips", () => {
  assert.ok(Math.abs(fromKg(toKg(225, "lb"), "lb") - 225) < 1e-9);
  assert.ok(Math.abs(toKg(100, "lb") - 45.359237) < 1e-9);
  assert.equal(toKg(80, "kg"), 80);
});

test("PR detection distinguishes the three record kinds", () => {
  const prior = computeBests([set(100, 5), set(80, 8)]);
  assert.deepEqual(detectPRs({ weight_kg: 105, reps: 1 }, prior), ["max_weight"]);
  assert.deepEqual(detectPRs({ weight_kg: 100, reps: 6 }, prior), ["e1rm", "max_reps_at_weight"]);
  assert.deepEqual(detectPRs({ weight_kg: 80, reps: 9 }, prior), ["max_reps_at_weight"]);
  assert.deepEqual(detectPRs({ weight_kg: 100, reps: 5 }, prior), []);
  // the first set ever logged is a baseline, not a record
  assert.deepEqual(detectPRs({ weight_kg: 100, reps: 5 }, computeBests([])), []);
  // first time at a lighter weight is not a reps record
  assert.deepEqual(detectPRs({ weight_kg: 60, reps: 5 }, prior), []);
});

test("incomplete sets never count toward bests", () => {
  const b = computeBests([set(200, 5, false), set(100, 5)]);
  assert.equal(b.maxWeight, 100);
});

test("startOfWeek is Monday", () => {
  const sunday = new Date(2026, 10, 15, 22, 0); // Sun 15 Nov 2026
  const s = startOfWeek(sunday);
  assert.equal(s.getDay(), 1);
  assert.equal(s.getDate(), 9);
});

test("bucketize groups by week, skips unfinished, keeps empty weeks", () => {
  const now = new Date(2026, 10, 11, 12); // Wed 11 Nov 2026
  const iso = (d: Date) => d.toISOString();
  const ws = [
    { id: "a", started_at: iso(new Date(2026, 10, 9, 18)), finished_at: iso(new Date(2026, 10, 9, 19)) },
    { id: "b", started_at: iso(new Date(2026, 10, 10, 18)), finished_at: iso(new Date(2026, 10, 10, 19)) },
    { id: "c", started_at: iso(new Date(2026, 9, 27, 18)), finished_at: iso(new Date(2026, 9, 27, 19)) },
    { id: "d", started_at: iso(new Date(2026, 10, 11, 8)), finished_at: null },
  ];
  const sets = new Map([
    ["a", [set(100, 5), set(100, 5)]],
    ["b", [set(50, 10)]],
    ["c", [set(60, 10)]],
    ["d", [set(999, 10)]],
  ]);
  const b = bucketize(ws, sets, "week", 3, now);
  assert.equal(b.length, 3);
  assert.deepEqual(b.map((x) => x.workouts), [1, 0, 2]);
  assert.deepEqual(b.map((x) => x.volume), [600, 0, 1500]);
  assert.deepEqual(b.map((x) => x.sets), [1, 0, 3]);
});

test("session summaries are per workout, oldest first", () => {
  const dates = new Map([["w1", "2026-11-01T10:00:00Z"], ["w2", "2026-11-08T10:00:00Z"]]);
  const s = sessionSummaries(
    [
      { workout_id: "w2", ...set(105, 5) },
      { workout_id: "w1", ...set(100, 5) },
      { workout_id: "w1", ...set(100, 6) },
      { workout_id: "w1", ...set(120, 3, false) },
    ],
    dates,
  );
  assert.equal(s.length, 2);
  assert.equal(s[0].workoutId, "w1");
  assert.equal(s[0].topWeight, 100);
  assert.equal(s[0].topReps, 6);
  assert.equal(s[0].volume, 1100);
  assert.equal(s[0].sets, 2);
  assert.equal(s[1].topWeight, 105);
});

test("average duration and pct change", () => {
  const avg = averageDurationMinutes([
    { started_at: "2026-11-01T10:00:00Z", finished_at: "2026-11-01T11:00:00Z" },
    { started_at: "2026-11-02T10:00:00Z", finished_at: "2026-11-02T10:30:00Z" },
    { started_at: "2026-11-03T10:00:00Z", finished_at: null },
  ]);
  assert.equal(avg, 45);
  assert.equal(pctChange(110, 100), 10);
  assert.equal(pctChange(110, 0), null);
});
