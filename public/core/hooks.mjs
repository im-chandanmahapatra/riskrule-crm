/* Late-bound callbacks the app shell installs at startup. Dialogs and views call these
   instead of importing the shell, which keeps the module graph free of cycles. */
export const hooks = {
  refresh: async () => {},
  render: () => {},
  toast: () => {},
  sessionExpired: () => {},
  signedOut: () => {},
  /* +1 when a foreground request starts, -1 when it ends; drives the progress bar. */
  loading: () => {},
};
