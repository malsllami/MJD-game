// مسؤولية الملف: دورة الليل والنهار — حركة الشمس، تدرج الشروق والغروب، ألوان السماء والضباب، وتشغيل الإنارة تلقائيًا ليلًا
// File responsibility: day-night cycle — sun path, gradual sunrise and sunset, sky and fog colours, and lights that switch on at night

import { Color3, Vector3, type Mesh, type Scene } from '@babylonjs/core';
import { HORIZON, type Environment } from './environment';
import { applyWaterNight } from './water';

const NIGHT_SKY = new Color3(0.2, 0.27, 0.42);
const DUSK_SKY = new Color3(0.86, 0.56, 0.4);
const NOON_SUN = new Color3(1, 0.93, 0.8);
const LOW_SUN = new Color3(1, 0.6, 0.32);
const DAY_AMBIENT = new Color3(0.92, 0.92, 0.96);
/** ضوء الليل: أزرق هادئ أخفت من النهار بدرجة واحدة، فيبقى كل شيء واضحًا / Night light: a calm blue one step dimmer than day, so everything stays clear */
const NIGHT_AMBIENT = new Color3(0.68, 0.76, 0.98);
const DUSK_AMBIENT = new Color3(1, 0.72, 0.52);
/** لون الضوء المرتد من الأرض نهارًا وليلًا / Ground-bounce light by day and by night */
const DAY_GROUND = new Color3(0.5, 0.42, 0.32);
const NIGHT_GROUND = new Color3(0.3, 0.32, 0.42);
/** أقصى شدة للشمس والقمر، وارتفاع القمر الثابت، وما يصل الأرض من ضوئه / Peak sun and moon strength, the moon's fixed height, and how much of its light reaches the ground */
const SUN_LIGHT = 0.95;
const MOON_LIGHT = 0.8;
const MOON_HEIGHT = 0.9;
const MOON_REACH = 0.7;
/** سطوع الأرض الكلي ليلًا وظهرًا، وأقل ضوء محيط / The ground's total brightness at night and at noon, and the least ambient light */
const NIGHT_LEVEL = 0.95;
const NOON_LEVEL = 1.37;
const AMBIENT_LEAST = 0.5;

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** أي مادة لها لون إشعاع (العادية ومواد نماذج glTF) / Any material with an emissive colour (standard and glTF PBR) */
export interface Glowing {
  emissiveColor: Color3;
}

/** أضواء تعمل ليلًا: مواد تتوهج بقدر الظلام / Night lights: materials that glow as it gets dark */
export class NightLights {
  private readonly lights: { material: Glowing; color: Color3 }[] = [];
  private readonly watchers: ((level: number) => void)[] = [];
  private level = 0;

  /** متابعة مستوى الظلام (لأضواء حقيقية تُضبط شدتها) / Follow the darkness level (for real lights whose intensity is set) */
  watch(fn: (level: number) => void): void {
    this.watchers.push(fn);
    fn(this.level);
  }

  add(material: Glowing, color: Color3): void {
    if (this.lights.some((l) => l.material === material)) return;
    this.lights.push({ material, color });
    material.emissiveColor = color.scale(this.level);
  }

  remove(material: Glowing): void {
    const i = this.lights.findIndex((l) => l.material === material);
    if (i >= 0) this.lights.splice(i, 1);
  }

  /** 0 نهار، 1 ليل كامل / 0 is day, 1 is full night */
  apply(level: number): void {
    if (Math.abs(level - this.level) < 0.005) return;
    this.level = level;
    for (const l of this.lights) l.material.emissiveColor = l.color.scale(level);
    for (const fn of this.watchers) fn(level);
  }
}

/** نصف ضلع منطقة الظلال حول الكاميرا بالنسبة لنصف قطرها، وحدودها / Shadow area half-side relative to camera radius, and its limits */
const SHADOW_SPAN = 0.9;
const SHADOW_MIN = 24;
const SHADOW_MAX = 140;

/** اسم مادة زجاج النوافذ في حزمة القرية، وضوءها الدافئ ليلًا / The village kit's window-glass material, and its warm glow at night */
const WINDOW_GLASS = 'MI_WindowGlass';
const WINDOW_LIGHT = new Color3(1, 0.7, 0.36);

export class DayNight {
  readonly lights = new NightLights();
  private fraction = 0.3;
  /** مركز الظلال (مركز نظر الكاميرا) ونصف ضلعها / Shadow centre (the camera look-at point) and half-side */
  private focus = new Vector3(0, 0, 0);
  private shadowHalf = 60;

  constructor(
    scene: Scene,
    private readonly env: Environment,
    private readonly dayLengthMinutes: number,
    private readonly worldSpan: number,
    private readonly water: Mesh | null,
  ) {
    scene.onBeforeRenderObservable.add(() => this.update(new Date()));
    // نوافذ البيوت تضيء ليلًا فتتضح المباني من بعيد / House windows light up at night so buildings read from afar
    const watch = (m: { name: string }) => {
      if (m.name.includes(WINDOW_GLASS) && 'emissiveColor' in m) this.lights.add(m as unknown as Glowing, WINDOW_LIGHT);
    };
    scene.materials.forEach(watch);
    scene.onNewMaterialAddedObservable.add(watch);
  }

  /**
   * الظلال تتبع الكاميرا في منطقة محدودة بدل العالم كله، فتبقى حادة ولا تظهر خطوط على الأرض المستوية
   * Shadows follow the camera over a limited area instead of the whole world, staying sharp with no stripes on flat ground
   */
  setFocus(x: number, z: number, cameraRadius: number): void {
    this.focus.set(x, 0, z);
    this.shadowHalf = Math.min(SHADOW_MAX, Math.max(SHADOW_MIN, cameraRadius * SHADOW_SPAN));
  }

