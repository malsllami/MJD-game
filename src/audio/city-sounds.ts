// مسؤولية الملف: تشغيل أصوات المدينة الخافتة — أصوات مستمرة تعلو وتخفت بنعومة، ونداءات متباعدة للديك والمواشي والخيل، وأدوات البناء وصرير البوابة
// File responsibility: plays the city's quiet sounds — continuous ones easing up and down, spaced calls of the rooster, livestock and horses, building tools and the gate's creak
//
// لا يبدأ الصوت إلا بعد أول لمسة كما تشترط المتصفحات، ويتوقف عند إخفاء الصفحة. / Sound starts only after the first touch, as browsers require, and stops when the page is hidden.

import type { DayHours } from '../core/day-cycle';
import type { Spot } from '../core/gate-plan';
import { adhanDue } from '../core/prayers';
import { adhanLevel, callLevels, gateLevel, loopLevels, workLevel, type Call, type Loop, type Scene } from '../core/soundscape';

const SOUNDS = `${import.meta.env.BASE_URL}sounds/`;
const LOOPS: Loop[] = ['market', 'birds', 'cart', 'flock'];
const CALLS: Call[] = ['rooster', 'sheep', 'lamb', 'cow', 'horse', 'hammer', 'saw', 'gate'];
/** حفظ اختيار الكتم في المتصفح / Where the mute choice is kept in the browser */
const STORAGE_KEY = 'nation-game:sound';
/** العلوّ العام: خلفية هادئة لا تزعج / The overall level: a calm background that never disturbs */
const MASTER = 0.3;
/** زمن التدرج بالثواني، وفترة التحديث بالميلي ثانية / Easing time in seconds, and the refresh period in milliseconds */
const EASE = 0.8;
const EVERY_MS = 300;
/** ما بين نداء وآخر، وبين جولة بناء وأخرى، بالثواني: أقل ومدى / Between one call and the next, and one round of building and the next, in seconds: least and range */
const CALL_GAP: [number, number] = [9, 14];
const WORK_GAP: [number, number] = [3, 5];
/** ما يُترك من أول الملف وآخره، لأن الترميز يضيف صمتًا قصيرًا / What is skipped at a file's ends, since encoding adds a short silence */
const TRIM = 0.06;
/** الأذان؛ تسكت أصوات المدينة كلها أثناءه، وهذا زمن سكوتها بالثواني / The adhan; all the city's sounds fall silent for it, and this is how fast, in seconds */
const ADHAN = 'adhan';
const HUSH = 0.12;

/** المشهد المسموع، والبوابة إن وُجدت / The audible scene, with the gate if there is one */
export interface AudibleCity extends Scene {
  gate: { at: Spot; open: number } | null;
  /** المساجد، ومواعيد الأذان بالساعات / The mosques, and the adhan's times in hours */
  mosques: Spot[];
  prayers: number[];
}

export class CitySounds {
  private context: AudioContext | null = null;
  /** أصوات المدينة كلها، تنخفض أثناء الأذان / All the city's sounds, lowered during the adhan */
  private master: GainNode | null = null;
  private readonly buffers = new Map<Loop | Call | typeof ADHAN, AudioBuffer>();
  private readonly loops = new Map<Loop, GainNode>();
  private enabled = localStorage.getItem(STORAGE_KEY) !== 'off';
  private nextCall = 0;
  private nextWork = 0;
  /** انفتاح البوابة في آخر تحديث / How open the gate was at the last refresh */
  private gateOpen: number | null = null;
  /** الساعة في آخر تحديث، ونهاية الأذان الجاري / The hour at the last refresh, and when the current adhan ends */
  private hour: number | null = null;
  private adhanEnds = 0;

  constructor(private readonly hours: DayHours, private readonly scene: () => AudibleCity) {
    const start = () => this.enabled && this.start();
    window.addEventListener('pointerup', start);
    window.addEventListener('keydown', start);
    document.addEventListener('visibilitychange', () => this.settle());
    window.setInterval(() => this.update(), EVERY_MS);
  }

  get on(): boolean {
    return this.enabled;
  }

  /** يشغّل الأصوات أو يكتمها ويحفظ الاختيار / Turns the sounds on or off and keeps the choice */
  toggle(): boolean {
    this.enabled = !this.enabled;
    localStorage.setItem(STORAGE_KEY, this.enabled ? 'on' : 'off');
    if (this.enabled) this.start();
    this.settle();
    return this.enabled;
  }

