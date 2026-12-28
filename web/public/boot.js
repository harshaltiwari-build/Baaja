// Runs before the app and apart from it: if the app can't start, this says so and offers a repair, not an empty screen.
(() => {
  // The icon picked in Settings, put in place before the browser reads what it would install.
  const dress = () => {
    let icon;
    try { icon = JSON.parse(localStorage.getItem('baaja.settings'))?.appIcon; } catch { /* the usual one */ }
    const own = ['ink', 'light', 'sunset', 'ocean'].includes(icon);
    const set = (rel, href) => { const link = document.querySelector(`link[rel="${rel}"]`); if (link.getAttribute('href') !== href) link.setAttribute('href', href); };
    set('manifest', own ? `/manifest-${icon}.webmanifest` : '/manifest.webmanifest');
    set('icon', `/icons/${own ? `${icon}/` : ''}icon-192.png`);
    set('apple-touch-icon', `/icons/${own ? `${icon}/` : ''}maskable-512.png`);
  };
  dress();
  addEventListener('baaja-theme', dress);

  const PATIENCE = 20_000;
  const started = () => document.body.dataset.bar;

  // Fetches the app again. Likes, playlists and settings are kept elsewhere and stay.
  const repair = async () => {
    try {
      for (const worker of await navigator.serviceWorker?.getRegistrations() ?? []) await worker.unregister();
      for (const name of await globalThis.caches?.keys() ?? []) await caches.delete(name);
    } finally {
      location.reload();
    }
  };

  const help = () => {
    const main = document.getElementById('main');
    if (!main || started()) return;
    const make = (tag, text, name) => Object.assign(document.createElement(tag), { textContent: text, className: name });
    const box = make('div', '', 'empty');
    const button = make('button', 'Try again', 'pill primary');
    button.type = 'button';
    button.addEventListener('click', () => { button.disabled = true; repair(); });
    box.append(make('h2', 'Baaja didn’t open', ''), make('p', 'Check your internet and try again. Your likes and playlists are safe.', ''), button);
    main.replaceChildren(box);
  };

  // A script that didn't load, or broke while starting. Errors after the start are the app's own business.
  addEventListener('error', (e) => { if (e.target?.tagName === 'SCRIPT' || e.error) setTimeout(help, 0); }, true);
  addEventListener('DOMContentLoaded', () => setTimeout(help, PATIENCE));
})();
