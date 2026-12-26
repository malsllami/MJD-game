// مسؤولية الملف: رفع غطاء البداية — يبقى فوق العالم حتى تُرسم المدينة كاملة، فلا تظهر سماء فارغة قبل المعالم
// File responsibility: lifting the start cover — it stays over the world until the whole city is drawn, so no empty sky shows before the landmarks

/** فترة الفحص، وعدد المرات المتتالية التي تؤكد الاكتمال، بالملي ثانية / How often it checks, and how many times in a row confirm it is done, in milliseconds */
const CHECK_MS = 150;
const STEADY = 3;
/** أطول انتظار، فلا يعلق اللاعب خلف الغطاء إن تعذر تحميل نموذج / The longest wait, so the player is never stuck behind the cover when a model fails to load */
const LONGEST_MS = 45_000;
/** مدة التلاشي؛ مطابقة لـ index.html / The fade's length; matches index.html */
const FADE_MS = 700;

/** ينتظر حتى تكون ready صحيحة باستمرار ثم يرفع الغطاء / Waits until ready stays true, then lifts the cover */
export function liftCover(ready: () => boolean): Promise<void> {
  const cover = document.querySelector<HTMLElement>('#cover');
  const started = performance.now();
  let steady = 0;
  return new Promise((resolve) => {
    const check = window.setInterval(() => {
      steady = ready() ? steady + 1 : 0;
      if (steady < STEADY && performance.now() - started < LONGEST_MS) return;
      window.clearInterval(check);
      cover?.classList.add('lifted');
      window.setTimeout(() => cover?.remove(), FADE_MS);
      resolve();
    }, CHECK_MS);
  });
}
