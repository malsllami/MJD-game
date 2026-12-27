// مسؤولية الملف: نقطة البداية — تحميل التعريفات، توليد العالم، بناء المشهد، متابعة الحفظ أو بدء دولة جديدة في موقع الانطلاق، ثم تشغيل اللعبة
// File responsibility: entry point — load definitions, generate the world, build the scene, resume a save or start a new nation at the start site, then run

import '@fontsource/readex-pro/400.css';
import '@fontsource/readex-pro/700.css';
import '@fontsource/reem-kufi/600.css';
import './styles/main.css';
import './styles/world-map.css';
import './styles/raid-alert.css';
import './styles/council.css';

import { APP_CONFIG } from './config/app.config';
import { suggestStartSites } from './core/start-sites';
import { generateWorld } from './core/world-gen';
import { startGame } from './game/game-controller';
import { GameSession } from './game/game-session';
import { createDefinitionsSource } from './services/definitions-service';
import { SaveService, worldSignature } from './services/save-service';
import { currentPlace, loadMeasure, villageSaveKey } from './services/village-store';
import type { GameDefinitions, GameState } from './core/types';
import { foundVillageCity, villageDefs, villageWorld } from './core/village-city';
import type { Place } from './game/world-travel';
import { mountRotateHint } from './ui/rotate-hint';
import { createGameScene } from './world/game-scene';
import { resolveQuality } from './world/quality';

/** القرية التي دخلها اللاعب إن كانت معروفة لمدينته، وإلا فالمدينة / The village the player entered, when their city knows it; otherwise the city */
function placeOf(defs: GameDefinitions, city: GameState | null): Place | null {
  const id = currentPlace();
  const village = defs.villages.find((v) => v.id === id);
  const record = village && city?.realm?.villages[village.id];
  return village && record ? { village, joined: record.joinedAt !== undefined } : null;
}

/**
 * تشغيل اللعبة
 * Boots the game
 */
async function bootstrap(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#world')!;
  const hudRoot = document.querySelector<HTMLElement>('#hud')!;
  mountRotateHint(document.body);

  const source = createDefinitionsSource(APP_CONFIG.definitionsSource, APP_CONFIG.apiUrl, APP_CONFIG.apiTimeoutMs);
  const cityDefs = await source.load();
  const citySaves = new SaveService(worldSignature(cityDefs.world));
  const city = citySaves.load();
  const place = placeOf(cityDefs, city.kind === 'loaded' ? city.state : null);
  const defs = place ? villageDefs(cityDefs, place.village, place.joined) : cityDefs;
  const world = place ? villageWorld(defs, place.village) : generateWorld(defs.world, defs.terrain, defs.deposits);
  const { preset } = resolveQuality(defs.world.defaultQuality);
  const game = createGameScene(canvas, world, defs, preset);

  // لكل قرية حفظها، والزيارة قبل الانضمام لا تُحفظ / Each village has its own save; a visit before joining is not saved
  const saves = place ? new SaveService(worldSignature(defs.world), villageSaveKey(place.village.id), place.joined) : citySaves;
  const saved = !place ? city : place.joined ? saves.load() : { kind: 'none' as const };
  // مدينة جديدة تبدأ من صباحها / A new city starts in its morning
  if (!place && saved.kind !== 'loaded') game.dayNight.clock.restart();
  let session: GameSession;
  if (saved.kind === 'loaded') {
    session = GameSession.resume(defs, world, saves, saved.state, Date.now());
    if (!place) for (const { id } of defs.villages) { const measured = loadMeasure(id); if (measured) session.recordMeasure(id, measured); }
  } else if (place) {
    session = GameSession.begin(defs, world, saves, foundVillageCity(defs, world, place.village, Date.now()));
  } else {
    // المواقع المقترحة متماثلة في العالم المستوي، فتبدأ الدولة في أولها مباشرة / The suggested sites are alike in the flat world, so the nation starts at the first
    const site = suggestStartSites(world, defs)[0];
    session = GameSession.create(defs, world, saves, site, Date.now());
  }
  startGame(hudRoot, defs, world, game, session, saved.kind === 'world-changed', place);
}

bootstrap().catch((err: unknown) => {
  console.error(err);
  document.querySelector('#cover')?.remove();
  const fatal = document.createElement('p');
  fatal.className = 'fatal';
  fatal.textContent = `تعذّر تشغيل اللعبة: ${err instanceof Error ? err.message : String(err)}`;
  document.body.append(fatal);
});
