

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import pool, { ensureSchema } from '../src/db.js';

let server;
let baseUrl;

before(async () => {
  // Verify that PostgreSQL is reachable
  await pool.query('SELECT 1');

  // Create database table if it doesn't exist
  await ensureSchema();

  // Start the Express app on an available port
  server = app.listen(0);

  await new Promise((resolve) => server.once('listening', resolve));

  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  await pool.end();
});

test('Task API supports creating, reading, updating and deleting a task', async () => {
  const uniqueTitle = `CI Test Task ${Date.now()}`;
  let taskId;

  try {
    // POST: Create a task
    const createResponse = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: uniqueTitle })
    });

    assert.equal(createResponse.status, 201);

    const createdTask = await createResponse.json();
    taskId = createdTask.id;

    assert.equal(createdTask.title, uniqueTitle);
    assert.equal(createdTask.done, false);

    // GET: Read the created task
    const getResponse = await fetch(`${baseUrl}/api/tasks`);
    assert.equal(getResponse.status, 200);

    const tasks = await getResponse.json();
    assert.ok(tasks.some((task) => task.id === taskId));

    // PUT: Update the task
    const updateResponse = await fetch(`${baseUrl}/api/tasks/${taskId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ done: true })
    });

    assert.equal(updateResponse.status, 200);

    const updatedTask = await updateResponse.json();
    assert.equal(updatedTask.done, true);

    // DELETE: Delete the task
    const deleteResponse = await fetch(`${baseUrl}/api/tasks/${taskId}`, {
      method: 'DELETE'
    });

    assert.equal(deleteResponse.status, 204);
    taskId = undefined;
  } finally {
    // Clean up only the task created by this test
    if (taskId !== undefined) {
      await pool.query('DELETE FROM tasks WHERE id = $1', [taskId]);
    }
  }
});
