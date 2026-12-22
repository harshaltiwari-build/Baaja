// Moving between pages. app.js decides what each address shows.
let render = () => {};
export const onShow = (show) => { render = show; };
export const refresh = () => render({ keepScroll: true });
export const reload = () => render();
export const go = (path) => {
  if (path !== location.pathname + location.search) history.pushState(null, '', path);
  render();
};

export const browsePath = (id, params) => `/browse/${id}${params ? `?${new URLSearchParams({ params })}` : ''}`;
