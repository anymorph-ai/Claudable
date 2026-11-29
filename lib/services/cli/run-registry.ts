/**
 * Active AI Run Registry
 * Tracks in-flight AI executions per project so users can stop/cancel generation cleanly.
 */

export interface ActiveRunEntry {
  projectId: string;
  requestId?: string;
  provider: string;
  startedAt: number;
  aborted: boolean;
  cancel: () => void;
}

export interface RegisteredRunHandle {
  isAborted: () => boolean;
  unregister: () => void;
}

class ActiveRunRegistry {
  private runs = new Map<string, ActiveRunEntry>();

  public register(
    projectId: string,
    provider: string,
    cancel: () => void,
    requestId?: string,
  ): RegisteredRunHandle {
    const entry: ActiveRunEntry = {
      projectId,
      requestId,
      provider,
      startedAt: Date.now(),
      aborted: false,
      cancel,
    };

    this.runs.set(projectId, entry);

    return {
      isAborted: () => entry.aborted,
      unregister: () => {
        if (this.runs.get(projectId) === entry) {
          this.runs.delete(projectId);
        }
      },
    };
  }

  public stop(projectId: string): {
    stopped: boolean;
    requestId?: string;
    provider?: string;
  } {
    const entry = this.runs.get(projectId);
    if (!entry) {
      return { stopped: false };
    }

    entry.aborted = true;
    try {
      entry.cancel();
    } catch (error) {
      console.error(`[RunRegistry] Error while cancelling run for ${projectId}:`, error);
    }

    return {
      stopped: true,
      requestId: entry.requestId,
      provider: entry.provider,
    };
  }

  public isRunning(projectId: string): boolean {
    const entry = this.runs.get(projectId);
    return Boolean(entry && !entry.aborted);
  }

  public getActive(projectId: string): Omit<ActiveRunEntry, 'cancel'> | null {
    const entry = this.runs.get(projectId);
    if (!entry) return null;
    const { cancel: _cancel, ...rest } = entry;
    return rest;
  }
}

const globalRegistry = globalThis as unknown as {
  __claudable_run_registry__?: ActiveRunRegistry;
};

export const activeRunRegistry: ActiveRunRegistry =
  globalRegistry.__claudable_run_registry__ ??
  (globalRegistry.__claudable_run_registry__ = new ActiveRunRegistry());
