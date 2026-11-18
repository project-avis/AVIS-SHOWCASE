import { createContext, useContext } from 'react';

export type RuntimeController = {
  isSuspended: () => boolean;
  subscribe: (listener: () => void) => () => void;
};

export const RuntimeContext = createContext<RuntimeController | null>(null);

export function useRuntimeController() {
  const runtime = useContext(RuntimeContext);
  if (!runtime) throw new Error('Runtime components must be inside OrientationBoundary.');
  return runtime;
}

