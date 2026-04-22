import { create } from "zustand";

export const useTaskProgressStore = create((set) => ({
  tasks: {},

  setTaskProgress: (taskId, patch) => {
    if (!taskId) {
      return;
    }

    set((state) => ({
      tasks: {
        ...state.tasks,
        [taskId]: {
          ...(state.tasks[taskId] ?? {}),
          ...patch,
        },
      },
    }));
  },

  clearTaskProgress: (taskId) => {
    if (!taskId) {
      return;
    }

    set((state) => {
      const next = { ...state.tasks };
      delete next[taskId];
      return { tasks: next };
    });
  },
}));
