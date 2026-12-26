// مسؤولية الملف: حفظ وقت المشهد محليًا بمفتاح مستقل عن حفظ اللعبة، فلا تتغير صيغة الحفظ
// File responsibility: stores the scene's time locally under its own key, apart from the game save, so the save format stays the same

const KEY = 'nation-game:scene-time:v1';

/** آخر وقت محفوظ من 0 إلى 1، أو null / The last stored time, 0 to 1, or null */
export function loadSceneTime(): number | null {
  try {
    const raw = localStorage.getItem(KEY);
    const value = raw === null ? NaN : Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveSceneTime(fraction: number): void {
  try {
    localStorage.setItem(KEY, String(fraction));
  } catch {
    // التخزين محظور: يبدأ اليوم من الصباح في الفتح القادم / Storage blocked: the next opening starts in the morning
  }
}
