
// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import App from '../src/App.jsx';
import { api } from '../src/api.js';

vi.mock('../src/api.js', () => ({
  api: {
    listTasks: vi.fn(),
    createTask: vi.fn(),
    updateTask: vi.fn(),
    deleteTask: vi.fn(),
  },
}));

describe('TaskFlow Frontend', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listTasks.mockResolvedValue([]);
    api.createTask.mockResolvedValue({});
    api.updateTask.mockResolvedValue({});
    api.deleteTask.mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
  });

  it('loads and displays tasks', async () => {
    api.listTasks.mockResolvedValue([
      { id: 1, title: 'Learn Docker', done: false },
    ]);

    render(<App />);

    expect(await screen.findByText('Learn Docker')).toBeInTheDocument();
    expect(screen.getByText('1 tasks')).toBeInTheDocument();
  });

  it('creates a new task', async () => {
    render(<App />);

    fireEvent.change(screen.getByPlaceholderText('describe a task...'), {
      target: { value: 'Learn Kubernetes' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'add' }));

    await waitFor(() => {
      expect(api.createTask).toHaveBeenCalledWith('Learn Kubernetes');
    });
  });

  it('trims whitespace when creating a task', async () => {
    render(<App />);

    fireEvent.change(screen.getByPlaceholderText('describe a task...'), {
      target: { value: '  Learn AWS  ' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'add' }));

    await waitFor(() => {
      expect(api.createTask).toHaveBeenCalledWith('Learn AWS');
    });
  });

  it('does not create an empty task', async () => {
    render(<App />);

    fireEvent.change(screen.getByPlaceholderText('describe a task...'), {
      target: { value: '   ' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'add' }));

    expect(api.createTask).not.toHaveBeenCalled();
  });

  it('displays an error when task creation fails', async () => {
    api.createTask.mockRejectedValue(new Error('Create failed'));

    render(<App />);

    fireEvent.change(screen.getByPlaceholderText('describe a task...'), {
      target: { value: 'Learn AWS' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'add' }));

    expect(await screen.findByText('Create failed')).toBeInTheDocument();
  });

  it('marks a task as done', async () => {
    api.listTasks
      .mockResolvedValueOnce([
        { id: 1, title: 'Learn Git', done: false },
      ])
      .mockResolvedValueOnce([
        { id: 1, title: 'Learn Git', done: true },
      ]);

    render(<App />);

    await screen.findByText('Learn Git');
    fireEvent.click(screen.getByRole('button', { name: 'mark as done' }));

    await waitFor(() => {
      expect(api.updateTask).toHaveBeenCalledWith(1, { done: true });
    });

    await screen.findByRole('button', { name: 'mark as not done' });
  });

  it('displays an error when updating task status fails', async () => {
    api.listTasks.mockResolvedValue([
      { id: 1, title: 'Learn Git', done: false },
    ]);
    api.updateTask.mockRejectedValue(new Error('Update failed'));

    render(<App />);

    await screen.findByText('Learn Git');
    fireEvent.click(screen.getByRole('button', { name: 'mark as done' }));

    expect(await screen.findByText('Update failed')).toBeInTheDocument();
  });

  it('edits an existing task using Enter', async () => {
    api.listTasks.mockResolvedValue([
      { id: 1, title: 'Learn Linux', done: false },
    ]);

    render(<App />);

    await screen.findByText('Learn Linux');
    fireEvent.click(screen.getByRole('button', { name: 'edit' }));

    const editInput = screen.getByDisplayValue('Learn Linux');

    fireEvent.change(editInput, {
      target: { value: 'Learn Linux commands' },
    });

    fireEvent.keyDown(editInput, { key: 'Enter' });

    await waitFor(() => {
      expect(api.updateTask).toHaveBeenCalledWith(1, {
        title: 'Learn Linux commands',
      });
    });
  });

  it('edits a task when the input loses focus', async () => {
    api.listTasks.mockResolvedValue([
      { id: 1, title: 'Learn Git', done: false },
    ]);

    render(<App />);

    await screen.findByText('Learn Git');
    fireEvent.click(screen.getByRole('button', { name: 'edit' }));

    const editInput = screen.getByDisplayValue('Learn Git');

    fireEvent.change(editInput, {
      target: { value: 'Learn GitHub' },
    });

    fireEvent.blur(editInput);

    await waitFor(() => {
      expect(api.updateTask).toHaveBeenCalledWith(1, {
        title: 'Learn GitHub',
      });
    });
  });

  it('starts editing on double-click', async () => {
    api.listTasks.mockResolvedValue([
      { id: 1, title: 'Learn Docker', done: false },
    ]);

    render(<App />);

    const task = await screen.findByText('Learn Docker');
    fireEvent.doubleClick(task);

    expect(screen.getByDisplayValue('Learn Docker')).toBeInTheDocument();
  });

  it('does not save an empty task title', async () => {
    api.listTasks.mockResolvedValue([
      { id: 1, title: 'Learn Linux', done: false },
    ]);

    render(<App />);

    await screen.findByText('Learn Linux');
    fireEvent.click(screen.getByRole('button', { name: 'edit' }));

    const editInput = screen.getByDisplayValue('Learn Linux');

    fireEvent.change(editInput, {
      target: { value: '   ' },
    });

    fireEvent.keyDown(editInput, { key: 'Enter' });

    expect(api.updateTask).not.toHaveBeenCalled();
  });

  it('displays an error when editing fails', async () => {
    api.listTasks.mockResolvedValue([
      { id: 1, title: 'Learn Linux', done: false },
    ]);
    api.updateTask.mockRejectedValue(new Error('Edit failed'));

    render(<App />);

    await screen.findByText('Learn Linux');
    fireEvent.click(screen.getByRole('button', { name: 'edit' }));

    const editInput = screen.getByDisplayValue('Learn Linux');

    fireEvent.change(editInput, {
      target: { value: 'Learn Linux commands' },
    });

    fireEvent.keyDown(editInput, { key: 'Enter' });

    expect(await screen.findByText('Edit failed')).toBeInTheDocument();
  });

  it('deletes a task', async () => {
    api.listTasks.mockResolvedValue([
      { id: 1, title: 'Temporary task', done: false },
    ]);

    render(<App />);

    await screen.findByText('Temporary task');
    fireEvent.click(screen.getByRole('button', { name: 'delete' }));

    await waitFor(() => {
      expect(api.deleteTask).toHaveBeenCalledWith(1);
    });
  });

  it('displays an error when deleting fails', async () => {
    api.listTasks.mockResolvedValue([
      { id: 1, title: 'Temporary task', done: false },
    ]);
    api.deleteTask.mockRejectedValue(new Error('Delete failed'));

    render(<App />);

    await screen.findByText('Temporary task');
    fireEvent.click(screen.getByRole('button', { name: 'delete' }));

    expect(await screen.findByText('Delete failed')).toBeInTheDocument();
  });

  it('displays the empty state when there are no tasks', async () => {
    api.listTasks.mockResolvedValue([]);

    render(<App />);

    expect(
      await screen.findByText('no tasks yet — add one above')
    ).toBeInTheDocument();
  });

  it('displays the completed task count', async () => {
    api.listTasks.mockResolvedValue([
      { id: 1, title: 'Task one', done: true },
      { id: 2, title: 'Task two', done: false },
    ]);

    render(<App />);

    expect(await screen.findByText('2 tasks')).toBeInTheDocument();
    expect(screen.getByText('1 done')).toBeInTheDocument();
  });

  it('displays an error when tasks cannot be loaded', async () => {
    api.listTasks.mockRejectedValue(new Error('Network unavailable'));

    render(<App />);

    expect(
      await screen.findByText(/Could not reach the API/)
    ).toBeInTheDocument();
  });
});
