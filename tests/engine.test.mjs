import assert from "node:assert/strict"; import test from "node:test";
import { MODELS, crash, headline, sabotage, start, tick, toggle, unchecked, unsupported } from "../docs/engine.js"; import tasks from "../docs/tasks.js";

const run = (s, most = 3000) => { while (s.status !== "done" && most--) tick(s); return s; };
/** What must hold at every moment, whatever a visitor does. */
function holds(s) {
  s.saved.forEach((one, i) => {
    assert.equal(one.step, i); assert.notEqual(one.writer, one.reviewer); assert.equal(one.text, tasks[i].good);
    const review = s.marks.findLast((m) => m.step === i && m.kind === "review"), draft = s.marks.findLast((m) => m.step === i && m.kind === "write");
    assert.equal(review.end, "ok"); assert.equal(review.model, one.reviewer); assert.equal(draft.model, one.writer); assert.ok(draft.to <= review.from);
  });
  assert.equal(unchecked(s), 0);
  if (s.call) assert.ok(s.up[s.call.model] && s.status === "running");
  for (const mark of s.marks) for (const off of s.off) if (off.model === mark.model) assert.ok(mark.from >= (off.to ?? Infinity) || (mark.to ?? Infinity) <= off.from, "a model worked while it was off");
}

test("the check in code finds the invented numbers and nothing else", () => {
  for (const task of tasks) { assert.deepEqual(unsupported(task.good, task), []); assert.deepEqual(unsupported(task.misread, task), []); assert.equal(unsupported(task.number, task).length, 1, task.from); }
});
test("without trouble: twelve calls, the writer writes and the reviewer reviews", () => {
  const s = run(start(tasks)); holds(s);
  assert.equal(s.count.calls, 12); assert.ok(s.saved.every((one) => one.writer === "writer" && one.reviewer === "reviewer"));
});
test("a model that goes out in the middle of a call is replaced", () => {
  const s = start(tasks); tick(s); tick(s); toggle(s, "writer"); run(s); holds(s);
  assert.equal(s.marks[0].end, "cut"); assert.equal(s.saved[0].writer, "reviewer"); assert.equal(s.saved[0].reviewer, "backup");
});
test("the last model may write, but its reply stays blocked until someone else can review", () => {
  const s = start(tasks); toggle(s, "reviewer"); toggle(s, "backup"); for (let i = 0; i < 200; i++) tick(s);
  assert.equal(s.saved.length, 0); assert.equal(s.status, "waiting"); assert.match(headline(s).text, /blocked/); assert.equal(s.count.calls, 1);
  toggle(s, "backup"); run(s); holds(s); assert.equal(s.saved[0].reviewer, "backup"); assert.equal(s.count.calls, 12);
});
test("with every model out the job waits and then goes on", () => {
  const s = start(tasks); MODELS.forEach((m) => toggle(s, m)); for (let i = 0; i < 50; i++) tick(s);
  assert.equal(s.status, "waiting"); assert.equal(s.count.waits, 1); assert.equal(s.count.calls, 0); toggle(s, "backup"); toggle(s, "writer"); run(s); holds(s);
});
test("both kinds of wrong answer are caught, by the right check", () => {
  const a = run(sabotage(start(tasks), "number")); holds(a); assert.equal(a.count.code, 1); assert.equal(a.count.reviewer, 0); assert.equal(a.count.calls, 13);
  const b = run(sabotage(start(tasks), "misread")); holds(b); assert.equal(b.count.reviewer, 1); assert.equal(b.count.code, 0); assert.equal(b.count.calls, 14);
});
test("the count of unchecked replies is a real count", () => {
  const s = run(start(tasks)); s.saved[2].writer = s.saved[2].reviewer; assert.equal(unchecked(s), 1);
});
test("a crash loses only the call in progress", () => {
  const s = start(tasks); while (s.saved.length < 3) tick(s); while (s.phase !== "review" || !s.call) tick(s);
  const draft = s.draft; crash(s); assert.equal(s.saved.length, 3); while (!s.call) tick(s);
  assert.equal(s.draft, draft); assert.equal(s.phase, "review"); run(s); holds(s); assert.equal(s.count.calls, 13);
});
test("20,000 random runs: nothing unchecked ever gets out, and every job can finish", () => {
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 20000; i++) {
    const s = start(tasks), trouble = rnd() * 0.3;
    for (let n = 0; n < 150; n++) {
      if (rnd() < trouble) { const r = rnd(); if (r < 0.7) toggle(s, MODELS[Math.floor(rnd() * 3)]); else if (r < 0.8) crash(s); else sabotage(s, r < 0.9 ? "number" : "misread"); }
      tick(s); if (n % 15 === 0) holds(s);
    }
    MODELS.filter((m) => !s.up[m]).forEach((m) => toggle(s, m)); run(s); holds(s); assert.equal(s.saved.length, 6);
  }
});
