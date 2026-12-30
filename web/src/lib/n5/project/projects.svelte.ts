import { getExports, listProjects, type Exports, type Project } from './project-api.ts';

// n5: the edit projects for the sidebar and the export picker, newest first
export const projects = $state<{ list?: Project[] }>({});

export const loadProjects = async () => {
  projects.list = await listProjects();
  return projects.list;
};

// exports under way, for the panel: asked for every second while something is waiting or being copied
export const exportsState = $state<{ data?: Exports; dismissed: boolean }>({ dismissed: false });

const POLL_MS = 1000;
let watching = false;

export const watchExports = () => {
  exportsState.dismissed = false;
  if (watching) {
    return;
  }
  watching = true;
  const tick = async () => {
    try {
      exportsState.data = await getExports();
    } catch {
      // the next look tries again
    }
    if (exportsState.data?.running) {
      setTimeout(() => void tick(), POLL_MS);
      return;
    }
    watching = false;
    // the counts in the sidebar
    await loadProjects().catch(() => {});
  };
  void tick();
};

export const dismissExports = () => {
  exportsState.dismissed = true;
};
