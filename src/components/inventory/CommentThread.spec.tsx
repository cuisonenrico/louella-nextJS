import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQuery } from '@/test/renderWithQuery';

const auth = { permissions: [] as string[] };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const inventoryApi = { comments: vi.fn(), addComment: vi.fn(), resolveComments: vi.fn() };
vi.mock('@/lib/apiServices', () => ({ inventoryApi }));

const { default: CommentThread } = await import('./CommentThread');

const comment = { id: 1, body: 'Only 20 arrived', createdAt: '2026-12-05T01:00:00.000Z', author: { id: 7, email: 'mgr@louella.ph' } };
const thread = (over = {}) => ({ comments: [comment], resolvedAt: null, resolvedBy: null, open: true, ...over });

describe('CommentThread', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.permissions = ['inventory-history', 'inventory-history:comment'];
    inventoryApi.comments.mockResolvedValue({ data: thread() });
    inventoryApi.addComment.mockResolvedValue({ data: comment });
    inventoryApi.resolveComments.mockResolvedValue({ data: thread({ open: false }) });
  });

  it('lists each comment with its author', async () => {
    renderWithQuery(<CommentThread inventoryId={9} />);
    expect(await screen.findByText('Only 20 arrived')).toBeInTheDocument();
    expect(screen.getByText(/mgr@louella\.ph/)).toBeInTheDocument();
  });

  it('posts a comment and clears the box', async () => {
    renderWithQuery(<CommentThread inventoryId={9} />);
    const box = await screen.findByRole('textbox', { name: 'New comment' });
    await userEvent.type(box, 'Short by 4');
    await userEvent.click(screen.getByRole('button', { name: 'Post comment' }));
    expect(inventoryApi.addComment).toHaveBeenCalledWith(9, 'Short by 4', expect.any(String));
    await waitFor(() => expect(box).toHaveValue(''));
  });

  it('keeps the typed text when posting fails', async () => {
    inventoryApi.addComment.mockRejectedValue(new Error('Network Error'));
    renderWithQuery(<CommentThread inventoryId={9} />);
    const box = await screen.findByRole('textbox', { name: 'New comment' });
    await userEvent.type(box, 'Short by 4');
    await userEvent.click(screen.getByRole('button', { name: 'Post comment' }));
    await waitFor(() => expect(inventoryApi.addComment).toHaveBeenCalled());
    expect(box).toHaveValue('Short by 4');
  });

  it('will not post only spaces', async () => {
    renderWithQuery(<CommentThread inventoryId={9} />);
    await userEvent.type(await screen.findByRole('textbox', { name: 'New comment' }), '   ');
    expect(screen.getByRole('button', { name: 'Post comment' })).toBeDisabled();
  });

  it('has no composer without the comment permission', async () => {
    auth.permissions = ['inventory-history'];
    renderWithQuery(<CommentThread inventoryId={9} />);
    await screen.findByText('Only 20 arrived');
    expect(screen.queryByRole('textbox', { name: 'New comment' })).toBeNull();
  });

  it('offers Mark resolved only to an admin, and only on an open thread', async () => {
    renderWithQuery(<CommentThread inventoryId={9} />);
    await screen.findByText('Only 20 arrived');
    expect(screen.queryByRole('button', { name: 'Mark resolved' })).toBeNull();
  });

  it('resolves an open thread for an admin', async () => {
    auth.permissions = ['inventory-history', 'inventory-history:comment', 'inventory-history:resolve-comments'];
    renderWithQuery(<CommentThread inventoryId={9} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Mark resolved' }));
    expect(inventoryApi.resolveComments).toHaveBeenCalledWith(9);
  });

  it('says when and by whom a closed thread was resolved', async () => {
    inventoryApi.comments.mockResolvedValue({
      data: thread({ open: false, resolvedAt: '2026-12-05T03:00:00.000Z', resolvedBy: 'admin@louella.ph' }),
    });
    auth.permissions = ['inventory-history', 'inventory-history:resolve-comments'];
    renderWithQuery(<CommentThread inventoryId={9} />);
    expect(await screen.findByText(/Resolved by admin@louella\.ph/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark resolved' })).toBeNull();
  });
});
