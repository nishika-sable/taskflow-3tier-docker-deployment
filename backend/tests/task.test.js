
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import app, { createApp } from '../src/app.js';
import pool, {
  ensureSchema,
  connectWithRetry,
  checkDbHealth
} from '../src/db.js';
import { createTasksRouter } from '../src/routes/tasks.js';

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

function createTestServer(query) {
  const testApp = express();

  testApp.use(express.json());
  testApp.use('/api/tasks', createTasksRouter(query));

  return testApp.listen(0);
}

async function withTestServer(query, callback) {
  const testServer = createTestServer(query);

  await new Promise((resolve) => testServer.once('listening', resolve));

  const address = testServer.address();
  const testUrl = `http://127.0.0.1:${address.port}`;

  try {
    await callback(testUrl);
  } finally {
    await new Promise((resolve, reject) => {
      testServer.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
}

// 1. Successful database connection and health check
test('Database connection and health check succeed', async () => {
  await assert.doesNotReject(async () => {
    await connectWithRetry({ retries: 1 });
    await checkDbHealth();
  });
});

// 2. Retry after temporary connection failure
test('Database connection retries after a temporary failure', async () => {
  let attempts = 0;

  await connectWithRetry({
    retries: 2,
    initialDelayMs: 1,
    connect: async () => {
      attempts++;

      if (attempts === 1) {
        throw new Error('Temporary connection failure');
      }

      return {
        release: () => {}
      };
    }
  });

  assert.equal(attempts, 2);
});

// 3. Failure after all retry attempts
test('Database connection throws after all retries fail', async () => {
  let attempts = 0;

  await assert.rejects(
    connectWithRetry({
      retries: 2,
      initialDelayMs: 1,
      connect: async () => {
        attempts++;
        throw new Error('Connection failed');
      }
    }),
    {
      message: '[db] Could not connect to Postgres after 2 attempts'
    }
  );

  assert.equal(attempts, 2);
});

// 4. PostgreSQL idle client error handler
test('Database pool handles idle client errors', () => {
  assert.doesNotThrow(() => {
    pool.emit('error', new Error('Simulated idle client error'));
  });
});

// 5. Successful health endpoint
test('Health endpoint returns database status', async () => {
  const response = await fetch(`${baseUrl}/health`);

  assert.equal(response.status, 200);

  assert.deepEqual(await response.json(), {
    status: 'ok',
    db: 'connected'
  });
});

// 6. Database unavailable health endpoint
test('Health endpoint returns 503 when database is unavailable', async () => {
  const testApp = createApp(async () => {
    throw new Error('Simulated database unavailable');
  });

  const testServer = testApp.listen(0);

  await new Promise((resolve) => testServer.once('listening', resolve));

  try {
    const address = testServer.address();
    const url = `http://127.0.0.1:${address.port}/health`;

    const response = await fetch(url);

    assert.equal(response.status, 503);

    assert.deepEqual(await response.json(), {
      status: 'unhealthy',
      db: 'unreachable',
      error: 'Database unavailable'
    });
  } finally {
    await new Promise((resolve, reject) => {
      testServer.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
});

// 7. 404 fallback
test('Unknown routes return 404', async () => {
  const response = await fetch(`${baseUrl}/unknown-route`);

  assert.equal(response.status, 404);

  assert.deepEqual(await response.json(), {
    error: 'Not found'
  });
});

// 8. Central error handler
test('Malformed JSON returns 500', async () => {
  const response = await fetch(`${baseUrl}/api/tasks`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: '{invalid json'
  });

  assert.equal(response.status, 500);

  assert.deepEqual(await response.json(), {
    error: 'Internal server error'
  });
});

// 9. Task CRUD API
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

    // GET: Read tasks
    const getResponse = await fetch(`${baseUrl}/api/tasks`);

    assert.equal(getResponse.status, 200);

    const tasks = await getResponse.json();
    assert.ok(tasks.some((task) => task.id === taskId));

    // PUT: Update task
    const updateResponse = await fetch(`${baseUrl}/api/tasks/${taskId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ done: true })
    });

    assert.equal(updateResponse.status, 200);

    const updatedTask = await updateResponse.json();
    assert.equal(updatedTask.done, true);

    // DELETE: Delete task
    const deleteResponse = await fetch(`${baseUrl}/api/tasks/${taskId}`, {
      method: 'DELETE'
    });

    assert.equal(deleteResponse.status, 204);
    taskId = undefined;
  } finally {
    if (taskId !== undefined) {
      await pool.query('DELETE FROM tasks WHERE id = $1', [taskId]);
    }
  }
});

// 10. GET database error
test('GET tasks returns 500 when database query fails', async () => {
  await withTestServer(async () => {
    throw new Error('Simulated database error');
  }, async (url) => {
    const response = await fetch(`${url}/api/tasks`);

    assert.equal(response.status, 500);

    assert.deepEqual(await response.json(), {
      error: 'Failed to fetch tasks'
    });
  });
});

// 11. POST missing title
test('POST rejects a missing title', async () => {
  await withTestServer(async () => {
    throw new Error('Query should not run');
  }, async (url) => {
    const response = await fetch(`${url}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    assert.equal(response.status, 400);

    assert.deepEqual(await response.json(), {
      error: 'title is required'
    });
  });
});

// 12. POST empty title
test('POST rejects an empty title', async () => {
  await withTestServer(async () => {
    throw new Error('Query should not run');
  }, async (url) => {
    const response = await fetch(`${url}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '   ' })
    });

    assert.equal(response.status, 400);

    assert.deepEqual(await response.json(), {
      error: 'title is required'
    });
  });
});

// 13. POST database error
test('POST returns 500 when database query fails', async () => {
  await withTestServer(async () => {
    throw new Error('Simulated database error');
  }, async (url) => {
    const response = await fetch(`${url}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Test task' })
    });

    assert.equal(response.status, 500);

    assert.deepEqual(await response.json(), {
      error: 'Failed to create task'
    });
  });
});

// 14. PUT validation
test('PUT rejects an empty update', async () => {
  await withTestServer(async () => {
    throw new Error('Query should not run');
  }, async (url) => {
    const response = await fetch(`${url}/api/tasks/999999`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    assert.equal(response.status, 400);

    assert.deepEqual(await response.json(), {
      error: 'Provide title and/or done to update'
    });
  });
});

// 15. PUT not found
test('PUT returns 404 when task does not exist', async () => {
  await withTestServer(async () => ({ rows: [] }), async (url) => {
    const response = await fetch(`${url}/api/tasks/999999`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ done: true })
    });

    assert.equal(response.status, 404);

    assert.deepEqual(await response.json(), {
      error: 'Task not found'
    });
  });
});

// 16. PUT database error
test('PUT returns 500 when database query fails', async () => {
  await withTestServer(async () => {
    throw new Error('Simulated database error');
  }, async (url) => {
    const response = await fetch(`${url}/api/tasks/999999`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ done: true })
    });

    assert.equal(response.status, 500);

    assert.deepEqual(await response.json(), {
      error: 'Failed to update task'
    });
  });
});

// 17. DELETE not found
test('DELETE returns 404 when task does not exist', async () => {
  await withTestServer(async () => ({ rows: [] }), async (url) => {
    const response = await fetch(`${url}/api/tasks/999999`, {
      method: 'DELETE'
    });

    assert.equal(response.status, 404);

    assert.deepEqual(await response.json(), {
      error: 'Task not found'
    });
  });
});

// 18. DELETE database error
test('DELETE returns 500 when database query fails', async () => {
  await withTestServer(async () => {
    throw new Error('Simulated database error');
  }, async (url) => {
    const response = await fetch(`${url}/api/tasks/999999`, {
      method: 'DELETE'
    });

    assert.equal(response.status, 500);

    assert.deepEqual(await response.json(), {
      error: 'Failed to delete task'
    });
  });
});
