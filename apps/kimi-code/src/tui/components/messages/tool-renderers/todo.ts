import { truncateToWidth, type Component } from '@moonshot-ai/pi-tui';

import { OUTCOME_ROW_INDENT, TRUNCATION_ELLIPSIS } from '#/tui/constant/rendering';
import { currentTheme } from '#/tui/theme';
import {
  formatHiddenCounts,
  selectVisibleTodos as selectVisibleTodoRows,
  type TodoItem,
  type TodoStatus,
  type VisibleTodos,
} from '#/tui/utils/todo-display';

export type { TodoStatus, TodoItem, VisibleTodos };
export { formatHiddenCounts };

const COLLAPSED_ROWS = 2;

const LIST_HEADER = 'Current todo list:';
const RESULT_ROW = /^ {2}\[(pending|in_progress|done)\] (.+)$/;

export function todoListFromResult(output: string): TodoItem[] {
  const lines = output.split('\n');
  const start = lines.indexOf(LIST_HEADER);
  if (start === -1) return [];
  const end = lines.indexOf('', start + 1);
  const todos: TodoItem[] = [];
  for (const line of lines.slice(start + 1, end === -1 ? undefined : end)) {
    const match = RESULT_ROW.exec(line);
    if (match === null) return [];
    todos.push({ status: match[1] as TodoStatus, title: match[2]! });
  }
  return todos;
}

export function isTodoListRead(args: Record<string, unknown>): boolean {
  return args['todos'] === undefined;
}

export function todoCardHidesItems(todos: readonly TodoItem[]): boolean {
  return todos.length > COLLAPSED_ROWS + 1;
}

export function selectVisibleTodos(todos: readonly TodoItem[]): VisibleTodos {
  return selectVisibleTodoRows(todos, COLLAPSED_ROWS, COLLAPSED_ROWS + 1);
}

export class TodoCardBody implements Component {
  constructor(
    private readonly todos: readonly TodoItem[],
    private readonly expanded: boolean,
  ) {}

  invalidate(): void {}

  render(width: number): string[] {
    const lines: string[] = [];
    if (this.expanded) {
      for (const todo of this.todos) lines.push(renderRow(todo));
    } else {
      const { rows, hidden, hiddenCounts } = selectVisibleTodos(this.todos);
      for (const todo of rows) lines.push(renderRow(todo));
      if (hidden > 0) {
        const distribution = formatHiddenCounts(hiddenCounts);
        const suffix = distribution.length > 0 ? ` (${distribution})` : '';
        lines.push(
          currentTheme.dim(
            `${OUTCOME_ROW_INDENT}${TRUNCATION_ELLIPSIS} +${String(hidden)} more${suffix} · ctrl+o to expand`,
          ),
        );
      }
    }
    return lines.map((line) => truncateToWidth(line, width, TRUNCATION_ELLIPSIS));
  }
}

function renderRow(todo: TodoItem): string {
  return `${OUTCOME_ROW_INDENT}${statusMarker(todo.status)} ${styleTitle(todo)}`;
}

function statusMarker(status: TodoStatus): string {
  switch (status) {
    case 'in_progress':
      return currentTheme.boldFg('primary', '●');
    case 'done':
      return currentTheme.fg('success', '✓');
    case 'pending':
      return currentTheme.fg('textDim', '○');
  }
}

function styleTitle(todo: TodoItem): string {
  switch (todo.status) {
    case 'in_progress':
      return currentTheme.boldFg('text', todo.title);
    case 'done':
      return currentTheme.strikethrough(currentTheme.fg('textDim', todo.title));
    case 'pending':
      return currentTheme.fg('text', todo.title);
  }
}
