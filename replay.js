(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AutomationReplay = factory();
})(globalThis, () => {
  'use strict';

  function validId(value) {
    return typeof value === 'string' && value.trim().length > 0;
  }

  async function replay({ workflowId, event, steps, completed, saveCheckpoint }) {
    if (!validId(workflowId) || !validId(event?.id)) {
      throw new TypeError('Set a stable workflow ID and event ID.');
    }
    if (!Array.isArray(steps) || steps.length === 0 ||
        Array.from(steps).some(step => !validId(step?.id) || typeof step.run !== 'function') ||
        new Set(steps.map(step => step.id)).size !== steps.length) {
      throw new TypeError('Provide steps with unique IDs and run functions.');
    }
    if (!(completed instanceof Set) || typeof saveCheckpoint !== 'function') {
      throw new TypeError('Provide a checkpoint set and a saveCheckpoint function.');
    }

    const trace = [];
    for (const { id, run } of steps) {
      const key = JSON.stringify([workflowId, event.id, id]);
      if (completed.has(key)) {
        trace.push({ id, status: 'skipped', detail: 'Already completed' });
        continue;
      }
      let stage = 'handler';
      try {
        await run({ event, key });
        stage = 'checkpoint';
        await saveCheckpoint(key);
        completed.add(key);
        trace.push({ id, status: 'completed' });
      } catch (error) {
        trace.push({ id, status: 'failed', detail: (stage === 'checkpoint' ? 'Saving checkpoint failed. ' : '') +
          (error instanceof Error ? error.message : String(error)) });
        return { ok: false, trace };
      }
    }
    return { ok: true, trace };
  }

  const sampleEvent = Object.freeze({ id: 'form-1042', type: 'form.submitted', name: 'Sam Rivera' });

  function createDemoState() {
    return { version: 1, completed: [], tasks: [], notifications: [], notificationAttempts: 0 };
  }

  async function runDemo(state, persist = () => {}) {
    const result = await replay({
      workflowId: 'intake',
      event: sampleEvent,
      completed: new Set(state.completed),
      async saveCheckpoint(key) {
        const completed = [...state.completed, key];
        await persist({ ...state, completed });
        state.completed = completed;
      },
      steps: [
        {
          id: 'Create task',
          run({ event, key }) {
            if (!state.tasks.some(task => task.key === key)) {
              state.tasks.push({ key, title: 'Review submission from ' + event.name });
            }
          },
        },
        {
          id: 'Send notification',
          run({ key }) {
            if (state.notifications.some(notification => notification.key === key)) return;
            state.notificationAttempts++;
            if (state.notificationAttempts === 1) throw new Error('Simulated notification service unavailable.');
            state.notifications.push({ key });
          },
        },
      ],
    });
    await persist(state);
    return result;
  }

  return { replay, sampleEvent, createDemoState, runDemo };
});
