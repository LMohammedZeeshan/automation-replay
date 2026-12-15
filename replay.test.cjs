'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { replay, createDemoState, runDemo } = require('./replay.js');

test('the demo retries the notification and keeps one task across saved runs', async () => {
  let state = createDemoState();
  let saved;
  const persist = snapshot => { saved = JSON.stringify(snapshot); };
  const first = await runDemo(state, persist);
  assert.equal(first.ok, false);
  assert.deepEqual(first.trace.map(step => step.status), ['completed', 'failed']);
  assert.equal(state.tasks.length, 1);
  assert.equal(state.notifications.length, 0);
  assert.equal(state.notificationAttempts, 1);
  const originalTask = state.tasks[0];

  state = JSON.parse(saved);
  const second = await runDemo(state, persist);
  assert.equal(second.ok, true);
  assert.deepEqual(second.trace.map(step => step.status), ['skipped', 'completed']);
  assert.deepEqual(state.tasks, [originalTask]);
  assert.equal(state.notifications.length, 1);
  assert.equal(state.notificationAttempts, 2);

  state = JSON.parse(saved);
  const third = await runDemo(state, persist);
  assert.deepEqual(third.trace.map(step => step.status), ['skipped', 'skipped']);
  assert.equal(state.tasks.length, 1);
  assert.equal(state.notifications.length, 1);
  assert.equal(state.notificationAttempts, 2);
});

test('a failed checkpoint retries the handler with the same idempotency key', async () => {
  const effects = new Set();
  const keys = [];
  const completed = new Set();
  const workflow = {
    workflowId: 'intake',
    event: { id: 'event-1' },
    steps: [{ id: 'create', run({ key }) { keys.push(key); effects.add(key); } }],
    completed,
    saveCheckpoint() { throw new Error('temporary storage error'); },
  };
  const first = await replay(workflow);
  assert.equal(first.ok, false);
  assert.match(first.trace[0].detail, /Saving checkpoint failed/);
  assert.equal(completed.size, 0);
  const second = await replay({ ...workflow, saveCheckpoint() {} });
  assert.equal(second.ok, true);
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
  assert.equal(effects.size, 1);
  assert.equal(completed.size, 1);
});

test('a failed step stops later steps, and distinct events have separate checkpoints', async () => {
  const completed = new Set();
  const workflow = {
    workflowId: 'intake',
    event: { id: 'event-1' },
    steps: [
      { id: 'save', run() {} },
      { id: 'notify', run() { throw new Error('temporary outage'); } },
      { id: 'archive', run() { assert.fail('Must stop after the failure'); } },
    ],
    completed,
    saveCheckpoint() {},
  };
  const first = await replay(workflow);
  assert.deepEqual(first.trace.map(step => step.id), ['save', 'notify']);
  const second = await replay({ ...workflow, event: { id: 'event-2' }, steps: [workflow.steps[0]] });
  assert.equal(second.trace[0].status, 'completed');
  assert.equal(completed.size, 2);
});

test('invalid step IDs fail before a handler runs', async () => {
  const step = { id: 'same', run() { assert.fail('Invalid workflow must not run'); } };
  await assert.rejects(replay({
    workflowId: 'intake', event: { id: 'event-1' }, steps: [step, step],
    completed: new Set(), saveCheckpoint() {},
  }), /unique IDs/);
});

test('validates an empty slot before running any workflow step', async () => {
  let runs = 0;
  const steps = [{ id: 'first', run() { runs++; } }];
  steps.length = 2;
  await assert.rejects(replay({
    workflowId: 'intake',
    event: { id: 'event-1' },
    steps,
    completed: new Set(),
    saveCheckpoint() {},
  }), /Provide steps with unique IDs and run functions/);
  assert.equal(runs, 0);
});
