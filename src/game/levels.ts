/**
 * levels.ts — definisi 16 level: nama, langit, accent, waktu par, pad,
 * mover, hazard, laser, low-gravity, dan daftar decor/decorGlb per level.
 */
import type { DecorKind } from '../world/decor';
import type { SkyPresetName } from '../world/sky';

export interface MoverConfig {
  name: string;
  /** Axis in Three.js coords: 'x' lateral, 'y' vertical, 'z' course depth. */
  axis: 'x' | 'y' | 'z';
  /** Half-amplitude of travel in metres. */
  distance: number;
  /** Angular speed rad/s (max platform speed = distance * speed). */
  speed: number;
  phase: number;
}

export interface LaserConfig {
  period: number;
  onTime: number;
  phase: number;
}

export interface LevelConfig {
  id: string;
  name: string;
  sub: string;
  glb: string;
  /** Par time in seconds for 2 stars; 3 stars at 0.7x par. */
  parTime: number;
  /** Accent colour for level-select cards / UI. */
  accent: string;
  /** Atmosfer langit level ini (Sky.ts SKY_PRESETS); kosong = redDusk. */
  sky?: SkyPresetName;
  /** Per-level momentum ceiling (spec §6.1 anti-overshoot table). */
  momentumCap?: number;
  movers: MoverConfig[];
  jumpPads: Record<string, number>;
  boostPads: Record<string, { speed: number; dir: [number, number, number] }>;
  hazards: Record<string, { speed: number }>;
  /** Gravity scale inside named trigger volumes (lowgrav_*). */
  lowGrav?: Record<string, number>;
  /** Timed laser gates (laser_*). */
  lasers?: Record<string, LaserConfig>;
  /** Prop dekoratif dari kode (Decor.ts, tanpa collider); pos = titik tanah [x,y,z]. */
  decor?: { kind: DecorKind; pos: [number, number, number]; rotY?: number; scale?: number }[];
  /** External decor GLBs (CC0, in public/decor): height-normalized, no colliders. */
  decorGlb?: { url: string; pos: [number, number, number]; rotY?: number; height: number }[];
}

const FWD: [number, number, number] = [0, 0, -1]; // course forward in Three.js coords

