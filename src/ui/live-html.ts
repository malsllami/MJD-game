// مسؤولية الملف: تحديث محتوى لوحة مفتوحة دون قطع التمرير أو الضغط — يُستبدل المحتوى حين يتغير فقط، وليس تحت إصبع اللاعب
// File responsibility: refreshing an open panel without breaking a scroll or a tap — content is replaced only when it changed, never under the player's finger

/** مهلة بعد رفع الإصبع حتى تصل الضغطة إلى زرها، بالميلي ثانية / Grace after the finger lifts so the tap reaches its button, in milliseconds */
const RELEASE_MS = 150;

const shown = new WeakMap<Element, string>();
let held: Element | null = null;
let release = 0;

const press = (e: Event) => {
  window.clearTimeout(release);
  held = e.target instanceof Element ? e.target : null;
};
const lift = () => {
  window.clearTimeout(release);
  release = window.setTimeout(() => (held = null), RELEASE_MS);
};
// الجوال يلغي pointer عند بدء التمرير، فتُتابَع اللمسة نفسها أيضًا / Phones cancel the pointer once scrolling starts, so the touch itself is followed too
for (const type of ['pointerdown', 'touchstart']) window.addEventListener(type, press, { capture: true, passive: true });
for (const type of ['pointerup', 'touchend', 'touchcancel']) window.addEventListener(type, lift, { capture: true, passive: true });

/**
 * يضع المحتوى في العنصر إن تغيّر؛ now يستبدله فورًا لأنه استجابة لضغطة اللاعب نفسها. يعيد هل استُبدل
 * Puts the content in the element when it changed; now replaces it at once, as the answer to the player's own tap. Returns whether it was replaced
 */
export function liveHtml(el: HTMLElement, html: string, now = false): boolean {
  if (shown.get(el) === html) return false;
  if (!now && held && el.contains(held)) return false;
  shown.set(el, html);
  el.innerHTML = html;
  return true;
}
