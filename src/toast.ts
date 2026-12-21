/** A short message at the bottom of the screen, replaced by the next one. */

let timer: number | undefined;

export function showToast(message: string): void {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("p");
    el.id = "toast";
    el.className = "toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.append(el);
  }
  el.textContent = message;
  el.dataset.show = "1";
  window.clearTimeout(timer);
  timer = window.setTimeout(() => delete el.dataset.show, 2400);
}
