<p align="center">
  <picture>
    <source media="(max-width: 600px)" srcset="./images/hero-phone.svg">
    <img alt="Black Swan: AI work that goes on when a provider stops, and is checked before it counts. The AI writer runs out of usage in the middle of a call, the AI reviewer takes over, and the backup model reviews the result. Four models work as one system, with 2,613 automated tests." src="./images/hero.svg" width="840">
  </picture>
</p>

<p align="center">
  <a href="https://yashk3105.github.io/black-swan/"><strong>Try it live</strong></a>
  &nbsp;·&nbsp;
  <a href="#the-problem-it-solves">The problem it solves</a>
  &nbsp;·&nbsp;
  <a href="#screenshots">Screenshots</a>
  &nbsp;·&nbsp;
  <a href="#hard-problems-and-how-i-solved-them">Hard problems</a>
  &nbsp;·&nbsp;
  <a href="#measured-facts">Measured facts</a>
</p>

**A multi-agent AI workflow and analytics platform that runs an AI writer, an AI reviewer, a backup model and a small local model as one system.**

Black Swan is a personal project by [@yashk3105](https://github.com/yashk3105). It queues AI work, sends each step to a suitable model, checks the output before accepting it, and shows what every agent did on a live dashboard.

**[Pull the plug](https://yashk3105.github.io/black-swan/):** switch off an AI model in the middle of a job, crash the worker or plant a wrong answer, and watch the work go on. It is a small simulation of the rules below, with made-up tasks.

**This is my personal project.** It isn't connected to, sponsored by or endorsed by any employer, past or present.

## The problem it solves

Companies want AI to take over repetitive work, but one model on its own isn't something to build a process on.

| What goes wrong | What it costs a business | What Black Swan does |
|---|---|---|
| A provider hits its limit or goes down | Work stops, often overnight | Another model takes over, or the job waits its turn and goes on by itself |
| The model is confident and wrong | Someone finds the mistake later, or a customer does | Code checks first, then a different model reviews. Unchecked output stays blocked |
| Every task goes to the most expensive model | The bill grows with every use | Code rules and a free local model can take small, routine steps. Its answers are checked before use |
| A job crashes halfway | Paid work is done and paid for again | Finished steps are saved and replayed |
| Nobody can see what the AI did | No way to explain a result or a cost | Every call is on record, with its model, tokens and outcome |

**Who it's for:** teams with steady, judgment-heavy work, such as reading documents, sorting requests or drafting text. I built it for my own use.

## Objective

Hand repetitive, judgment-heavy work to AI agents without trusting them blindly. Black Swan is built around three ideas:

- **Use the cheapest model that can do the job.** A free local model takes routine work; stronger hosted models check it and take what it can't do.
- **Never accept unchecked output.** Code checks come first, then an independent review by a different model. If no reviewer is available, the output stays blocked.
- **Keep running when a provider doesn't.** Usage limits, outages and crashes slow the work down but don't stop it or lose it.

Built with AI coding agents; I set the requirements, made the design decisions and reviewed the results.

The source code is private. This page covers the design and the engineering, and the live demo's code is in `docs`. **A walkthrough is available on request** through my [GitHub profile](https://github.com/yashk3105).

| Stack | |
|---|---|
| **AI** | Three hosted models from different providers, a small local model (9B), MCP |
| **Backend** | Python 3.11, FastAPI, PostgreSQL 16 |
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS |
| **Local inference** | llama.cpp |
| **Tests** | 2,613 across the backend, the local-model engine and the frontend |

## Screenshots

*All screenshots use made-up sample data and name the models by their jobs. The numbers in them are not results. Navigation and account labels are left out.*

### Agent activity

Three models work on one task. The AI writer drafts, the AI reviewer and the backup model review independently, and the draft is revised until every reviewer approves the final version.

![Agent council screen in dark mode: a draft by the AI writer, reviews by two other models with scores and issues, a revision, and final approval](images/council-session.png)

### Usage by model

Tokens, calls, cache hits and failures for each model. In this sample, the backup model runs out of usage for a few hours and the AI reviewer takes on more of the work.

![AI usage screen in dark mode: a card for each of four models above a stacked bar chart of tokens per hour](images/agent-usage.png)

### Local model progress

How the local model is doing: audited accuracy, how often it needs help, and where it still fails.

![Local model progress screen in light mode: six quality measures, weekly trend charts and ranked failure reasons](images/local-model-progress.png)

### Job queue

What is running, what is waiting, and how close the main model is to its usage limit.

![Background work screen in dark mode: queued jobs by lane and kind, next to usage limit meters](images/job-queue.png)

### Architecture map

A map of the whole system, read from the code and the live database. Clicking a part shows what it uses, its limits and its files.

![Architecture map in dark mode: boxes in six lanes, with the model router selected, its connections highlighted and its details in a side panel](images/architecture-map.png)

## Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/architecture-dark.svg">
  <img src="images/architecture-light.svg" alt="Architecture: the dashboard calls an API backed by PostgreSQL. A job runner claims jobs and sends them to a model router for an AI writer, an AI reviewer and a backup model, or to a small local model whose work an AI reviewer checks over MCP. Output passes validation gates and returns to PostgreSQL.">
</picture>

PostgreSQL is the single source of truth: the queue, the checkpoints and the metrics all live there. Orchestration is ordinary code, so turn order, routing and pass/fail decisions cost no tokens and can be unit tested.

## Hard problems and how I solved them

### 1. Keeping work moving when a model runs out of usage

Each model has its own limits, and they run out at different times.

- One gateway handles every call to the three hosted models. It tracks limits and reset times. Where the provider reports usage, calls stop at a set ceiling; otherwise the model is rested after it hits its limit.
- When a model is out, the call falls back to another one. The log records which model really did the work.
- Some steps must not fall back silently, such as an independent review. Those name their allowed models and wait if none is available.
- If every model is out, the job goes back in the queue until the next reset. That wait does not count as a failed attempt.

### 2. A job queue that survives crashes

Jobs can run for many minutes, on a machine that may sleep or restart.

- Workers claim jobs with `FOR UPDATE SKIP LOCKED`, so two workers never take the same row.
- Each running job holds a lease that a heartbeat extends. If the worker dies, the lease expires and the job is recovered.
- Final writes check the worker and attempt number, so a worker that lost its job cannot overwrite the new result.
- Failures retry with exponential backoff. Configuration and sign-in errors fail at once with a clear message.
- Multi-step agent sessions save a checkpoint after each step. A restart replays finished steps from the database instead of paying for them again.
- Separate lanes, with slots reserved for work I start by hand, keep long background jobs from blocking it.

### 3. Not trusting model output

A confident answer is not the same as a correct one.

- **Code checks first.** Schemas, required fields, limits and facts that can be looked up are checked without a model.
- **Then an independent review.** A model that did not write the output scores it against a rubric. Reviewers are not told which model wrote it.
- **The strictest reviewer decides.** The lowest score must clear the bar, no serious issue may be open, and each approval is tied to a hash of the exact final version.
- **Failures stay closed.** If no reviewer is available, the output stays blocked.

### 4. Getting useful work from a 9B local model

The small local model costs nothing per call, but it makes more mistakes and shares memory with everything else on the machine.

- **Memory limits.** One request at a time, an 8K context, a compressed KV cache and background priority. The model loads only when the machine is idle and unloads when I come back.
- **A verifier in code.** Every decision is checked for valid actions, parameters and IDs. The local model gets the exact defects and up to two retries, then the decision is escalated.
- **Review over MCP.** An AI reviewer checks escalations, failed outcomes and a random sample of approved decisions through a purpose-built MCP server.
- **Corrections become memory.** Reviews add short rules and examples that are retrieved for later decisions.
- **Prompt changes must earn their place.** A new prompt replays past reviewed decisions. It goes live only if it scores better with zero regressions.

The random sample matters most: it measures quality on the decisions nobody flagged.

**Update, December 19, 2026.** I paused this decision worker after an architecture review, which also found unfair grading in the local model's smaller reading tasks. Those tasks continue, under stricter rules:

- None of its answers is shown until another model confirms that exact answer.
- Its own answers and the ones from plain text rules are scored apart, so neither hides the other's mistakes.
- A fixed set of 40 documents, labeled by another model, is kept out of all prompt and rule changes.

### 5. Metrics that cost nothing to read

Model calls are logged to PostgreSQL, one row each, with tokens, latency, purpose and outcome. The dashboard's metrics are SQL over those rows, with no model calls, so it can refresh every minute for free.

### 6. Accessibility, in light and dark

- Colors are shared tokens. An automated test checks text contrast against WCAG AA in both themes.
- Charts can be read with the arrow keys. Dialogs manage focus, and status changes are announced to screen readers.
- Motion is reduced when the system asks for it.

### 7. Documentation that cannot go stale

Architecture diagrams are usually wrong within weeks.

- The map is built by reading the source code as text, without running it, and the live database schema.
- New screens, endpoints, jobs and tables appear by themselves, marked as auto-discovered. Optional notes add plain-language descriptions.
- A test adds a screen, an endpoint, a job and a table to a throwaway copy and checks that the map finds all of them.
- If the database is offline, the last known map stays up and says so.

### 8. Agents that report success when nothing happened

The worst failures were quiet ones: the system looked busy and healthy while making no progress.

- **A loop that looked like work.** The dashboard showed 449 failed local-model calls. They were the same 3 documents, again and again: the model ran out of answer space at 260 tokens, the cut-off answer failed validation, and the job came back to retry forever. Now a cut-off answer gets one retry with twice the space. If that is cut off too, the answer from plain code rules stands and the document moves on. Any other failure sets that document aside for 6 hours instead of blocking the queue. The backlog cleared overnight.
- **A coding agent that said SUCCESS and changed nothing.** I connect a second coding agent through a shared Google Sheet: one model plans, the other edits a working copy of the repository. Run unattended, the agent was refused every shell command, yet still reported success. I now check the repository itself, not the agent's word: a task counts as done only if files changed and were committed, and a refused task with no changes is reported as blocked. I would not switch off the agent's permission checks to make it pass.
- **Improvements that have to prove themselves.** A daily round lets one model propose a single change to the local model's instructions or answer limits. One model plans it; if its usage is out, another takes over. The change goes live only if it gets more answers right on the fixed 40-document test set and nothing more wrong. Ideas that would need new code are kept as notes for me, not applied.

## Measured facts

Tests and code size were counted on December 21, 2026. Response times are from December 18, 2026.

| What | Result | How |
|---|---|---|
| Backend tests | 2,281, all passing | Run with pytest |
| Local-model engine tests | 38, all passing | Run with pytest |
| Frontend tests | 294, all passing | Run with the Node.js test runner |
| Metrics API response time | 9 to 37 ms median | 8 read-only endpoints, 20 requests each after a first request |
| Slowest first request | 112 ms | The same 8 endpoints |
| Code size | About 37,000 lines of Python and 25,300 of TypeScript and CSS | Tracked application files, without tests |

Response times were measured on the machine that runs the platform, one request at a time, against its live database. They show page speed, not load capacity.

## Contact

For a walkthrough or questions, see my GitHub profile: [@yashk3105](https://github.com/yashk3105).