  /** جزء اليوم الحالي: 0 منتصف الليل، 0.25 الشروق، 0.5 الظهر، 0.75 الغروب / Day fraction: 0 midnight, .25 sunrise, .5 noon, .75 sunset */
  get dayFraction(): number {
    return this.fraction;
  }

  /** حساب جزء اليوم من ساعة الجهاز أو من مدة اليوم في اللعبة / Day fraction from the device clock or the game day length */
  private fractionAt(now: Date): number {
    if (this.dayLengthMinutes <= 0) return (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86400;
    return (now.getTime() / (this.dayLengthMinutes * 60_000)) % 1;
  }

  private update(now: Date): void {
    this.fraction = this.fractionAt(now);
    const angle = (this.fraction - 0.25) * Math.PI * 2;
    const elevation = Math.sin(angle);
    const position = new Vector3(Math.cos(angle), elevation, -0.45).normalize();

    // الشمس: ترتفع وتنخفض، وتصفرّ ثم تبرتقل قرب الأفق / The sun rises and sets, turning orange near the horizon
    // الشفق ممتد حول الأفق كما في الواقع، فيبقى ضوء دافئ بعد الغروب بقليل / Twilight spans the horizon, leaving warm light just after sunset
    const daylight = smoothstep(-0.35, 0.3, elevation);
    const sunUp = smoothstep(-0.05, 0.3, elevation);
    const dusk = Math.max(0, 1 - Math.abs(elevation) / 0.25) * smoothstep(-0.22, 0, elevation);
    const { sun, ambient, sky, glow } = this.env;
    sun.direction = position.scale(-1);
    const reach = Math.min(this.worldSpan, this.shadowHalf * 4);
    sun.position = this.focus.add(position.scale(reach));
    sun.autoUpdateExtends = false;
    sun.orthoLeft = -this.shadowHalf;
    sun.orthoRight = this.shadowHalf;
    sun.orthoTop = this.shadowHalf;
    sun.orthoBottom = -this.shadowHalf;
    sun.shadowMinZ = 1;
    sun.shadowMaxZ = reach * 2;
    sun.intensity = SUN_LIGHT * sunUp;
    sun.diffuse = Color3.Lerp(LOW_SUN, NOON_SUN, smoothstep(0.05, 0.45, elevation));
    // الشمس والقمر مفعّلان دائمًا وتتغير الشدة وحدها: تفعيل ضوء أو إطفاؤه يعيد تجهيز كل المواد، فتختفي المدينة ثواني ولا يبقى إلا لون السماء
    // Sun and moon stay enabled and only their strength changes: toggling a light rebuilds every material, hiding the city for seconds behind a bare sky

    // القمر: ضوء اتجاهي مائل يقابل الشمس، فتضيء وجوه الجبال المقابلة له وتظلم الأخرى؛ والإضاءة المحيطة تبقى خافتة
    // Moon: a low directional light opposite the sun, lighting the slopes that face it; ambient stays dim for a night mood
    const night = 1 - smoothstep(-0.3, 0.15, elevation);
    const { moon } = this.env;
    moon.direction = new Vector3(Math.cos(angle) * 0.9, -MOON_HEIGHT, 0.55).normalize();
    moon.intensity = MOON_LIGHT * night;
    // الضوء المحيط يعوّض ما ينقص من الشمس والقمر، فينزل السطوع بالتدريج من الظهر إلى الليل ولا يظلم الغروب أكثر من الليل
    // Ambient makes up what sun and moon lack, so brightness falls steadily from noon to night and dusk is never darker than night
    const level = NIGHT_LEVEL + (NOON_LEVEL - NIGHT_LEVEL) * smoothstep(-0.35, 0.8, elevation);
    const direct = sun.intensity * Math.max(0, position.y) + moon.intensity * -moon.direction.y * MOON_REACH;
    ambient.intensity = Math.max(AMBIENT_LEAST, level - direct);
    ambient.diffuse = Color3.Lerp(Color3.Lerp(NIGHT_AMBIENT, DAY_AMBIENT, daylight), DUSK_AMBIENT, dusk * 0.5);
    ambient.groundColor = Color3.Lerp(NIGHT_GROUND, DAY_GROUND, daylight);

    // السماء والضباب: نهار ← لون الغروب قرب الأفق ← ليل / Sky and fog: day → dusk tint near the horizon → night
    sky.sunPosition = position.scale(100);
    sky.luminance = 0.3 + 0.7 * daylight;
    const horizon = Color3.Lerp(Color3.Lerp(NIGHT_SKY, HORIZON, daylight), DUSK_SKY, dusk * 0.55);
    const scene = sun.getScene();
    scene.fogColor = horizon;
    scene.clearColor = horizon.toColor4(1);
    // ضباب أخف ليلًا حتى لا تذوب اليابسة البعيدة في البحر / Lighter fog at night so distant land does not melt into the sea
    scene.fogDensity = this.env.fogDensity * (1 - 0.45 * night);
    if (this.water) applyWaterNight(this.water, night);

    // الإنارة تعمل تلقائيًا مع حلول الظلام وتنطفئ مع الشروق / Lights switch on with dusk and off at sunrise
    this.lights.apply(night);
    if (glow) {
      glow.intensity = 0.9 * night;
      // نهارًا لا تُرسم طبقة التوهج أصلًا / By day the glow layer is not drawn at all
      glow.isEnabled = night > 0.01;
    }
  }
}
