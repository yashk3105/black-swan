// The rules of Black Swan's gateway, queue and review, as a small simulation. No model is called.
// One tick is one short beat. Everything that happens is a consequence of these rules, nothing is a fixed film.

export const MODELS = ["writer", "reviewer", "backup"];
export const NAMES = { writer: "AI writer", reviewer: "AI reviewer", backup: "Backup model" };
export const the = (m) => `the ${m === "backup" ? "backup model" : NAMES[m]}`, The = (m) => `T${the(m).slice(1)}`;
const WRITERS = ["writer", "reviewer", "backup"]; // who writes, in this order, if it is available
const REVIEWERS = ["reviewer", "backup", "writer"]; // who reviews, but never the one who wrote it
const WRITE = 5, CHECK = 1, REVIEW = 4, LEASE = 5;

const amounts = (text) => (text.match(/\$?\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/[$,]/g, ""));
/** The check in code: numbers in the reply that stand neither in the message nor in the shop's records. */
export const unsupported = (reply, task) => { const known = new Set(amounts(`${task.ask} ${task.record}`)); return amounts(reply).filter((n) => !known.has(n)); };

export function start(tasks) {
  return {
    tasks, t: 0, step: 0, phase: "write", status: "running", up: { writer: true, reviewer: true, backup: true }, off: [],
    call: null, draft: null, fix: null, trouble: null, standin: {}, idle: 0, saved: [], marks: [], checks: [], crashes: [], events: [], lease: 0,
    count: { calls: 0, switched: 0, code: 0, reviewer: 0, waits: 0, crashes: 0, cut: 0 },
  };
}
const say = (s, kind, text) => { s.events.push({ t: s.t, kind, text }); };
const who = (s) => (s.phase === "write" ? WRITERS : REVIEWERS.filter((m) => m !== s.draft.writer));

function begin(s) {
  const order = who(s), model = order.find((m) => s.up[m]);
  if (!model) {
    if (s.status !== "waiting") {
      s.status = "waiting"; s.count.waits++;
      say(s, "wait", s.phase === "write" ? "No model is available. The job waits in the queue. That doesn't count as a failed attempt."
        : `${The(s.draft.writer)} wrote this reply, so it can't review it. Nobody else is available: the reply stays blocked.`);
    }
    return;
  }
  if (s.status === "waiting") { s.status = "running"; say(s, "go", `${The(model)} is available. The job goes on where it stopped.`); }
  if (model === order[0]) s.standin[s.phase] = null;
  else { s.count.switched++; if (s.standin[s.phase] !== model) say(s, "switch", `${The(order[0])} is out. ${The(model)} ${s.phase === "write" ? "writes" : "reviews"} instead.`); s.standin[s.phase] = model; }
  s.count.calls++;
  s.call = { model, left: s.phase === "write" ? WRITE : REVIEW };
  s.marks.push({ model, kind: s.phase, step: s.step, from: s.t, to: null, end: null });
}
const close = (s, end) => { const mark = s.marks.at(-1); mark.to = s.t; mark.end = end; s.call = null; };

function written(s) {
  const task = s.tasks[s.step], kind = s.fix ? "good" : s.trouble ?? "good";
  if (!s.fix) s.trouble = null;
  s.draft = { writer: s.call.model, kind, text: task[kind] };
  close(s, "ok"); s.phase = "check"; s.wait = CHECK;
}
function checked(s) {
  const bad = unsupported(s.draft.text, s.tasks[s.step]);
  s.checks.push({ t: s.t, ok: !bad.length, model: s.draft.writer });
  if (!bad.length) { s.phase = "review"; return; }
  s.count.code++; s.fix = `The number ${bad.join(", ")} is neither in the message nor in the records.`;
  say(s, "caught", `Caught by code: ${s.fix} It goes back, and no reviewer had to be paid.`);
  s.phase = "write"; s.draft = { ...s.draft, refused: true };
}
function reviewed(s) {
  const reviewer = s.call.model, task = s.tasks[s.step];
  if (s.draft.kind === "misread") {
    close(s, "bad"); s.count.reviewer++; s.fix = task.objection;
    say(s, "caught", `Caught by ${the(reviewer)}: ${task.objection} It goes back.`);
    s.phase = "write"; s.draft = { ...s.draft, refused: true };
    return;
  }
  close(s, "ok");
  s.saved.push({ step: s.step, t: s.t, writer: s.draft.writer, reviewer, text: s.draft.text, fixed: !!s.fix });
  say(s, "saved", `Reply ${s.step + 1} is saved. ${The(s.draft.writer)} wrote it, ${the(reviewer)} approved it.`);
  s.step++; s.phase = "write"; s.draft = s.fix = null;
  if (s.step === s.tasks.length) { s.status = "done"; say(s, "done", "All replies are ready. Each was approved by a model that didn't write it."); }
}

