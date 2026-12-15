/**
 * Registers the production Service Worker and prompts the user with a one-click
 * "Update Now" banner whenever a new deployment is ready.
 */
export function initServiceWorkerUpdates() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  const banner = document.getElementById('update-banner');
  const applyBtn = document.getElementById('btn-update-now');
  const dismissBtn = document.getElementById('btn-update-dismiss');
  let waitingWorker: ServiceWorker | null = null;
  let reloading = false;

  const showBanner = (worker: ServiceWorker) => {
    waitingWorker = worker;
    if (banner) banner.hidden = false;
  };

  applyBtn?.addEventListener('click', () => {
    if (!waitingWorker) {
      window.location.reload();
      return;
    }
    applyBtn.textContent = 'Updating...';
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  });

  dismissBtn?.addEventListener('click', () => {
    if (banner) banner.hidden = true;
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        if (reg.waiting && navigator.serviceWorker.controller) {
          showBanner(reg.waiting);
        }

        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              showBanner(installing);
            }
          });
        });

        // Re-check for a fresh deployment whenever the user returns to an open tab
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {
        // Ignore SW registration failures in restricted contexts
      });
  });
}
