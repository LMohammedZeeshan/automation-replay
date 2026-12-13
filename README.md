# Automation Replay

Resume a failed webhook workflow without repeating steps that already completed. The runner records successful steps and gives handlers a stable idempotency key when an action needs to be retried.

## Five-minute demo

Open the [live demo](https://lmohammedzeeshan.github.io/automation-replay/). It uses one sample form submission and simulates the task and notification services locally.

1. Click **Run sample**. The first step creates one task. The notification fails and the workflow stops.
2. Click **Replay event**. The runner skips task creation and retries the notification. The totals show **1 task**, **1 notification**, and **2 notification attempts**.
3. Click **Replay event** again. Both steps are skipped and all three totals stay the same.

### Run in a terminal

Use Node.js 20 or newer. Run the same command twice in the repo folder. The first invocation exits with code 1 to represent the simulated failure. The next invocation returns code 0 and shows the same single task.

```sh
node demo.cjs
node demo.cjs
node --test replay.test.cjs
```

The CLI resumes from `.automation-replay-demo.json` in the current directory. To start fresh, pass a new filename, such as `node demo.cjs another-demo.json`.

## Use the runner

Import `replay` from [replay.js](replay.js). Supply a stable workflow ID, the original event with its ID, ordered steps with stable IDs, a `Set` of completed checkpoints, and a `saveCheckpoint(key)` function. Each step's `run({ event, key })` receives the same key for the same workflow, event, and step. The runner stops at the first failure and returns a trace of completed, failed, and skipped steps.

For a real integration, load the completed checkpoints from durable storage and serialize runs for the same workflow and event. Use the provided key with idempotent external operations. A provider may accept an action before its checkpoint is saved, so the handler must be safe to retry in that window. Keep workflow and step IDs stable across a replay.

MIT licensed. Report a reproducible issue with the smallest event and run trace you can share.