/** One beat. */
export function tick(s) {
  if (s.status === "done") return s;
  s.idle = s.status === "waiting" ? s.idle + 1 : 0;
  if (s.idle <= 8) s.t++; // a long wait doesn't push the picture out of sight
  if (s.status === "crashed") {
    if (--s.lease > 0) return s;
    s.status = "running";
    const kept = s.saved.length ? `${s.saved.length} saved ${s.saved.length === 1 ? "reply is" : "replies are"} read back, not paid for again.` : "";
    say(s, "go", `A new worker picks the job up. ${kept}`.trim());
  }
  if (s.phase === "check") { if (--s.wait <= 0) checked(s); return s; }
  if (!s.call) { begin(s); return s; }
  if (--s.call.left > 0) return s;
  if (s.phase === "write") written(s); else reviewed(s);
  return s;
}

/** A model runs out of usage, or is back. A call that was running on it is cut off and starts again elsewhere. */
export function toggle(s, model) {
  s.up[model] = !s.up[model];
  if (s.up[model]) { s.off.findLast((one) => one.model === model).to = s.t; say(s, "on", `${The(model)} is back.`); return s; }
  s.off.push({ model, from: s.t, to: null });
  if (s.call?.model === model) { s.count.cut++; say(s, "cut", `${The(model)} hit its limit in the middle of a call.`); close(s, "cut"); } else say(s, "cut", `${The(model)} hit its limit.`);
  return s;
}

/** The program that runs the job dies. Whatever is saved stays. Only the call in progress is lost. */
export function crash(s) {
  if (s.status === "done" || s.status === "crashed") return s;
  if (s.call) { s.count.cut++; close(s, "cut"); }
  s.crashes.push(s.t); s.count.crashes++; s.status = "crashed"; s.lease = LEASE;
  say(s, "cut", "The worker crashed. Its lease on the job runs out in a moment.");
  return s;
}

/** The next answer will be wrong: "number" invents an amount, "misread" misunderstands the customer. */
export function sabotage(s, kind) { if (s.status !== "done") s.trouble = kind; return s; }

/** Replies that got out without the approval of another model. The rules above keep this at zero. */
export const unchecked = (s) => s.saved.filter((one) => !s.marks.some((m) => m.step === one.step && m.kind === "review" && m.end === "ok" && m.model !== one.writer)).length;

/** The headline: what is going on right now. */
export function headline(s) {
  const n = `Reply ${Math.min(s.step + 1, s.tasks.length)} of ${s.tasks.length}`;
  if (s.status === "done") return { mood: "good", text: `All ${s.tasks.length} replies are ready, and none went out unchecked.` };
  if (s.status === "crashed") return { mood: "bad", text: "The worker crashed. The saved replies are safe." };
  if (s.status === "waiting") return { mood: "wait", text: s.phase === "review" ? `${n} is blocked until another model can review it.` : `${n} waits. No model is available.` };
  if (s.phase === "check") return { mood: "", text: `${n}: code checks every number.` };
  const does = s.phase === "write" ? (s.fix ? "corrects it" : "drafts it") : "reviews it";
  if (!s.call) return { mood: "", text: `${n}: looking for a model.` };
  return { mood: "", text: `${n}: ${the(s.call.model)} ${does}.` };
}
