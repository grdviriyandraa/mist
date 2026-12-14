const nativeClass = "lab-travel-native";
const fallbackClass = "lab-travel-fallback";

function waitForRoomCanvas() {
  return new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('#main [data-mode="room"] canvas')) return;
      observer.disconnect();
      requestAnimationFrame(() => requestAnimationFrame(finish));
    });
    const deadline = window.setTimeout(finish, 900);

    function finish() {
      observer.disconnect();
      window.clearTimeout(deadline);
      resolve();
    }

    observer.observe(document.body, { childList: true, subtree: true });
  });
}

export function transitionToRoom(navigate: () => void) {
  const root = document.documentElement;
  if (root.classList.contains(nativeClass) || root.classList.contains(fallbackClass)) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    navigate();
    return;
  }

  if (typeof document.startViewTransition !== "function") {
    root.classList.add(fallbackClass);
    const roomReady = waitForRoomCanvas();
    navigate();
    void roomReady.then(() => window.setTimeout(() => root.classList.remove(fallbackClass), 360));
    return;
  }

  root.classList.add(nativeClass);
  const transition = document.startViewTransition(() => {
    const roomReady = waitForRoomCanvas();
    navigate();
    return roomReady;
  });
  void transition.ready.catch(() => { /* Navigation still completes when a browser skips the animation. */ });
  void transition.finished.then(
    () => root.classList.remove(nativeClass),
    () => root.classList.remove(nativeClass),
  );
}
