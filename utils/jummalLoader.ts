import { useState, useEffect } from 'react';

export type JummalEngineModule = typeof import('./jummalEngine');

let cachedModule: JummalEngineModule | null = null;
let loadingPromise: Promise<JummalEngineModule> | null = null;

export const getLoadedJummalEngine = (): JummalEngineModule | null => cachedModule;

export const loadJummalEngine = (): Promise<JummalEngineModule> => {
  if (cachedModule) return Promise.resolve(cachedModule);
  if (!loadingPromise) {
    loadingPromise = import('./jummalEngine')
      .then((mod) => {
        cachedModule = mod;
        return mod;
      })
      .catch((err) => {
        loadingPromise = null;
        throw err;
      });
  }
  return loadingPromise;
};

export const useJummalEngine = (enabled: boolean): JummalEngineModule | null => {
  const [mod, setMod] = useState<JummalEngineModule | null>(() => (enabled ? cachedModule : null));

  useEffect(() => {
    if (!enabled) return;
    if (cachedModule) {
      setMod(cachedModule);
      return;
    }
    let isMounted = true;
    loadJummalEngine()
      .then((loaded) => {
        if (isMounted) setMod(loaded);
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [enabled]);

  return enabled ? (cachedModule || mod) : null;
};