export const LEVELS: LevelConfig[] = [
  {
    id: 'l1',
    name: 'Rooftop Run',
    sub: 'Dasar: lompat, double jump, wall-run pertama',
    glb: 'level1.glb',
    parTime: 75,
    accent: '#ff6a1a',
    decorGlb: [
      { url: 'decor-sculta/radar.glb', pos: [-11, -5, -36], rotY: 0.7, height: 6.2 },
      { url: 'decor-kenney/roads/glb/light-curved.glb', pos: [10.5, -5, -52], rotY: 0.4, height: 5 },
      { url: 'decor-kenney/roads/glb/light-curved.glb', pos: [-12, -5, -30], rotY: 0.5, height: 5 },
      { url: 'decor-pp/roof-antenna-quaternius.glb', pos: [-11, -5, -34], rotY: 0.4, height: 8 },
      { url: 'decor-kenney/suburban/glb/planter.glb', pos: [11, -5, -20], rotY: 0.8, height: 1.5 },
      { url: 'decor-kenney/commercial/glb/building-a.glb', pos: [-13.5, -5, -45], rotY: 0.3, height: 15 },
    ],
    sky: 'goldenDawn',
    decor: [
      { kind: 'antenna', pos: [-10, -5, -28], rotY: 0.6 },
      { kind: 'palm', pos: [9.5, -5, -16], rotY: 2.2 },
      { kind: 'crane', pos: [-12, -5, -44], rotY: 0.5 },
      { kind: 'tank', pos: [11, -5, -62], rotY: 0.3 },
    ],
    momentumCap: 1.35,
    movers: [],
    jumpPads: { jumppad_1: 10.5 },
    boostPads: { boost_1: { speed: 12, dir: FWD } },
    hazards: {},
  },
  {
    id: 'l2',
    name: 'Wall City',
    sub: 'Wall-run panjang, ferry, launch pad, hazard berputar',
    glb: 'level2.glb',
    parTime: 95,
    accent: '#ffb03a',
    decorGlb: [
      { url: 'decor-kenney/roads/glb/light-curved.glb', pos: [-10.5, -5, -38], rotY: 0.5, height: 5 },
      { url: 'decor-kenney/roads/glb/light-curved.glb', pos: [-11, -5, -44], rotY: 0.5, height: 3 },
      { url: 'decor-kenney/roads/glb/traffic-light.glb', pos: [10.5, -5, -46], rotY: 0.2, height: 4 },
      { url: 'decor-kenney/suburban/glb/planter.glb', pos: [9, -5, -50], rotY: 0.0, height: 1.2 },
      { url: 'decor-sculta/crane.glb', pos: [12, -5, -58], rotY: -0.5, height: 11.9 },
      { url: 'decor-kenney/commercial/glb/building-skyscraper-a.glb', pos: [13.5, -5, -50], rotY: -0.2, height: 17 },
    ],
    sky: 'redDusk',
    decor: [
      { kind: 'billboard', pos: [11, -5, -52], rotY: -1.35 },
      { kind: 'watertower', pos: [-12, -5, -66] },
      { kind: 'lamp', pos: [-10, -5, -34], rotY: 0 },
      { kind: 'acunit', pos: [10, -5, -72], rotY: 0.8 },
    ],
    momentumCap: 1.5,
    movers: [{ name: 'mover_1', axis: 'z', distance: 3.0, speed: 0.55, phase: 0 }],
    jumpPads: { jumppad_1: 11.5 },
    boostPads: { boost_1: { speed: 12, dir: FWD } },
    hazards: { hazard_1: { speed: 1.4 } },
  },
  {
    id: 'l3',
    name: 'Sky Tower',
    sub: 'Launch tower, shaft wall-jump, lift, boost corridor',
    glb: 'level3.glb',
    parTime: 115,
    accent: '#b18cff',
    decorGlb: [
      { url: 'decor-sculta/radar.glb', pos: [-12, -5, -52], rotY: 1.2, height: 6.2 },
      { url: 'decor-sculta/watertower.glb', pos: [12, -5, -30], rotY: 0.4, height: 10.2 },
      { url: 'decor-kenney/commercial/glb/building-b.glb', pos: [-13.5, -5, -40], rotY: 0.5, height: 14 },
    ],
    sky: 'noonBright',
    decor: [
      { kind: 'antenna', pos: [-11, -5, -40], rotY: 1.1 },
      { kind: 'lamp', pos: [10, -5, -24] },
      { kind: 'watertower', pos: [12, -5, -58], rotY: 0.6 },
      { kind: 'palm', pos: [-11, -5, -66], rotY: 1.4 },
    ],
    momentumCap: 1.65,
    movers: [{ name: 'mover_1', axis: 'y', distance: 2.6, speed: 0.55, phase: 0 }],
    jumpPads: { jumppad_1: 13 },
    boostPads: {
      boost_1: { speed: 12, dir: FWD },
      boost_2: { speed: 14, dir: FWD },
    },
    hazards: { hazard_1: { speed: 1.8 } },
  },
  {
    id: 'l4',
    name: 'Ferry Convoy',
    sub: 'Timing naik feri silang dan lift, lompat antar platform',
    glb: 'level4.glb',
    parTime: 100,
    accent: '#ffd23a',
    decorGlb: [
      { url: 'decor-sculta/crane.glb', pos: [-12, -5, -52], rotY: 0.7, height: 11.9 },
      { url: 'decor-kenney/commercial/glb/building-skyscraper-b.glb', pos: [13.5, -5, -45], rotY: 0.1, height: 16 },
    ],
    sky: 'overcast',
    decor: [
      { kind: 'palm', pos: [-10, -5, -30], rotY: 0.8 },
      { kind: 'acunit', pos: [10.5, -5, -58], rotY: -1.2 },
      { kind: 'billboard', pos: [11, -5, -40], rotY: -1.3 },
      { kind: 'lamp', pos: [-10, -5, -52], rotY: 0.4 },
    ],
    momentumCap: 1.4,
    movers: [
      { name: 'mover_1', axis: 'z', distance: 3.5, speed: 0.5, phase: 0 },
      { name: 'mover_2', axis: 'x', distance: 3.5, speed: 0.45, phase: 1.2 },
      { name: 'mover_3', axis: 'y', distance: 1.4, speed: 0.5, phase: 0 },
    ],
    jumpPads: {},
    boostPads: {},
    hazards: {},
  },
  {
    id: 'l5',
    name: 'Boost Rush',
    sub: 'Level kecepatan: rantai boost, gap jauh seimbang laju',
    glb: 'level5.glb',
    parTime: 85,
    accent: '#35e0ff',
    decorGlb: [
      { url: 'decor-kenney/industrial/glb/solar-panel-portrait.glb', pos: [-8.5, -5, -26], rotY: -0.9, height: 3.1 },
      { url: 'decor-kenney/roads/glb/dumpster.glb', pos: [-10, -5, -30], rotY: 0.3, height: 2.5 },
      { url: 'decor-kenney/industrial/glb/water-tower.glb', pos: [11, -5, -34], rotY: 0.6, height: 5 },
      { url: 'decor-sculta/watertower.glb', pos: [12, -5, -64], rotY: -0.8, height: 10.2 },
      { url: 'decor-kenney/commercial/glb/building-a.glb', pos: [-13.5, -5, -55], rotY: -0.4, height: 15 },
    ],
    sky: 'neonDusk',
    decor: [
      { kind: 'billboard', pos: [-11, -5, -48], rotY: 1.4 },
      { kind: 'antenna', pos: [12, -5, -72], rotY: 0.4 },
      { kind: 'tank', pos: [-12, -5, -34], rotY: 0.7 },
      { kind: 'lamp', pos: [10, -5, -58], rotY: -0.3 },
    ],
    momentumCap: 1.85,
    movers: [],
    jumpPads: {},
    boostPads: {
      boost_1: { speed: 12, dir: FWD },
      boost_2: { speed: 16, dir: FWD },
      boost_3: { speed: 16, dir: FWD },
      boost_4: { speed: 15, dir: FWD },
    },
    hazards: {},
  },
  {
    id: 'l6',
    name: 'Moon Bounce',
    sub: 'Zona gravitasi rendah dan spring pad, melayang jauh',
    glb: 'level6.glb',
    parTime: 105,
    accent: '#7dffb0',
    decorGlb: [
      { url: 'decor-sculta/watertower.glb', pos: [12, -5, -58], rotY: -0.6, height: 10.2 },
      { url: 'decor-kenney/commercial/glb/building-skyscraper-a.glb', pos: [13.5, -5, -40], rotY: 0.2, height: 16 },
    ],
    sky: 'moonlit',
    decor: [
      { kind: 'palm', pos: [10, -5, -26], rotY: 2.8 },
      { kind: 'lamp', pos: [-10, -5, -44] },
      { kind: 'antenna', pos: [-11, -5, -36], rotY: 0.9 },
      { kind: 'watertower', pos: [12, -5, -64], rotY: -0.5 },
    ],
    momentumCap: 1.65,
    movers: [],
    jumpPads: { jumppad_1: 7, jumppad_2: 12 },
    boostPads: {},
    hazards: {},
    lowGrav: { lowgrav_1: 0.35, lowgrav_2: 0.45 },
  },
  {
    id: 'l7',
    name: 'Hazard Clock',
    sub: 'Timing murni: sweeper, gerbang laser, platform runtuh',
    glb: 'level7.glb',
    parTime: 110,
    accent: '#ff4d6d',
    decorGlb: [
      { url: 'decor-sculta/radar.glb', pos: [11, -5, -44], rotY: -0.8, height: 6.2 },
      { url: 'decor-kenney/commercial/glb/building-b.glb', pos: [-13.5, -5, -55], rotY: 0.6, height: 14 },
    ],
    sky: 'stormAmber',
    decor: [
      { kind: 'watertower', pos: [12, -5, -52] },
      { kind: 'billboard', pos: [-11, -5, -70], rotY: 1.5 },
      { kind: 'lamp', pos: [10, -5, -30], rotY: 0.2 },
      { kind: 'antenna', pos: [-12, -5, -44], rotY: 1.3 },
    ],
    momentumCap: 1.45,
    movers: [],
    jumpPads: {},
    boostPads: {},
    hazards: {
      hazard_1: { speed: 1.1 },
      hazard_2: { speed: 1.7 },
    },
    lasers: {
      laser_1: { period: 2.4, onTime: 1.5, phase: 0 },
      laser_2: { period: 2.4, onTime: 1.5, phase: 1.2 },
    },
  },
  {
    id: 'l8',
    name: 'Spiral Menara Air',
    sub: 'Dua putaran spiral menara air, wall-jump panel, boost keluar',
    glb: 'level8.glb',
    parTime: 95,
    accent: '#38b6ff',
    decorGlb: [
      { url: 'decor-sculta/radar.glb', pos: [-11, -5, -30], rotY: 0.9, height: 6.2 },
      { url: 'decor-sculta/crane.glb', pos: [12, -5, -66], rotY: 0.8, height: 11.9 },
      { url: 'decor-kenney/commercial/glb/building-skyscraper-c.glb', pos: [13.5, -5, -50], rotY: -0.3, height: 17 },
    ],
    sky: 'goldenDawn',
    decor: [
      { kind: 'antenna', pos: [-10, -5, -38], rotY: 0.9 },
      { kind: 'palm', pos: [10, -5, -58], rotY: 1.7 },
      { kind: 'billboard', pos: [-12, -5, -52], rotY: 1.4 },
      { kind: 'crane', pos: [12, -5, -70], rotY: -0.6 },
    ],
    momentumCap: 1.35,
    movers: [],
    jumpPads: {},
    boostPads: { boost_1: { speed: 12, dir: FWD } },
    hazards: {},
  },
  {
    id: 'l9',
    name: 'Sirkuit Ring Boost',
    sub: 'Rantai boost menembus ring gate, slide di bawah laser',
    glb: 'level9.glb',
    parTime: 60,
    accent: '#2ee6c8',
    decorGlb: [
      { url: 'decor-kenney/suburban/glb/planter.glb', pos: [9, -5, -34], rotY: 0.3, height: 0.8 },
      { url: 'decor-sculta/radar.glb', pos: [-11, -5, -58], rotY: 1.0, height: 6.2 },
      { url: 'decor-kenney/commercial/glb/building-a.glb', pos: [-13.5, -5, -45], rotY: 0.4, height: 15 },
    ],
    sky: 'neonDusk',
    decor: [
      { kind: 'lamp', pos: [-9, -5, -30] },
      { kind: 'billboard', pos: [11, -5, -66], rotY: -1.4 },
      { kind: 'tank', pos: [-11, -5, -46], rotY: 1.0 },
      { kind: 'palm', pos: [11, -5, -56], rotY: 2.0 },
    ],
    momentumCap: 1.85,
    movers: [],
    jumpPads: {},
    boostPads: {
      boost_1: { speed: 12, dir: FWD },
      boost_2: { speed: 13, dir: FWD },
      boost_3: { speed: 14, dir: FWD },
      boost_4: { speed: 15, dir: FWD },
    },
    hazards: { hazard_1: { speed: 1.0 } },
    lasers: { laser_1: { period: 3.0, onTime: 2.0, phase: 0 } },
  },
  {
    id: 'l10',
    name: 'Taman Bulan',
    sub: 'Taman observatorium: melayang gravitasi rendah antar atap',
    glb: 'level10.glb',
    parTime: 85,
    accent: '#9be7ff',
    decorGlb: [
      { url: 'decor-kenney/roads/glb/light-curved.glb', pos: [11, -5, -56], rotY: -0.7, height: 5 },
      { url: 'decor-sculta/observatory.glb', pos: [-11, -5, -20], rotY: -0.5, height: 5.3 },
      { url: 'decor-kenney/commercial/glb/building-skyscraper-a.glb', pos: [13.5, -5, -45], rotY: -0.2, height: 16 },
    ],
    sky: 'auroraNight',
    decor: [
      { kind: 'palm', pos: [-10, -5, -20], rotY: 0.5 },
      { kind: 'watertower', pos: [12, -5, -48] },
      { kind: 'lamp', pos: [10, -5, -34], rotY: -0.4 },
      { kind: 'antenna', pos: [-12, -5, -58], rotY: 0.7 },
    ],
    momentumCap: 1.65,
    movers: [],
    jumpPads: {},
    boostPads: {},
    hazards: { hazard_1: { speed: 0.9 } },
    lowGrav: { lowgrav_1: 0.35, lowgrav_2: 0.45 },
  },
  {
    id: 'l11',
    name: 'Wind Bed',
    sub: 'Istirahat: tenang, tanpa chaos',
    glb: 'level11.glb',
    parTime: 120,
    accent: '#7dd3fc',
    sky: 'overcast',
    decor: [],
    momentumCap: 1.3,
    movers: [],
    jumpPads: {},
    boostPads: {},
    hazards: {},
  },
  {
    id: 'l12',
    name: 'Pinball Dinding',
    sub: 'Wall-jump bolak-balik antar panel oranye — sengaja tanpa jumppad',
    glb: 'level12.glb',
    parTime: 110,
    accent: '#ff6b35',
    decorGlb: [
      { url: 'decor-kenney/roads/glb/light-curved.glb', pos: [10.5, -5, -35], rotY: 0.4, height: 5 },
      { url: 'decor-kenney/commercial/glb/building-a.glb', pos: [-13.5, -5, -55], rotY: 0.3, height: 15 },
    ],
    sky: 'redDusk',
    decor: [
      { kind: 'antenna', pos: [-10, -5, -28], rotY: 0.6 },
      { kind: 'watertower', pos: [11, -5, -62] },
      { kind: 'lamp', pos: [-10, -5, -48], rotY: 0.2 },
    ],
    momentumCap: 1.35,
    movers: [],
    jumpPads: {},
    boostPads: {},
    hazards: {},
  },
  {
    id: 'l13',
    name: 'Relai Feri',
    sub: 'Lima feri berphase — tunggu momen transfernya, jangan lompat nekat',
    glb: 'level13.glb',
    parTime: 105,
    accent: '#ffbe0b',
    decorGlb: [
      { url: 'decor-kenney/roads/glb/traffic-light.glb', pos: [11, -5, -31], rotY: 0.2, height: 4 },
      { url: 'decor-kenney/commercial/glb/building-skyscraper-b.glb', pos: [13.5, -5, -55], rotY: 0.1, height: 16 },
    ],
    sky: 'noonBright',
    decor: [
      { kind: 'palm', pos: [-10, -5, -25], rotY: 0.8 },
      { kind: 'acunit', pos: [10, -5, -45], rotY: -1.2 },
      { kind: 'billboard', pos: [11, -5, -62], rotY: -1.3 },
    ],
    momentumCap: 1.4,
    movers: [
      { name: 'mover_1', axis: 'z', distance: 2.5, speed: 0.55, phase: 0 },
      { name: 'mover_2', axis: 'x', distance: 3.5, speed: 0.5, phase: 1.2 },
      { name: 'mover_3', axis: 'y', distance: 2.2, speed: 0.55, phase: 0.6 },
      { name: 'mover_4', axis: 'z', distance: 2.5, speed: 0.6, phase: 0 },
      { name: 'mover_5', axis: 'z', distance: 2.5, speed: 0.6, phase: 3.1416 },
    ],
    jumpPads: {},
    boostPads: {},
    hazards: {},
  },
  {
    id: 'l14',
    name: 'Gauntlet Melayang',
    sub: 'Gravitasi rendah × laser × platform runtuh — tiga timer sekaligus',
    glb: 'level14.glb',
    parTime: 130,
    accent: '#64dfdf',
    decorGlb: [
      { url: 'decor-kenney/suburban/glb/tree-large.glb', pos: [10.5, -5, -30], rotY: 0.5, height: 4 },
      { url: 'decor-kenney/roads/glb/light-curved.glb', pos: [-10.5, -5, -55], rotY: -0.3, height: 5 },
      { url: 'decor-kenney/commercial/glb/building-skyscraper-a.glb', pos: [13.5, -5, -65], rotY: 0.2, height: 16 },
    ],
    sky: 'moonlit',
    decor: [
      { kind: 'palm', pos: [-10, -5, -22], rotY: 2.8 },
      { kind: 'lamp', pos: [-10, -5, -45] },
      { kind: 'antenna', pos: [11, -5, -75], rotY: 0.9 },
    ],
    momentumCap: 1.5,
    movers: [],
    jumpPads: {},
    boostPads: {},
    hazards: {},
    lowGrav: { lowgrav_1: 0.35, lowgrav_2: 0.45, lowgrav_3: 0.35, lowgrav_4: 0.45 },
    lasers: {
      laser_1a: { period: 4.0, onTime: 2.2, phase: 0 },
      laser_1b: { period: 4.0, onTime: 2.2, phase: 0 },
      laser_1c: { period: 4.0, onTime: 2.2, phase: 0 },
      laser_2a: { period: 4.4, onTime: 2.4, phase: 0 },
      laser_2b: { period: 4.4, onTime: 2.4, phase: 0 },
      laser_2c: { period: 4.4, onTime: 2.4, phase: 0 },
    },
  },
  {
    id: 'l15',
    name: 'Turun Angin',
    sub: 'Mulai di puncak 14 meter, turun antar atap — checkpoint di setiap jatuhan',
    glb: 'level15.glb',
    parTime: 95,
    accent: '#ffb703',
    decorGlb: [
      { url: 'decor-kenney/industrial/glb/water-tower.glb', pos: [11, -5, -35], rotY: 0.6, height: 5 },
      { url: 'decor-kenney/roads/glb/light-curved.glb', pos: [-10.5, -5, -60], rotY: 0.3, height: 5 },
      { url: 'decor-kenney/commercial/glb/building-a.glb', pos: [-13.5, -5, -50], rotY: -0.4, height: 15 },
    ],
    sky: 'goldenDawn',
    decor: [
      { kind: 'tank', pos: [-11, -5, -28], rotY: 0.7 },
      { kind: 'acunit', pos: [10, -5, -55], rotY: -0.3 },
      { kind: 'watertower', pos: [12, -5, -70] },
    ],
    momentumCap: 1.5,
    movers: [],
    jumpPads: {},
    boostPads: {
      boost_1: { speed: 14, dir: FWD },
      boost_2: { speed: 13, dir: FWD },
      boost_3: { speed: 16, dir: FWD },
    },
    hazards: {},
    lasers: {
      laser_1: { period: 3.4, onTime: 2.2, phase: 0 },
    },
  },
  {
    id: 'l16',
    name: 'Puncak Badai',
    sub: 'Finale enam babak: dinding, feri, boost, laser terapung, turun, lalu dinding-gravitasi',
    glb: 'level16.glb',
    parTime: 160,
    accent: '#c77dff',
    decorGlb: [
      { url: 'decor-kenney/roads/glb/light-curved.glb', pos: [-10.5, -5, -70], rotY: 0.4, height: 5 },
      { url: 'decor-kenney/roads/glb/traffic-light.glb', pos: [10.5, -5, -100], rotY: -0.2, height: 4 },
      { url: 'decor-kenney/commercial/glb/building-skyscraper-c.glb', pos: [13.5, -5, -90], rotY: -0.3, height: 17 },
    ],
    sky: 'stormAmber',
    decor: [
      { kind: 'antenna', pos: [-11, -5, -60], rotY: 0.9 },
      { kind: 'watertower', pos: [-11, -5, -85] },
      { kind: 'crane', pos: [12, -5, -110], rotY: -0.6 },
    ],
    momentumCap: 1.65,
    movers: [
      { name: 'mover_1', axis: 'z', distance: 2.5, speed: 0.6, phase: 0 },
      { name: 'mover_2', axis: 'y', distance: 1.8, speed: 0.6, phase: 1.51 },
    ],
    jumpPads: {},
    boostPads: {
      boost_1: { speed: 14, dir: FWD },
      boost_2: { speed: 13, dir: FWD },
    },
    hazards: {},
    lowGrav: { lowgrav_f: 0.45, lowgrav_wf: 0.35 },
    lasers: {
      laser_1a: { period: 4.4, onTime: 2.4, phase: 0 },
      laser_1b: { period: 4.4, onTime: 2.4, phase: 0 },
      laser_1c: { period: 4.4, onTime: 2.4, phase: 0 },
    },
  },
];

export function starsForTime(level: LevelConfig, timeSec: number): number {
  if (timeSec <= level.parTime * 0.7) return 3;
  if (timeSec <= level.parTime) return 2;
  return 1;
}