  /** ينشئ المشغّل ويحمّل الملفات عند أول لمسة / Creates the player and loads the files on the first touch */
  private start(): void {
    if (this.context) return this.settle();
    const context = new AudioContext();
    this.context = context;
    this.master = new GainNode(context, { gain: MASTER });
    this.master.connect(context.destination);
    for (const name of [...LOOPS, ...CALLS, ADHAN] as const) {
      void fetch(`${SOUNDS}${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((data) => context.decodeAudioData(data))
        .then((buffer) => {
          this.buffers.set(name, buffer);
          if ((LOOPS as string[]).includes(name)) this.keep(name as Loop, buffer);
        })
        .catch((err) => console.warn(`تعذّر تحميل الصوت ${name}`, err));
    }
    this.settle();
  }

  /** يعمل ما دام مفعّلًا والصفحة ظاهرة / Runs while enabled and the page is visible */
  private settle(): void {
    if (!this.context) return;
    if (this.enabled && !document.hidden) void this.context.resume();
    else void this.context.suspend();
  }

  /** صوت مستمر يبدأ صامتًا / A continuous sound, starting silent */
  private keep(name: Loop, buffer: AudioBuffer): void {
    const { context, master } = this;
    if (!context || !master) return;
    const gain = new GainNode(context, { gain: 0 });
    const source = new AudioBufferSourceNode(context, { buffer, loop: true, loopStart: TRIM, loopEnd: buffer.duration - TRIM });
    source.connect(gain).connect(master);
    source.start(0, TRIM);
    this.loops.set(name, gain);
  }

  /** صوت يُسمع مرة، بتفاوت بسيط في حدّته / A sound heard once, its pitch varying slightly */
  private call(name: Call, level: number, rate = 0.94 + Math.random() * 0.12): number {
    const { context, master } = this;
    const buffer = this.buffers.get(name);
    if (!context || !master || !buffer) return 0;
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate: rate });
    source.connect(new GainNode(context, { gain: level })).connect(master);
    source.start();
    return buffer.duration / rate;
  }

  private update(): void {
    const { context } = this;
    if (!context || context.state !== 'running') return;
    const scene = this.scene();
    const now = context.currentTime;
    const levels = loopLevels(scene, this.hours);
    for (const [name, gain] of this.loops) gain.gain.setTargetAtTime(levels[name], now, EASE);
    this.listenToGate(scene);
    // لا نداء ولا أداة بناء تبدأ أثناء الأذان / No call or building tool starts during the adhan
    if (this.callToPrayer(scene, now)) return;

    if (now >= this.nextCall) {
      const calls = Object.entries(callLevels(scene, this.hours)) as [Call, number][];
      const pick = calls[Math.floor(Math.random() * calls.length)];
      if (pick) this.call(...pick);
      this.nextCall = now + CALL_GAP[0] + Math.random() * CALL_GAP[1];
    }
    if (now >= this.nextWork) {
      const tool = Math.random() < 0.7 ? 'hammer' : 'saw';
      const level = workLevel(scene, tool);
      if (level > 0) this.nextWork = now + this.call(tool, level) + WORK_GAP[0] + Math.random() * WORK_GAP[1];
    }
  }

  /** يُرفع الأذان من أقرب مسجد حين يدخل وقته، وتسكت كل الأصوات حتى ينتهي ثم تعود؛ والمقطع نفسه يخفت تدريجيًا. يعيد true ما دام الأذان مرفوعًا / The adhan rises from the nearest mosque when its time comes, every other sound silent until it ends, then returning; the clip itself fades out. Returns true while it is being called */
  private callToPrayer(scene: AudibleCity, now: number): boolean {
    const { context, master } = this;
    const before = this.hour;
    this.hour = scene.hour;
    const buffer = this.buffers.get(ADHAN);
    if (!context || !master || !buffer) return false;
    if (before !== null && now >= this.adhanEnds && scene.mosques.length && adhanDue(before, scene.hour, scene.prayers)) {
      const source = new AudioBufferSourceNode(context, { buffer });
      source.connect(new GainNode(context, { gain: MASTER * adhanLevel(scene, scene.mosques) })).connect(context.destination);
      source.start();
      this.adhanEnds = now + buffer.duration;
    }
    const calling = now < this.adhanEnds;
    master.gain.setTargetAtTime(calling ? 0 : MASTER, now, calling ? HUSH : EASE);
    return calling;
  }

  /** صرير البوابة عند بدء حركتها فقط / The gate creaks only as it starts to move */
  private listenToGate({ gate, ...scene }: AudibleCity): void {
    const before = this.gateOpen;
    this.gateOpen = gate?.open ?? null;
    if (!gate || before === null || before === gate.open || (before > 0 && before < 1)) return;
    this.call('gate', gateLevel(scene, gate.at), GATE_RATE);
  }
}

/** صرير أبطأ وأثقل يناسب بوابة كبيرة / A slower, heavier creak to suit a big gate */
const GATE_RATE = 0.75;
