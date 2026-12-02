import type { ProjectTestJob, WorkerStatus } from "../../Api/ProjectTestJobs";

export const phaseLabel = (phase: ProjectTestJob["phase"], availability: WorkerStatus["availability"]) => {
  if (phase === "running" && availability !== "online") return "Execution unconfirmed";
  if (phase === "awaiting_recovery") return "Lease expired · waiting for worker recovery";
  if (phase === "cleanup_blocked") return "Cleanup blocked · check worker access to Docker";
  if (phase === "cancelling") return "Cancellation requested";
  if (phase === "running") return "Running";
  return phase.replaceAll("_", " ");
};

export const queueTime = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
};

export const pollTestStatus = (load: () => Promise<void>, interval = 5000) => {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const tick = async () => {
    try {
      await load();
    } finally {
      if (!stopped) timer = setTimeout(() => void tick(), interval);
    }
  };
  void tick();
  return () => { stopped = true; clearTimeout(timer); };
};
