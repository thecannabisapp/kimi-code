import { Container, type Component } from '@moonshot-ai/pi-tui';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { applyTodoPanelChoice, showSettingsSelector } from '#/tui/commands/config';
import type { SlashCommandHost } from '#/tui/commands/dispatch';
import { TodoPanelComponent, type TodoItem } from '#/tui/components/chrome/todo-panel';
import type { TuiConfig } from '#/tui/config';
import { StreamingUIController } from '#/tui/controllers/streaming-ui';
import type { AppState } from '#/tui/types';

const mocks = vi.hoisted(() => ({
  saveTuiConfig: vi.fn(),
}));

vi.mock('../../../src/tui/config', async () => {
  const actual = await vi.importActual<typeof import('../../../src/tui/config.js')>(
    '../../../src/tui/config.js',
  );
  return {
    ...actual,
    saveTuiConfig: mocks.saveTuiConfig,
  };
});

const ANSI = /\[[0-9;]*m/g;
const strip = (text: string): string => text.replaceAll(ANSI, '');
const todos: readonly TodoItem[] = [
  { title: 'Current work', status: 'in_progress' },
  { title: 'Remaining work', status: 'pending' },
];

function makeHost(showTodoPanel = true) {
  const todoPanel = new TodoPanelComponent();
  const state = {
    appState: {
      theme: 'auto' as const,
      tuiMode: 'regular' as const,
      editorCommand: null,
      showTodoPanel,
      notifications: { enabled: true, condition: 'unfocused' as const },
      upgrade: { autoInstall: true },
      transcript: { toolCallDensity: 'compact' as const, thinking: 'grouped' as const },
    },
    todoPanel,
    todoPanelContainer: new Container(),
    ui: { mode: 'regular' as const, requestRender: vi.fn() },
  };
  const streamingUI = {
    setTodoList: vi.fn((items: readonly TodoItem[]) => {
      StreamingUIController.prototype.setTodoList.call({ host: { state } } as never, items);
    }),
  };
  let mounted: (Component & { handleInput(data: string): void }) | undefined;
  const host = {
    state,
    streamingUI,
    setAppState: vi.fn((patch: Partial<AppState>) => {
      Object.assign(state.appState, patch);
    }),
    showStatus: vi.fn(),
    mountEditorReplacement: vi.fn((panel: Component & { handleInput(data: string): void }) => {
      mounted = panel;
    }),
    restoreEditor: vi.fn(),
  };
  return { host, mounted: () => mounted };
}

function commandHost(host: ReturnType<typeof makeHost>['host']): SlashCommandHost {
  return host as unknown as SlashCommandHost;
}

function savedConfig(): TuiConfig {
  expect(mocks.saveTuiConfig).toHaveBeenCalledTimes(1);
  return mocks.saveTuiConfig.mock.calls[0]![0] as TuiConfig;
}

describe('todo panel preference', () => {
  beforeEach(() => {
    mocks.saveTuiConfig.mockReset();
    mocks.saveTuiConfig.mockResolvedValue(undefined);
  });

  it('opens from /settings, hides the current list without clearing it, and restores it', async () => {
    const { host, mounted } = makeHost();
    host.streamingUI.setTodoList(todos);
    expect(host.state.todoPanelContainer.children).toEqual([host.state.todoPanel]);

    showSettingsSelector(commandHost(host));
    const settings = mounted()!;
    for (let i = 0; i < 20; i++) {
      if (strip(settings.render(100).join('\n')).includes('❯ Todo panel')) break;
      settings.handleInput('\u001B[B');
    }
    expect(strip(settings.render(100).join('\n'))).toContain('❯ Todo panel');
    settings.handleInput('\r');

    const picker = mounted()!;
    expect(picker).not.toBe(settings);
    expect(picker.render(100).map(strip)).toContain('  ❯ On ← current');
    picker.handleInput('\u001B[B');
    picker.handleInput('\r');

    await vi.waitFor(() => {
      expect(host.state.appState.showTodoPanel).toBe(false);
    });
    expect(savedConfig().showTodoPanel).toBe(false);
    expect(host.state.todoPanelContainer.children).toHaveLength(0);
    expect(host.state.todoPanel.getTodos()).toEqual(todos);
    expect(host.showStatus).toHaveBeenCalledWith('Todo panel disabled.');

    await applyTodoPanelChoice(commandHost(host), true);

    expect(host.state.todoPanelContainer.children).toEqual([host.state.todoPanel]);
    expect(host.state.todoPanel.getTodos()).toEqual(todos);
    expect(host.showStatus).toHaveBeenCalledWith('Todo panel enabled.');
  });

  it('does not rewrite the config when the visibility is unchanged', async () => {
    const { host } = makeHost(false);

    await applyTodoPanelChoice(commandHost(host), false);

    expect(mocks.saveTuiConfig).not.toHaveBeenCalled();
    expect(host.setAppState).not.toHaveBeenCalled();
    expect(host.streamingUI.setTodoList).not.toHaveBeenCalled();
    expect(host.showStatus).toHaveBeenCalledWith('Todo panel already disabled.');
  });

  it('keeps the panel visible when the preference cannot be saved', async () => {
    mocks.saveTuiConfig.mockRejectedValueOnce(new Error('disk full'));
    const { host } = makeHost();
    host.streamingUI.setTodoList(todos);

    await applyTodoPanelChoice(commandHost(host), false);

    expect(host.state.appState.showTodoPanel).toBe(true);
    expect(host.state.todoPanelContainer.children).toEqual([host.state.todoPanel]);
    expect(host.showStatus).toHaveBeenCalledWith(
      'Failed to save todo panel setting: disk full',
      'error',
    );
  });
});
