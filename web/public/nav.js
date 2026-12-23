// Moving between pages. app.js decides what each address shows.
let render = () => {};
export const onShow = (show) => { render = show; };
export const refresh = () => render({ keepScroll: true });
export const reload = () => render();
export const go = (path) => {
  // The full-screen player on a phone has its own step in the history, which the new page takes over.
  if (path !== location.pathname + location.search) history[history.state?.sheet ? 'replaceState' : 'pushState']({ n: (history.state?.n ?? 0) + 1 }, '', path);
  render({ moved: true });
};

export const browsePath = (id, params) => `/browse/${id}${params ? `?${new URLSearchParams({ params })}` : ''}`;
