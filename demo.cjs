'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createDemoState, runDemo } = require('./replay.js');

async function main() {
  const [file, ...extra] = process.argv.slice(2);
  if (extra.length || file === '--help') {
    console.log('Usage: node demo.cjs [demo-state.json]');
    process.exitCode = extra.length ? 2 : 0;
    return;
  }
  const statePath = path.resolve(file || '.automation-replay-demo.json');
  const lockPath = statePath + '.lock';
  const tempPath = statePath + '.' + randomUUID() + '.tmp';
  const lock = await fs.open(lockPath, 'wx').catch(error => {
    if (error.code === 'EEXIST') throw new Error('This demo state is locked. Wait for the other run or use a fresh state file.');
    throw error;
  });
  try {
    const source = await fs.readFile(statePath, 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    const state = source === null ? createDemoState() : JSON.parse(source);
    if (state?.version !== 1 || !Array.isArray(state.completed) || !Array.isArray(state.tasks) ||
        !Array.isArray(state.notifications) || !Number.isInteger(state.notificationAttempts) ||
        state.notificationAttempts < 0) {
      throw new Error('Invalid demo state. Choose a fresh state file.');
    }
    const result = await runDemo(state, async snapshot => {
      await fs.writeFile(tempPath, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      try {
        await fs.rename(tempPath, statePath);
      } catch (error) {
        await fs.unlink(tempPath);
        throw error;
      }
    });
    for (const { id, status, detail } of result.trace) {
      console.log(id + ' · ' + status + (detail ? ' · ' + detail : ''));
    }
    console.log('Tasks: ' + state.tasks.length + ' | Notifications: ' + state.notifications.length +
      ' | Notification attempts: ' + state.notificationAttempts);
    process.exitCode = result.ok ? 0 : 1;
  } finally {
    await lock.close();
    await fs.unlink(lockPath);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 2;
});
