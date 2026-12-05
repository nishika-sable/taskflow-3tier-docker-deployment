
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

    const input = screen.getByPlaceholderText('describe a task...');

    fireEvent.change(input, { target: { value: 'Learn Kubernetes' } });
    fireEvent.click(screen.getByRole('button', { name: 'add' }));

    await waitFor(() => {
      expect(api.createTask).toHaveBeenCalledWith('Learn Kubernetes');
    });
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

  it('edits an existing task', async () => {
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

  it('displays an error when tasks cannot be loaded', async () => {
    api.listTasks.mockRejectedValue(new Error('Network unavailable'));

    render(<App />);

    expect(
      await screen.findByText(/Could not reach the API/)
    ).toBeInTheDocument();
  });
});
