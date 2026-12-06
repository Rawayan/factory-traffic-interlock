
export class JunctionActor {
  private readonly queues = new Map<string, Promise<unknown>>();

  async run<T>(
    junctionId: string,
    operation: () => Promise<T> | T,
  ): Promise<T> {
    if (!junctionId.trim()) {
      throw new Error("junctionId is required.");
    }

    const previous =
      this.queues.get(junctionId) ?? Promise.resolve();

    const current = previous
      .catch(() => undefined)
      .then(operation);

    this.queues.set(junctionId, current);

    try {
      return await current;
    } finally {
      if (this.queues.get(junctionId) === current) {
        this.queues.delete(junctionId);
      }
    }
  }
}

export const junctionActor = new JunctionActor();
