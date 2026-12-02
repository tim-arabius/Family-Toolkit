/** Messages the app sends to the service worker (see src/sw.ts). */
export interface TimerAlert {
  /** Epoch ms to alert at. */
  at: number;
  title: string;
  body: string;
  url: string;
}

export type SwMessage =
  /** Replace any scheduled timer alerts with these (a newer schedule or a cancel supersedes it). */
  | { type: "timer:schedule"; id: string; alerts: TimerAlert[] }
  | { type: "timer:cancel" }
  /** Cooking timers: any number at once, each scheduled and cancelled by its own id. */
  | { type: "cook:schedule"; id: string; alert: TimerAlert }
  | { type: "cook:cancel"; id: string };

export async function postToServiceWorker(message: SwMessage): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    reg.active?.postMessage(message);
  } catch {
    // No service worker (e.g. first load in some browsers): the in-app alert still works.
  }
}
