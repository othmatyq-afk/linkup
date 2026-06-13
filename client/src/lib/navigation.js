/* Bridge so non-component modules (socket handlers, toasts) can navigate
   through the React Router instance. Set once by <NavigationBridge/>. */

let navfn = null;

export function setNavigator(fn) {
  navfn = fn;
}

export function navigateTo(path) {
  if (navfn) navfn(path);
  else window.location.assign(path);
}
