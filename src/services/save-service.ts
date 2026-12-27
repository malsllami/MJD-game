// مسؤولية الملف: حفظ تقدم اللاعب محليًا واسترجاعه، مع رفض الحفظ إن تغيّر شكل العالم
// File responsibility: saves and restores player progress locally, rejecting a save if the world shape changed

import type { GameState, WorldSettings } from '../core/types';

/** الإصدار 3: الطرق على حدود المربعات والمكامن المكتشفة / Format 3: roads on tile edges and discovered deposits */
const SAVE_KEY = 'nation-game:save:v3';

interface SaveFile {
  format: 3;
  worldSignature: string;
  savedAt: number;
  state: GameState;
}

/**
 * بصمة العالم: أي تغيير في إعدادات التوليد يغيّر مواقع التضاريس، فيصبح الحفظ القديم غير صالح
 * World signature: changing generation settings moves terrain, so an older save no longer fits
 */
export function worldSignature(w: WorldSettings): string {
  // gen3: نوع العالم (مستوٍ أو قاري) مع مولّد الأحواض والسلاسل والبحيرات / gen3: the world mode (flat or continent) with the basin, range and lake generator
  return ['gen3', w.worldMode, w.seed, w.tilesX, w.tilesZ, w.vertsPerTile, w.seaLevel, w.heightScale, w.noiseScale, w.moistureScale, w.islandFalloff,
    w.flatZoneRadius, w.massifCount, w.massifRadius, w.lakeCount, w.lakeRadius].join('|');
}

/** نتيجة التحميل / Load outcome */
export type LoadResult = { kind: 'none' } | { kind: 'loaded'; state: GameState } | { kind: 'world-changed' };

export class SaveService {
  /** key مفتاح الحفظ (لكل قرية مفتاحها)، وkeep = false زيارة لا تُحفظ / key is the save's slot (each village has its own); keep = false is a visit that is never saved */
  constructor(private readonly signature: string, private readonly key = SAVE_KEY, private readonly keep = true) {}

  load(): LoadResult {
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return { kind: 'none' };
      const file = JSON.parse(raw) as SaveFile;
      if (file.format !== 3 || !isState(file.state)) return { kind: 'none' };
      if (file.worldSignature !== this.signature) return { kind: 'world-changed' };
      return { kind: 'loaded', state: normalise(file.state) };
    } catch {
      return { kind: 'none' };
    }
  }

  /** مسح الحفظ / Delete the save */
  clear(): void {
    try {
      localStorage.removeItem(this.key);
    } catch {
      // التخزين محظور: لا يوجد ما يُمسح / Storage blocked: nothing to delete
    }
  }

  /** حفظ الحالة؛ يعيد false إن تعذّر التخزين / Save the state; false if storage is unavailable */
  save(state: GameState): boolean {
    if (!this.keep) return true;
    const file: SaveFile = { format: 3, worldSignature: this.signature, savedAt: Date.now(), state };
    try {
      localStorage.setItem(this.key, JSON.stringify(file));
      return true;
    } catch {
      return false;
    }
  }
}

/** تحقق بسيط من شكل الحالة المحفوظة / Basic shape check of a saved state */
/** حفظ أقدم بلا أسوار يبدأ بلا أسوار / An older save without walls starts with none */
function normalise(state: GameState): GameState {
  return Array.isArray(state.walls) ? state : { ...state, walls: [] };
}

function isState(s: unknown): s is GameState {
  const v = s as GameState;
  return !!v && !!v.settlement && typeof v.population === 'number' && typeof v.stage === 'string' && typeof v.resources === 'object' && Array.isArray(v.buildings) && Array.isArray(v.roads) && Array.isArray(v.discovered) && Array.isArray(v.territory) && typeof v.lastTick === 'number';
}
