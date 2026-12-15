/** Share concurrent character downloads, retry a transient failure, and never cache a rejected promise. */
export function retryingAssetCache<T>(load: (name: string) => Promise<T>, pause: () => Promise<void> = () => new Promise((r) => setTimeout(r, 500))) {
  const inFlight = new Map<string, Promise<T>>();
  return (name: string): Promise<T> => {
    const existing = inFlight.get(name);
    if (existing) return existing;
    const request = Promise.resolve().then(() => load(name)).catch(async () => {
      await pause();
      return load(name);
    }).catch((error) => {
      inFlight.delete(name);
      throw error;
    });
    inFlight.set(name, request);
    return request;
  };
}
