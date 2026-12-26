// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({ Trans: () => null }));

import { Dialog, DialogContent, DialogDescription, DialogTitle } from './Dialog';

describe('положение диалога', () => {
  afterEach(() => cleanup());

  it('сдвиг к центру не теряется в inline-transform анимации', async () => {
    render(
      <Dialog open onOpenChange={() => {}}>
        <DialogContent>
          <DialogTitle>Заголовок</DialogTitle>
          <DialogDescription>Текст</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    const { style } = screen.getByRole('dialog');
    await waitFor(() => expect(style.opacity).toBe('1'));
    expect(style.transform).toContain('translateX(-50%)');
    expect(style.transform).toContain('translateY(-50%)');
  });
});
