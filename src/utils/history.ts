import { ProjectSnapshot } from '../types/editor';

export const MAX_HISTORY_STEPS = 50;

export interface EditorHistoryState {
  past: ProjectSnapshot[];
  present: ProjectSnapshot;
  future: ProjectSnapshot[];
}

export function createEditorHistory(initial: ProjectSnapshot): EditorHistoryState {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function commitEditorHistory(
  state: EditorHistoryState,
  next: ProjectSnapshot,
  maxSteps = MAX_HISTORY_STEPS,
): EditorHistoryState {
  if (next === state.present) return state;
  return {
    past: [...state.past.slice(-(maxSteps - 1)), state.present],
    present: next,
    future: [],
  };
}

export function commitInteractiveHistory(
  state: EditorHistoryState,
  beforeSnapshot: ProjectSnapshot | null,
  next: ProjectSnapshot,
  maxSteps = MAX_HISTORY_STEPS,
): EditorHistoryState {
  if (!beforeSnapshot || beforeSnapshot === next) {
    return { ...state, present: next };
  }
  return {
    past: [...state.past.slice(-(maxSteps - 1)), beforeSnapshot],
    present: next,
    future: [],
  };
}

export function undoEditorHistory(
  state: EditorHistoryState,
  maxSteps = MAX_HISTORY_STEPS,
): EditorHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future].slice(0, maxSteps),
  };
}

export function redoEditorHistory(
  state: EditorHistoryState,
  maxSteps = MAX_HISTORY_STEPS,
): EditorHistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, state.present].slice(-maxSteps),
    present: next,
    future: state.future.slice(1),
  };
}
