import { sampleWind } from "../../../packages/atmosphere/src/index";
import type { ScreenGeometry, WindowGeometry } from "@patico/platform";
import { projectWindows, nearestLedge, landingLedge } from "./window-navigation";
import type { Ledge, ClimbRoute } from "./window-navigation";
/* Patico: bounded autonomous companion ecosystem. All coordinates are logical pixels. */
type Kind = "duck" | "goose" | "duckling" | "ninja" | "samurai" | "robot" | "human";
type State = "held" | "treeApproach" | "treeChop" | "communityApproach" | "communityWork" | "enter" | "walk" | "idle" | "social" | "talk" | "fly" | "land" | "approach" | "work" | "lay" | "hatch" | "leave" | "cross" | "windowApproach" | "ladderBuild" | "climb" | "windowMount" | "windowDescend" | "windowWalk" | "windowRest" | "windowExit" | "windowLand" | "fall";
type Edge = "left" | "right" | "bottom";
type Actor = {
  screen: string; destination: string; id: number; kind: Kind; state: State; x: number; y: number; dir: number;
  speed: number; age: number; lifespan: number; timer: number;
  targetX: number; targetY: number; flightTime: number;
  edge: Edge; bottomX: number; houseId: number; partnerId: number;
  strideDistance: number; moving: boolean;
  laid: boolean; growth: number; layAt: number; socialCooldown: number;
  support: string; supportX: number; supportY: number; side: -1 | 1;
  ladder?: { x: number; bottom: number; support: string; side: -1 | 1 };
  navCooldown: number; vy: number;
  activity: string; activityCooldown: number;
};
type BuildingKind = "classic" | "japanese" | "medieval" | "farm" | "stable" | "coop" | "church" | "mill" | "workshop";
const BUILDINGS: readonly BuildingKind[] = ["classic", "japanese", "medieval", "farm", "stable", "coop", "church", "mill", "workshop"];
type House = {
  kind: BuildingKind; crop?: number; growth?: number;
  screen: string; id: number; fraction: number; stage: number;
  mode: "build" | "standing" | "dismantle"; elapsed: number;
  work: number; worker: number; wait: number;
};
type Tree = { screen: string; x: number; growth: number; fall?: number; direction?: number };
type Egg = { screen: string; x: number; elapsed: number; incubation: number };
const SIZE = 32;
// A bottom taskbar is a physical platform, not part of the walking surface.
function floorBottom(screen: ScreenGeometry): number {
  return clamp((screen.workArea.y + screen.workArea.height - screen.bounds.y) / screen.scaleFactor, 0, screen.bounds.height / screen.scaleFactor);
}
const MARGIN = 12;
const MAX_ADULTS = 6;
const MAX_DUCKS = 2;
const MAX_GEESE = 3;
const MAX_DUCKLINGS = 2;
const MAX_PEOPLE = 4;
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
const between = (a: number, b: number): number => rand(Math.min(a, b), Math.max(a, b));
const isPerson = (k: Kind): boolean => k === "human" || k === "ninja" || k === "samurai" || k === "robot";
const canFly = (k: Kind): boolean => k === "duck" || k === "goose";
const personKinds: readonly Kind[] = ["human", "ninja", "samurai", "robot"];
const choose = <T,>(values: readonly T[], fallback: T): T =>
  values[Math.floor(Math.random() * values.length)] ?? fallback;

export class DesktopScene {
  private screens: readonly ScreenGeometry[] = [];
  private activeScreen = "";
  private windowSnapshot: readonly WindowGeometry[] = [];
  private geometry = new Map<string, ReturnType<typeof projectWindows>>();
  public setWindows(windows: readonly WindowGeometry[]): void {
    if (windows === this.windowSnapshot) return;
    this.windowSnapshot = windows;
    this.project();
  }
  private project(): void {
    this.geometry.clear();
    for (const s of this.screens) this.geometry.set(s.id, projectWindows(s,this.windowSnapshot,SIZE));
  }
  private ledges(a: Actor): readonly Ledge[] { return this.geometry.get(a.screen)?.ledges ?? []; }
  private routes(a: Actor): readonly ClimbRoute[] { return this.geometry.get(a.screen)?.climbs ?? []; }
  private select(id: string): void {
    const screen = this.screens.find(s => s.id === id);
    if (!screen) return;
    this.activeScreen = id;
    this.width = screen.bounds.width / screen.scaleFactor;
    this.height = screen.bounds.height / screen.scaleFactor;
  }
  public configure(screens: readonly ScreenGeometry[]): void {
    if (!screens.length) return;
    const previous = this.screens;
    this.screens = screens;
    this.project();
    const first = screens[0]!;
    for (const a of this.actors) {
      const old = previous.find(s => s.id === a.screen);
      const next = screens.find(s => s.id === a.screen) ?? first;
      if (!old || old.id !== next.id || JSON.stringify(old.bounds) !== JSON.stringify(next.bounds) || old.scaleFactor !== next.scaleFactor || floorBottom(old) !== floorBottom(next)) {
        a.screen = next.id; a.destination = ""; this.select(next.id);
        a.x = clamp(a.x, 0, Math.max(0, this.width - SIZE)); a.y = this.ground();
        this.releaseHouse(a); this.resetNavigation(a); this.walk(a);
      }
    }
    for (const a of this.actors) if (a.destination && !screens.some(s => s.id === a.destination)) {
      a.destination = "";
      this.select(a.screen);
      if (a.state === "fly") this.flightTarget(a);
      else if (a.state === "cross") { a.x = clamp(a.x,0,Math.max(0,this.width-SIZE)); this.walk(a); }
    }
    for (const h of this.houses) if (!screens.some(s => s.id === h.screen)) h.screen = first.id;
    if (screens.length > 1 && previous.length <= 1 && this.houses[1]!.stage === 0) this.houses[1]!.screen = screens[1]!.id;
    for (const e of this.eggs) { if (!screens.some(s => s.id === e.screen)) e.screen = first.id; this.select(e.screen); e.x = clamp(e.x, 0, Math.max(0,this.width-12)); }
    this.trees = this.trees.filter(t => {
      const m = screens.find(v => v.id === t.screen);
      return m !== undefined && t.x >= 24 && t.x <= m.bounds.width/m.scaleFactor-24 && floorBottom(m)>=80;
    });
    this.select(first.id);
  }
  private drawAtmosphere(c: CanvasRenderingContext2D, time: number): void {
    const width = this.width, height = this.height;
    if (width < 64 || height < 160 || !Number.isFinite(time)) return;
    const screen = this.screens.find(s => s.id === this.activeScreen);
    const origin = screen?.bounds.x ?? 0;
    const count = Math.min(18, Math.max(3, Math.floor(width * height / 110000)));
    const span = width + 40;
    const band = Math.max(1, height * 0.65 - 20);
    c.save();
    for (let i = 0; i < count; i++) {
      const phase = i * 2.399963 + origin * 0.001;
      const wind = sampleWind(time, origin + i * 97);
      // Analytic motion: no per-frame allocation of persistent particles or RNG changes.
      const travel = time * (9 + i % 5) + 34 * Math.sin(time * 0.19 + phase) + 12 * Math.sin(time * 0.7 + phase);
      const x = Math.floor(((i * 137 + travel) % span + span) % span - 20);
      const y = Math.floor(((i * 83 + time * (4 + i % 3) + 8 * Math.sin(time * 0.4 + phase)) % band + band) % band + 10);
      c.globalAlpha = 0.55;
      if (i % 3 === 0) {
        c.fillStyle = "#b5c9d3";
        c.fillRect(x, y, 2 + Math.floor(Math.abs(wind.x) / 12), 1);
      } else {
        c.fillStyle = i % 2 === 0 ? "#91a653" : "#b68b46";
        const flip = Math.sin(time * 2 + phase) >= 0 ? 1 : -1;
        c.fillRect(x, y, 3, 2);
        c.fillRect(x + flip, y - 1, 2, 1);
        c.fillStyle = "#74623b";
        c.fillRect(x - flip, y + 2, 1, 1);
      }
    }
    c.restore();
  }
  public frame() { return { actors: this.actors, eggs: this.eggs, houses: this.houses, trees: this.trees, time: this.lastTime ?? 0 }; }
  public paintFrame(context: CanvasRenderingContext2D, id: string, frame: ReturnType<DesktopScene["frame"]>, alreadyCleared = false): void {
    this.select(id);
    if (!alreadyCleared) context.clearRect(0,0,this.width,this.height);
    this.drawAtmosphere(context, frame.time);
    for (const t of frame.trees ?? []) if (t.screen === id) this.drawTree(context,t);
    for (const h of frame.houses) if (h.screen === id) this.drawHouse(context,h,frame.time);
    for (const e of frame.eggs) if (e.screen === id) this.drawEgg(context,e);
    for (const a of frame.actors) if (a.screen === id) this.drawLadder(context,a);
    for (const a of frame.actors) {
      const source = this.screens.find(s => s.id === a.screen);
      const target = this.screens.find(s => s.id === id);
      if (!source || !target) continue;
      const x = (source.bounds.x + a.x * source.scaleFactor - target.bounds.x) / target.scaleFactor;
      const y = (source.bounds.y + a.y * source.scaleFactor - target.bounds.y) / target.scaleFactor;
      const scale = source.scaleFactor / target.scaleFactor;
      if (x + SIZE*scale < 0 || y + SIZE*scale < 0 || x > this.width || y > this.height) continue;
      context.save(); context.translate(x,y); context.scale(scale,scale);
      this.drawActor(context,{...a,x:0,y:0},frame.time); context.restore();
    }
  }
  private trees: Tree[] = [];
  private treeSpawnIn = 3;
  private updateTrees(dt: number): void {
    for (const tree of this.trees) {
      if (tree.fall !== undefined) {
        tree.fall += dt;
        if (tree.fall >= 1.5) this.resources.materials = Math.min(100,this.resources.materials+3);
      } else tree.growth = Math.min(1, tree.growth + dt / 60);
    }
    this.trees = this.trees.filter(t => t.fall === undefined || t.fall < 1.5);
    this.treeSpawnIn -= dt;
    if (this.treeSpawnIn > 0) return;
    this.treeSpawnIn = 12;
    if (this.trees.length >= 12) return;
    for (const screen of this.screens) {
      const width = screen.bounds.width / screen.scaleFactor;
      if (width < 120 || floorBottom(screen) < 80 || this.trees.filter(t => t.screen === screen.id).length >= 4) continue;
      for (let x = 24; x <= width - 24; x += 48) {
        if (this.trees.some(t => t.screen === screen.id && Math.abs(t.x-x)<48)) continue;
        if (this.houses.some(h => h.screen === screen.id && Math.abs(clamp(width*h.fraction-32,0,Math.max(0,width-64))+32-x)<72)) continue;
        this.trees.push({screen:screen.id,x,growth:0});
        return;
      }
    }
  }
  private seekTree(a: Actor): boolean {
    if (!isPerson(a.kind) || a.activityCooldown > 0 || a.age + 8 >= a.lifespan) return false;
    const tree = this.trees.filter(t => t.screen === a.screen && t.growth >= 1 && t.fall === undefined &&
      !this.actors.some(b => b.id !== a.id && b.screen === t.screen && (b.state === "treeApproach" || b.state === "treeChop") && b.supportX === t.x))
      .sort((l,r) => Math.abs(l.x-a.x-16)-Math.abs(r.x-a.x-16))[0];
    if (!tree) return false;
    a.supportX = tree.x;
    a.targetX = clamp(tree.x < a.x+16 ? tree.x+5 : tree.x-SIZE-5,0,Math.max(0,this.width-SIZE));
    a.state = "treeApproach"; a.timer = Math.abs(a.targetX-a.x)/Math.max(1,a.speed)+5;
    return true;
  }
  private drawTree(c: CanvasRenderingContext2D, tree: Tree): void {
    const x = Math.round(tree.x), y = Math.floor(this.floor());
    const h = 4 + Math.floor(tree.growth * 38);
    const w = 3 + Math.floor(tree.growth * 13);
    c.save();
    if (tree.fall !== undefined) {
      c.translate(x,y); c.rotate((tree.direction ?? 1)*Math.PI/2*Math.min(1,tree.fall/1.2)**2); c.translate(-x,-y);
    }
    c.fillStyle = "#805333";
    c.fillRect(x-1,y-h,3,h);
    c.fillStyle = "#397b45";
    c.fillRect(x-w,y-h-w,w*2+1,w+3);
    c.fillStyle = "#69a957";
    c.fillRect(x-Math.floor(w/2),y-h-w-3,w,Math.max(3,w));
    c.restore();
  }
  private accumulatedTime = 0;
  public saveState(): string {
    return JSON.stringify({version:1, populationTarget:this.populationTarget, populationCapacity:this.populationCapacity, movementMultiplier:this.movementMultiplier, elapsed:this.accumulatedTime, serial:this.serial,
      spawnIn:this.spawnIn, nextBuilding:this.nextBuilding, resources:this.resources,
      actors:this.actors.map(a=>({...a,support:"",supportX:0,supportY:0,destination:""})),
      eggs:this.eggs,houses:this.houses,trees:this.trees,treeSpawnIn:this.treeSpawnIn});
  }
  public validateState(text: string): boolean {
    return this.restoreState(text, false);
  }

  public restoreState(text: string, commit = true): boolean {
    if (!this.screens.length || text.length > 65536) return false;
    try {
      const s = JSON.parse(text) as {version:number;populationTarget?:number;populationCapacity?:number;movementMultiplier?:number;elapsed:number;serial:number;spawnIn:number;nextBuilding:number;resources:{grain:number;food:number;tools:number;materials:number};actors:Actor[];eggs:Egg[];houses:House[];trees?:Tree[];treeSpawnIn?:number};
      const num = (v:unknown, min=0, max=1e9): v is number => typeof v === "number" && Number.isFinite(v) && v>=min && v<=max;
      const integer = (v:unknown,min=0,max=1e9): boolean => num(v,min,max) && Number.isInteger(v);
      const capacity = s.populationCapacity ?? 8, target = s.populationTarget ?? 8;
      const multiplier = s.movementMultiplier === undefined ? 1 : s.movementMultiplier;
      if (!Number.isFinite(multiplier) || multiplier < 1 || multiplier > 3) return false;
      if (!integer(capacity,8,24) || !integer(target,8,capacity)) return false;
      if (s.version!==1 || !num(s.elapsed,0,1e12) || !integer(s.serial) || !num(s.spawnIn,0,10) || !integer(s.nextBuilding,2) || !Array.isArray(s.actors) || !Array.isArray(s.eggs) || !Array.isArray(s.houses) || s.houses.length!==2 || s.actors.length+s.eggs.length>capacity || s.eggs.length>MAX_DUCKLINGS) return false;
      if (!s.resources || ![s.resources.grain,s.resources.food,s.resources.tools,s.resources.materials].every(v=>num(v,0,100))) return false;
      const ids = new Set<number>();
      const screen = (id:string) => this.screens.find(v=>v.id===id) ?? this.screens[0]!;
      const actors:Actor[] = [];
      for (const a of s.actors) {
        if (!a || !integer(a.id,1,s.serial) || ids.has(a.id) || !["duck","goose","duckling",...personKinds].includes(a.kind) || !num(a.x,-1e6,1e6) || !num(a.age,0,1000) || !num(a.lifespan,1,1000) || !num(a.speed,1,500) || !num(a.growth,0,1) || !num(a.layAt,0,1000) || typeof a.laid!=="boolean") return false;
        if (typeof a.screen !== "string" ||
            !a.screen.length ||
            a.screen.length > 1024 ||
            (a.dir !== -1 && a.dir !== 1) ||
            (a.kind !== "duckling" && a.growth !== 0)) return false;

        ids.add(a.id);
        const m=screen(a.screen), w=m.bounds.width/m.scaleFactor, y=Math.max(0,floorBottom(m)-SIZE);
        const x=clamp(a.x,0,Math.max(0,w-SIZE));
        actors.push({screen:m.id,destination:"",id:a.id,kind:a.kind,state:"idle",x,y,dir:a.dir===-1?-1:1,speed:a.speed,age:a.age,lifespan:a.lifespan,timer:1,targetX:x,targetY:y,flightTime:0,edge:"left",bottomX:x,houseId:0,partnerId:0,strideDistance:0,moving:false,laid:a.laid,growth:a.growth,layAt:a.layAt,socialCooldown:3,support:"",supportX:0,supportY:0,side:1,navCooldown:5,vy:0,activity:"",activityCooldown:3});
      }
      let ducks = 0;
      let geese = 0;
      let people = 0;
      let adults = 0;
      let offspring = s.eggs.length;

      for (const a of actors) {
        if (a.kind === "duck" ||
            (a.kind === "duckling" && a.growth > 0)) ducks++;

        if (a.kind === "goose") geese++;
        if (isPerson(a.kind)) people++;
        if (a.kind === "duckling") offspring++;
        if (a.kind !== "duckling" || a.growth > 0) adults++;
      }

      if (ducks > MAX_DUCKS ||
          geese > MAX_GEESE ||
          people > MAX_PEOPLE + capacity - 8 ||
          adults > MAX_ADULTS + capacity - 8 ||
          offspring > MAX_DUCKLINGS) return false;
      const houses:House[]=[];
      for (const h of s.houses) {
        if (!h || !integer(h.id,1,2) || houses.some(v=>v.id===h.id) || !BUILDINGS.includes(h.kind) || !num(h.fraction,0,1) || !integer(h.stage,0,5) || !["build","standing","dismantle"].includes(h.mode) || !num(h.elapsed,0,1000) || !num(h.work,0,3.4) || !num(h.wait,0,1000) || !integer(h.crop??0,0,2) || !num(h.growth??0,0,1)) return false;
        if (typeof h.screen !== "string" ||
            !h.screen.length ||
            h.screen.length > 1024) return false;

        if (h.mode === "standing" && h.stage !== 5) return false;

        houses.push({id:h.id,kind:h.kind,screen:screen(h.screen).id,fraction:h.fraction,stage:h.stage,mode:h.mode,elapsed:h.elapsed,work:h.work,worker:0,wait:h.wait,crop:h.crop??0,growth:h.growth??0});
      }
      const eggs:Egg[]=[];
      for (const e of s.eggs) {
        if (!e || !num(e.x,-1e6,1e6) || !num(e.incubation,1,1000) || !num(e.elapsed,0,e.incubation)) return false;
        if (typeof e.screen !== "string" ||
            !e.screen.length ||
            e.screen.length > 1024) return false;

        const m=screen(e.screen);
        eggs.push({screen:m.id,x:clamp(e.x,0,Math.max(0,m.bounds.width/m.scaleFactor-12)),elapsed:e.elapsed,incubation:e.incubation});
      }
      const trees:Tree[] = [];
      const treeSpawnIn = s.treeSpawnIn === undefined ? 3 : s.treeSpawnIn;
      if (!num(treeSpawnIn,0,12) || (s.trees !== undefined && (!Array.isArray(s.trees) || s.trees.length>12))) return false;
      for (const t of s.trees ?? []) {
        if (!t || typeof t.screen !== "string" || !num(t.x,24,1e6) || !num(t.growth,0,1)) return false;
        const m = this.screens.find(v=>v.id===t.screen);
        if (!m || t.x>m.bounds.width/m.scaleFactor-24 || floorBottom(m)<80) continue;
        if (trees.filter(v=>v.screen===t.screen).length>=4 || trees.some(v=>v.screen===t.screen && Math.abs(v.x-t.x)<48)) return false;
        if (t.fall !== undefined && (!num(t.fall,0,1.5) || t.growth !== 1 || (t.direction !== -1 && t.direction !== 1))) return false;
        trees.push({screen:t.screen,x:t.x,growth:t.growth,...(t.fall === undefined ? {} : {fall:t.fall,direction:t.direction ?? 1})});
      }
      if (!commit) return true;
      this.trees=trees; this.treeSpawnIn=treeSpawnIn;

      this.actors=actors; this.houses=houses; this.eggs=eggs;
      this.resources={grain:s.resources.grain,food:s.resources.food,tools:s.resources.tools,materials:s.resources.materials};
      this.movementMultiplier=multiplier; this.populationCapacity=capacity; this.populationTarget=target; this.serial=s.serial; this.spawnIn=s.spawnIn; this.nextBuilding=s.nextBuilding; this.accumulatedTime=s.elapsed;
      return true;
    } catch { return false; }
  }
  private populationTarget = 8;
  private populationCapacity = 8;
  private movementMultiplier = 1;
  public get movementSpeed(): number { return this.movementMultiplier; }
  public get populationLimit(): number { return this.populationTarget; }
  public setPopulationLimit(value: number): boolean {
    if (!Number.isInteger(value) || value < 8 || value > 24) return false;
    this.populationTarget = value; this.populationCapacity = Math.max(this.populationCapacity,value); return true;
  }
  public setMovementMultiplier(value: number): boolean {
    if (!Number.isFinite(value) || value < 1 || value > 3) return false;
    this.movementMultiplier = value; return true;
  }
  private resources = { grain: 0, food: 0, tools: 0, materials: 0 };
  private width = 1;
  private height = 1;
  private lastTime: number | undefined;
  private spawnIn = 0.1;
  private serial = 0;
  private actors: Actor[] = [];
  private eggs: Egg[] = [];
  private nextBuilding = 2;
  private houses: House[] = [
    { kind: "classic", screen: "", id: 1, fraction: 0.25, stage: 0, mode: "build", elapsed: 0, work: 0, worker: 0, wait: 0 },
    { kind: "japanese", screen: "", id: 2, fraction: 0.72, stage: 0, mode: "build", elapsed: 0, work: 0, worker: 0, wait: 13 },
  ];

  private floor(): number {
    const screen = this.screens.find(s => s.id === this.activeScreen);
    return screen ? floorBottom(screen) : this.height;
  }
  private ground(): number { return Math.max(0,this.floor() - SIZE); }
  private houseX(h: House): number {
    return clamp(this.width * h.fraction - 32, 0, Math.max(0, this.width - 64));
  }
  private count(kind: Kind): number {
    let total = 0;
    for (const a of this.actors) {
      if (a.kind === kind) total++;
    }
    return total;
  }
  private duckCount(): number {
    let total = 0;
    for (const a of this.actors) {
      if (a.kind === "duck" || (a.kind === "duckling" && a.growth > 0)) {
        total++;
      }
    }
    return total;
  }
  private babyCount(): number {
    let total = this.eggs.length;
    for (const a of this.actors) {
      if (a.kind === "duckling") total++;
      if (a.state === "lay") total++;
    }
    return total;
  }
  private occupied(): number {
    let total = this.actors.length + this.eggs.length;
    for (const a of this.actors) {
      if (a.state === "lay") total++;
    }
    return total;
  }
  private adults(): number {
    let total = 0;
    for (const a of this.actors) {
      if (a.kind !== "duckling" || a.growth > 0) total++;
    }
    return total;
  }
  private speed(kind: Kind): number {
    return kind === "duckling" ? rand(13, 25)
      : kind === "goose" ? rand(23, 39)
      : kind === "duck" ? rand(20, 37)
      : rand(22, 48);
  }
  private make(kind: Kind): Actor {
    return {
      screen: this.activeScreen, destination: "", id: ++this.serial, kind, state: "enter", x: 0, y: this.ground(),
      dir: 1, speed: this.speed(kind), age: 0,
      lifespan: kind === "duckling" ? rand(75, 100) : rand(75, 150),
      timer: 0, targetX: 0, targetY: this.ground(), flightTime: 0,
      edge: "left", bottomX: 0, houseId: 0, partnerId: 0,
      strideDistance: 0, moving: false,
      laid: false, growth: 0, layAt: rand(12, 23), socialCooldown: rand(4, 12),
      activity: "", activityCooldown: 0,
      support: "", supportX: 0, supportY: 0, side: 1, navCooldown: rand(3,9), vy: 0,
    };
  }
  private walk(a: Actor): void {
    a.state = "walk";
    const source = this.screens.find(s => s.id === a.screen);
    const target = source && this.screens.find(s => s.id !== source.id && s.scaleFactor === source.scaleFactor && s.bounds.y+floorBottom(s)*s.scaleFactor === source.bounds.y+floorBottom(source)*source.scaleFactor && (s.bounds.x === source.bounds.x+source.bounds.width || s.bounds.x+s.bounds.width === source.bounds.x));
    if (source && target && isPerson(a.kind) && a.age + 35 < a.lifespan && Math.random() < 0.18) {
      a.state = "cross"; a.destination = target.id;
      a.targetX = (target.bounds.x-source.bounds.x)/source.scaleFactor + (target.bounds.x>source.bounds.x ? 4 : target.bounds.width/target.scaleFactor-SIZE-4);
      return;
    }
    a.timer = rand(3, 8);
    a.partnerId = 0;
    a.targetX = clamp(a.x + a.dir * rand(55, 180), 0, Math.max(0, this.width - SIZE));
    if (a.kind === "duckling" && a.age < 24) {
      const parent = this.actors.find(p => p.screen === a.screen && p.kind === "duck" && (p.state === "walk" || p.state === "idle" || p.state === "lay") && Math.abs(p.x - a.x) < 220);
      if (parent) a.targetX = clamp(parent.x - parent.dir * 30, 0, Math.max(0, this.width - SIZE));
    }
    if (Math.abs(a.targetX - a.x) < 10) {
      a.dir = -a.dir;
      a.targetX = clamp(a.x + a.dir * rand(55, 180), 0, Math.max(0, this.width - SIZE));
    }
  }
  private spawn(): void {
    if (this.occupied() >= this.populationTarget || this.adults() >= MAX_ADULTS + this.populationTarget - 8) return;
    let people = 0;
    for (const a of this.actors) {
      if (isPerson(a.kind)) people++;
    }
    const ducks = this.duckCount(), geese = this.count("goose");
    let kind: Kind;
    // Populate the scene gradually rather than flooding the display with birds.
    if (ducks === 0) kind = "duck";
    else if (people === 0) kind = "human";
    else if (geese === 0) kind = "goose";
    else if (people < 2) kind = choose(personKinds, "human");
    else if (geese < 2) kind = "goose";
    else {
      const choices: Kind[] = [];
      if (ducks < MAX_DUCKS) choices.push("duck");
      if (geese < MAX_GEESE) choices.push("goose", "goose");
      if (people < MAX_PEOPLE + this.populationTarget - 8) choices.push(choose(personKinds, "human"));
      if (!choices.length) return;
      kind = choose(choices, "human");
    }
    if (this.screens.length) this.select(this.screens[this.serial % this.screens.length]!.id);
    const a = this.make(kind);
    const left = Math.random() < 0.5;
    a.dir = left ? 1 : -1;
    a.edge = left ? "left" : "right";
    // Bottom routes are confined to the physical corner, never random interior ground.
    if (this.width >= 180 && Math.random() < 0.12) {
      a.edge = "bottom";
      a.bottomX = left ? 4 : this.width - SIZE - 4;
      a.x = a.bottomX; a.y = this.height + MARGIN;
      a.targetX = a.x; a.targetY = this.ground();
    } else {
      a.x = left ? -SIZE - MARGIN : this.width + MARGIN;
      a.targetX = left ? Math.min(45, Math.max(0, this.width - SIZE)) : Math.max(0, this.width - SIZE - 45);
    }
    this.actors.push(a);
  }
  private move(a: Actor, x: number, y: number, speed: number, dt: number): boolean {
    speed *= this.movementMultiplier;
    const dx = x - a.x, dy = y - a.y, distance = Math.hypot(dx, dy);
    if (Math.abs(dx) > 0.2) a.dir = dx >= 0 ? 1 : -1;
    if (distance <= speed * dt || distance < 0.001) { a.x = x; a.y = y; return true; }
    a.x += dx / distance * speed * dt;
    a.y += dy / distance * speed * dt;
    return false;
  }
  private flightTarget(a: Actor): void {
    const source = this.screens.find(s => s.id === a.screen);
    const target = this.screens.find(s => s.id !== a.screen);
    if (source && target && Math.random() < 0.75) {
      a.destination = target.id;
      a.targetX = (target.bounds.x + target.bounds.width * 0.5 - source.bounds.x) / source.scaleFactor;
      a.targetY = (target.bounds.y + target.bounds.height * 0.35 - source.bounds.y) / source.scaleFactor;
      return;
    }
    a.destination = "";
    // Alternate broadly separated targets; paths cross the available display space.
    const maxX = Math.max(0, this.width - SIZE);
    a.targetX = a.x < maxX / 2 ? between(maxX * 0.65, maxX * 0.95) : between(maxX * 0.05, maxX * 0.35);
    a.targetY = between(Math.max(0, this.height * 0.08), Math.max(0, this.height * 0.62 - SIZE));
  }
  private takeOff(a: Actor): void {
    this.resetNavigation(a);
    a.state = "fly";
    a.flightTime = rand(17, 30) + Math.min(12, this.width / 200);
    this.flightTarget(a);
  }
  private releaseHouse(a: Actor): void {
    const house = this.houses.find(h => h.id === a.houseId);
    if (house && house.worker === a.id) house.worker = 0;
    a.houseId = 0; a.activity = "";
  }
  private depart(a: Actor): void {
    this.resetNavigation(a);
    this.releaseHouse(a);
    a.partnerId = 0;
    a.state = "leave";
    const left = Math.random() < 0.5;
    a.edge = left ? "left" : "right";
    a.bottomX = left ? 4 : Math.max(0, this.width - SIZE - 4);
    if (this.width >= 180 && Math.random() < 0.25) a.edge = "bottom";
  }
  private leave(a: Actor, dt: number): boolean {
    if (a.edge === "bottom") {
      if (Math.abs(a.x - a.bottomX) > 0.2) {
        this.move(a, a.bottomX, this.ground(), a.speed, dt);
        return false;
      }
      this.move(a, a.bottomX, this.height + SIZE + MARGIN, a.speed, dt);
      return a.y >= this.height + MARGIN;
    }
    const goal = a.edge === "left" ? -SIZE - MARGIN : this.width + MARGIN;
    this.move(a, goal, this.ground(), a.speed, dt);
    return a.edge === "left" ? a.x + SIZE <= -MARGIN : a.x >= this.width + MARGIN;
  }
  private safeForEgg(a: Actor): boolean {
    return a.x >= 45 && a.x <= this.width - SIZE - 45 &&
      !this.houses.some(h => h.screen === a.screen && h.stage > 0 && Math.abs(a.x - this.houseX(h) - 15) < 75) &&
      !this.eggs.some(e => e.screen === a.screen && Math.abs(e.x - a.x) < 45);
  }
  private seekWork(a: Actor): boolean {
    if (!isPerson(a.kind) || this.width < 220) return false;
    const site = this.houses.find(h => h.screen === a.screen && h.mode !== "standing" && h.worker === 0 && h.wait <= 0);
    if (!site) return false;
    const x = this.houseX(site);
    const spot = clamp(x - 30, 0, Math.max(0, this.width - SIZE));
    site.worker = a.id; a.houseId = site.id;
    a.state = "approach"; a.targetX = spot; a.targetY = this.ground();
    return true;
  }
  private seekCommunity(a: Actor): boolean {
    if (a.activityCooldown > 0 || a.age + 12 >= a.lifespan || this.width < 220) return false;
    const h = this.houses.find(h => h.screen === a.screen && h.mode === "standing" && h.worker === 0 &&
      (isPerson(a.kind) || (h.kind === "coop" || h.kind === "stable")));
    if (!h) return false;
    h.worker = a.id; a.houseId = h.id; a.activity = h.kind;
    a.targetX = clamp(this.houseX(h) - 24, 0, Math.max(0,this.width-SIZE));
    a.state = "communityApproach"; a.timer = 35;
    return true;
  }
  private finishCommunity(a: Actor, h: House): void {
    const r = this.resources;
    if (h.kind === "farm") {
      if (!h.crop) { h.crop = 1; h.growth = 0; }
      else if (h.crop === 1) { h.crop = 2; }
      else if ((h.growth ?? 0) >= 1) { r.grain = Math.min(24,r.grain+3); h.crop = 0; h.growth = 0; }
    } else if (h.kind === "mill" && r.grain > 0) { r.grain--; r.food = Math.min(24,r.food+2); }
    else if (h.kind === "workshop") { if (r.materials > 0) { r.materials--; r.tools = Math.min(12,r.tools+1); } else r.materials = Math.min(12,r.materials+2); }
    else if (h.kind === "medieval") r.materials = Math.min(12,r.materials+1);
    else if (h.kind === "stable" && r.food > 0) r.food--;
    else if (h.kind === "coop" && a.kind === "duck" && !a.laid && this.babyCount()<MAX_DUCKLINGS && this.occupied()<this.populationTarget) {
      this.eggs.push({screen:a.screen,x:a.x+10,elapsed:0,incubation:rand(12,20)}); a.laid=true;
    }
    this.releaseHouse(a); a.activityCooldown=rand(8,15); this.walk(a);
  }
  private converse(a: Actor): boolean {
    if (!isPerson(a.kind) || a.socialCooldown > 0 || this.width < 100) return false;
    const b = this.actors.find(p => p.screen === a.screen && p.id !== a.id && isPerson(p.kind) &&
      p.socialCooldown <= 0 && (p.state === "walk" || p.state === "idle") &&
      p.age + 12 < p.lifespan && Math.abs(p.x - a.x) < this.width * 0.75);
    if (!b || a.age + 12 >= a.lifespan) return false;
    const mid = clamp((a.x + b.x) / 2, 18, Math.max(18, this.width - SIZE - 18));
    const left = a.x <= b.x;
    a.targetX = mid + (left ? -18 : 18); b.targetX = mid + (left ? 18 : -18);
    a.state = b.state = "social";
    a.partnerId = b.id; b.partnerId = a.id;
    a.timer = b.timer = Math.max(14, Math.abs(a.x - b.x) / Math.max(1, Math.min(a.speed,b.speed)) + 3);
    return true;
  }
  private resetNavigation(a: Actor): void {
    delete a.ladder;
    a.support = ""; a.vy = 0; a.navCooldown = rand(5,12);
  }
  private onLedge(a: Actor, l: Ledge): void {
    if (a.ladder && a.ladder.support !== l.id) delete a.ladder;
    a.support = l.id; a.supportX = l.windowLeft; a.supportY = l.top;
    a.y = l.top-SIZE; a.vy = 0;
    a.state = "windowRest"; a.timer = rand(1.5,4);
  }
  private fall(a: Actor): void {
    this.manualDrops.delete(a.id);
    delete a.ladder;
    a.state = "fall"; a.vy = 0;
    a.x = clamp(a.x,0,Math.max(0,this.width-SIZE));
  }
  private chooseClimb(a: Actor): boolean {
    if (!isPerson(a.kind) || a.navCooldown > 0 || a.age+18 >= a.lifespan) return false;
    const feet = a.y+SIZE;
    let route: ClimbRoute | undefined;
    let bestDistance = Infinity;
    const onGround = a.y >= this.ground()-1;
    // Reserve one ascent per display. Other people remain available for
    // farming, building and social activities.
    if (onGround && this.actors.some(p => p !== a && p.screen === a.screen &&
        ["windowApproach","ladderBuild","climb","windowMount"].includes(p.state))) return false;

    for (const candidate of this.routes(a)) {
      const distance = Math.abs(candidate.x-a.x);

      const walkSeconds = distance/Math.max(1,a.speed);
      const climbSeconds = (feet-candidate.ledge.top)/Math.max(44,a.speed*1.5);
      const required = walkSeconds + climbSeconds + 10;
      if (!(candidate.ledge.id !== a.support &&
            candidate.ledge.top < feet-12 &&
            (onGround || candidate.ledge.bottom >= feet-56) &&
            required < a.lifespan-a.age)) continue;

      if (!onGround) {
        const here = nearestLedge(this.ledges(a),a.support,a.x);
        if (!here || candidate.x < here.left || candidate.x > here.right) continue;
      }

      if (!route || required < bestDistance) {
        route = candidate;
        bestDistance = required;
      }
    }
    if (!route) { a.navCooldown = rand(2,4); return false; }
    // Elevated transfers are only attempted from a physically adjacent ledge.
    if (a.support) {
      const here = nearestLedge(this.ledges(a),a.support,a.x);
      if (!here || route.x < here.left || route.x > here.right) return false;
    }
    delete a.ladder;
    a.state = "windowApproach"; a.targetX = route.x; a.targetY = a.y;
    a.side = route.side; a.support = route.ledge.id; a.supportX = route.ledge.windowLeft;
    a.supportY = route.ledge.top; a.timer = Math.max(22, Math.abs(route.x-a.x)/Math.max(1,a.speed)+5);
    return true;
  }
  private chooseLanding(a: Actor): void {
    a.state = "land";
    a.targetX = clamp(a.x+a.dir*rand(60,160),0,Math.max(0,this.width-SIZE));
    if (a.age+12 >= a.lifespan || Math.random() > 0.78) return;
    let l: ReturnType<DesktopScene["ledges"]>[number] | undefined;
    let bestDistance = Infinity;

    for (const candidate of this.ledges(a)) {
      if (!(candidate.top >= a.y+SIZE+8)) continue;

      const distance = Math.abs(
        clamp(a.targetX,candidate.left,candidate.right)-a.targetX
      );

      if (!l || distance < bestDistance) {
        l = candidate;
        bestDistance = distance;
      }
    }
    if (!l) return;
    a.state = "windowLand"; a.support = l.id; a.supportX = l.windowLeft; a.supportY = l.top;
    a.targetX = clamp(a.targetX,l.left,l.right); a.timer = 20;
  }
  private updateWindow(a: Actor,dt: number): boolean {
    const maxX = Math.max(0,this.width-SIZE);
    if (a.state === "fall") {
      const oldFeet = a.y+SIZE;
      const manual = this.manualDrops.has(a.id);
      if (!manual) a.x = clamp(a.x+a.dir*Math.min(23,a.speed*0.6)*dt,0,maxX);
      a.vy = Math.min(360,a.vy+320*dt);
      const nextY = Math.min(this.ground(),a.y+a.vy*dt);
      const landed = a.age < a.lifespan && landingLedge(this.ledges(a),a.x,oldFeet,nextY+SIZE,a.support);
      if (landed) { this.manualDrops.delete(a.id); this.onLedge(a,landed); }
      else if (nextY >= this.ground()) {
        a.y = this.ground(); this.resetNavigation(a);
        this.manualDrops.delete(a.id);
        if (a.age >= a.lifespan) this.depart(a);
        else if (manual) this.walk(a);
        else { a.state = "idle"; a.timer = rand(1,3); }
      } else a.y = nextY;
      return true;
    }
    const l = nearestLedge(this.ledges(a),a.support,a.x);
    const dx = l ? l.windowLeft-a.supportX : 0;
    const dy = l ? l.top-a.supportY : 0;
    if (a.state === "windowLand") {
      if (!l || a.timer <= 0 || Math.abs(dx)>100 || Math.abs(dy)>100 || a.age >= a.lifespan) {
        this.resetNavigation(a); a.state = "land"; a.targetX = clamp(a.x,0,maxX);
      } else {
        a.targetX = clamp(a.targetX+dx,l.left,l.right);
        a.supportX=l.windowLeft; a.supportY=l.top;
        if (this.move(a,a.targetX,l.top-SIZE,Math.max(65,a.speed*2.8),dt)) this.onLedge(a,l);
      }
      return true;
    }
    if (!l || Math.abs(dx)>100 || Math.abs(dy)>100 || a.age >= a.lifespan) {
      // A closed, hidden or substantially moved window cannot continue carrying a character.
      this.fall(a); return true;
    }
    if (a.ladder && (Math.abs(dx)>0.01 || Math.abs(dy)>0.01)) delete a.ladder;
    a.supportX=l.windowLeft; a.supportY=l.top;
    if (a.state === "windowApproach" || a.state === "ladderBuild" || a.state === "climb" || a.state === "windowMount") {
      const route = this.routes(a).find(r => r.ledge.id === a.support && r.side === a.side);
      if (!route || (a.timer <= 0 && a.state !== "ladderBuild")) { this.fall(a); return true; }
      if (a.state === "ladderBuild") {
        if (Math.abs(dx)>0.01 || Math.abs(dy)>0.01 || Math.abs(a.x-route.x)>1 || Math.abs(a.y-a.targetY)>1) { this.fall(a); return true; }
        if (a.timer <= 0) { a.ladder = {x:route.x,bottom:a.targetY+SIZE,support:a.support,side:a.side}; a.state = "climb"; a.timer = Math.max(24, (a.y-l.top+SIZE)/44+5); }
        return true;
      }
      if (a.state === "windowApproach") {
        // Starting floor/ledge contact must persist until the side is reached.
        if (a.y < this.ground()-1 && !this.ledges(a).some(p=>p.id!==a.support && Math.abs(p.top-(a.y+SIZE))<2 && a.x>=p.left && a.x<=p.right)) {
          this.fall(a); return true;
        }
        if (route.ledge.top >= a.y+SIZE || (a.y < this.ground()-1 && route.ledge.bottom < a.y+SIZE-56)) { this.fall(a); return true; }
        if (this.move(a,route.x,a.targetY,a.speed,dt)) {
          // Reuse only a completed ladder on the same monitor and unchanged route.
          const shared = this.actors.find(p => p !== a && p.screen === a.screen &&
            p.ladder?.support === a.support && p.support === a.support &&
            p.supportX === l.windowLeft && p.supportY === l.top &&
            p.ladder.side === route.side && Math.abs(p.ladder.x-route.x)<0.01 &&
            Math.abs(p.ladder.bottom-(a.targetY+SIZE))<0.01)?.ladder;
          if (shared) {
            a.ladder = {...shared}; a.state = "climb";
            a.timer = Math.max(24,(a.y-l.top+SIZE)/44+5);
          } else { a.state = "ladderBuild"; a.timer = 4; }
        }
      } else {
        a.x += dx; a.y += dy;
        a.targetX = route.x;
        if (a.state === "climb") {
          a.dir = route.side === -1 ? 1 : -1;
          if (this.move(a,route.x,l.top-SIZE,Math.max(44,a.speed*1.5),dt)) a.state = "windowMount";
        } else if (this.move(a,route.mount,l.top-SIZE,Math.max(22,a.speed),dt)) this.onLedge(a,l);
      }
      return true;
    }
    if (a.state === "windowDescend") {
      const route=this.routes(a).find(r=>r.ledge.id===a.support && r.side===a.side);
      if (!route || a.timer<=0) { this.fall(a); return true; }
      a.x += dx; a.y += dy;
      a.targetX=route.x; a.targetY=this.ground();
      a.dir=route.side===-1?1:-1;
      const oldFeet=a.y+SIZE;
      const done=this.move(a,route.x,a.targetY,Math.max(44,a.speed*1.5),dt);
      const landed=landingLedge(this.ledges(a),a.x,oldFeet,a.y+SIZE,a.support);
      if (landed) this.onLedge(a,landed);
      else if (done) { this.resetNavigation(a); a.state="idle"; a.timer=rand(1,3); }
      return true;
    }
    a.x += dx; a.y += dy;
    if (a.state !== "windowExit" && (a.x < l.left-1 || a.x > l.right+1)) { this.fall(a); return true; }
    if (a.state === "windowWalk") {
      a.targetX = clamp(a.targetX+dx,l.left,l.right);
      if (this.move(a,a.targetX,l.top-SIZE,a.speed,dt) || a.timer <= 0) this.onLedge(a,l);
    } else if (a.state === "windowRest" && a.timer <= 0) {
      if (canFly(a.kind) && Math.random()<0.48) this.takeOff(a);
      else if (isPerson(a.kind) && Math.random()<0.25 && this.chooseClimb(a)) { /* climb from ledge */ }
      else if (Math.random()<0.50) {
        // Walk across a nearby coplanar ledge only if the complete sprite remains supported.
        const neighbor = this.ledges(a).find(p => p.id!==l.id && Math.abs(p.top-l.top)<=1 && a.x>=p.left && a.x<=p.right && (p.left<l.left || p.right>l.right));
        if (neighbor) { a.support=neighbor.id; a.supportX=neighbor.windowLeft; a.supportY=neighbor.top; a.y=neighbor.top-SIZE; }
        const target = neighbor ?? l;
        a.state="windowWalk"; a.targetX=rand(target.left,target.right); a.timer=Math.max(rand(5,12),Math.abs(a.targetX-a.x)/Math.max(1,a.speed)+2);
      } else {
        let route: ClimbRoute | undefined;
        let bestDistance = Infinity;

        for (const candidate of this.routes(a)) {
          if (candidate.ledge.id !== l.id) continue;

          const distance = a.ladder?.side === candidate.side ? -1 : Math.abs(candidate.x-a.x);

          if (!route || distance < bestDistance) {
            route = candidate;
            bestDistance = distance;
          }
        }
        if (route) {
          a.state="windowExit"; a.side=route.side; a.timer=Math.max(30,Math.abs(route.x-a.x)/Math.max(1,a.speed)+5);
        } else {
          a.state="windowWalk"; a.targetX=rand(l.left,l.right); a.timer=Math.max(rand(5,12),Math.abs(a.targetX-a.x)/Math.max(1,a.speed)+2);
        }
      }
    } else if (a.state === "windowExit") {
      const route=this.routes(a).find(r=>r.ledge.id===a.support && r.side===a.side);
      if (!route || a.timer<=0) { this.fall(a); return true; }
      const ladder = isPerson(a.kind);
      if (this.move(a,ladder?route.x:route.x-a.side*SIZE/2,l.top-SIZE,a.speed,dt)) {
        if (ladder) { a.state="windowDescend"; a.targetX=route.x; a.targetY=this.ground(); a.timer=Math.max(30,Math.abs(a.targetY-a.y)/Math.max(44,a.speed*1.5)+5); }
        else { a.dir=a.side; this.fall(a); }
      }
    }
    return true;
  }
  // Input coordinates are monitor-local logical pixels.
  private readonly manualDrops = new Set<number>();
  public grab(screen: string, x: number, y: number): number | null {
    if (!Number.isFinite(x) || !Number.isFinite(y) || this.actors.some(a => a.state === "held")) return null;
    const a = [...this.actors].reverse().find(a => a.screen === screen && a.state !== "leave" && x >= a.x && x < a.x+SIZE && y >= a.y && y < a.y+SIZE);
    if (!a) return null;
    this.releaseHouse(a); this.resetNavigation(a);
    a.partnerId = 0; a.destination = ""; a.state = "held"; a.moving = false;
    return a.id;
  }
  public drag(id: number, screen: string, x: number, y: number): boolean {
    const a = this.actors.find(a => a.id === id && a.state === "held");
    if (!a || !this.screens.some(s => s.id === screen) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    this.select(screen); a.screen = screen;
    a.x = clamp(x-SIZE/2,0,Math.max(0,this.width-SIZE));
    a.y = clamp(y-SIZE/2,0,this.ground());
    return true;
  }
  public drop(id: number): boolean {
    const a = this.actors.find(a => a.id === id && a.state === "held");
    if (!a) return false;
    this.select(a.screen); this.resetNavigation(a); this.fall(a);
    this.manualDrops.add(a.id);
    return true;
  }
  private updateActor(a: Actor, dt: number): boolean {
    if (a.state === "held") return true;
    a.age += dt;
    a.timer -= dt;
    a.activityCooldown = Math.max(0,a.activityCooldown-dt);
    a.socialCooldown = Math.max(0, a.socialCooldown - dt);
    a.navCooldown = Math.max(0,a.navCooldown-dt);
    if (a.state === "windowApproach" || a.state === "ladderBuild" || a.state === "climb" || a.state === "windowMount" ||
        a.state === "windowWalk" || a.state === "windowRest" || a.state === "windowExit" ||
        a.state === "windowLand" || a.state === "windowDescend" || a.state === "fall") return this.updateWindow(a,dt);
    if (a.kind === "duckling" && a.state !== "hatch" && a.state !== "leave") {
      if (a.growth > 0) {
        a.growth += dt / 7;
        if (a.growth >= 1) {
          a.kind = "duck"; a.growth = 0; a.age = 0; a.lifespan = rand(75, 150);
          a.speed = this.speed("duck"); a.layAt = rand(12, 23);
        }
      } else if (a.age > 28 && this.duckCount() < MAX_DUCKS && this.adults() < MAX_ADULTS + this.populationTarget - 8) a.growth = 0.001;
    }
    if (a.state === "leave") return !this.leave(a, dt);
    if (a.age >= a.lifespan && a.state !== "enter" && a.state !== "hatch" && a.state !== "lay") {
      if (a.state === "fly" && a.destination) { /* finish crossing */ } else if (a.state === "fly") {
        a.state = "land"; a.targetX = clamp(a.x, 0, Math.max(0, this.width - SIZE));
      } else if (a.state !== "land") { this.depart(a); return true; }
    }
    switch (a.state) {
      case "cross": {
        const source = this.screens.find(s => s.id === a.screen);
        const target = this.screens.find(s => s.id === a.destination);
        if (!source || !target) { a.destination = ""; this.walk(a); break; }
        if (this.move(a,a.targetX,this.ground(),a.speed,dt)) {
          a.x = (source.bounds.x+a.x*source.scaleFactor-target.bounds.x)/target.scaleFactor;
          a.screen = target.id; a.destination = ""; this.select(a.screen); a.y = this.ground(); this.walk(a);
        }
        break;
      }
      case "enter":
        if (this.move(a, a.targetX, this.ground(), a.speed, dt)) {
          this.walk(a);
          if (a.kind === "goose" && Math.random() < 0.55) this.takeOff(a);
        }
        break;
      case "walk":
        if (a.kind === "duck" && !a.laid && a.age > a.layAt && this.babyCount() < MAX_DUCKLINGS &&
            this.occupied() < this.populationTarget && this.safeForEgg(a)) {
          a.state = "lay"; a.timer = 2; break;
        }
        if (this.seekTree(a)) break;
        // Navigation must get a decision before autonomous jobs claim the actor.
        if (isPerson(a.kind) && this.chooseClimb(a)) break;
        if (this.seekWork(a) || this.seekCommunity(a)) break;
        if (this.move(a, a.targetX, this.ground(), a.speed, dt) || a.timer <= 0) {
          if (canFly(a.kind) && (a.kind === "goose" || a.laid || a.age > 40 || this.occupied() >= this.populationTarget || this.babyCount() >= MAX_DUCKLINGS) && a.age > 5 && Math.random() < 0.46) this.takeOff(a);
          else if (Math.random() < 0.50 && this.converse(a)) { /* paired pause */ }
          else if (Math.random() < 0.60) {
            a.state = "idle"; a.timer = rand(1.5, 4.5);
            if (Math.random() < 0.5) a.dir = -a.dir;
          } else {
            if (Math.random() < 0.40) a.dir = -a.dir;
            this.walk(a);
          }
        }
        break;
      case "idle":
        if (a.timer <= 0) {
          if (this.seekTree(a)) break;
          if (isPerson(a.kind) && this.chooseClimb(a)) break;
          if (!this.seekWork(a)) {
            if (canFly(a.kind) && (a.kind === "goose" || a.laid || a.age > 40 || this.occupied() >= this.populationTarget || this.babyCount() >= MAX_DUCKLINGS) && Math.random() < 0.45) this.takeOff(a);
            else this.walk(a);
          }
        }
        break;
      case "treeApproach":
      case "treeChop": {
        const tree = this.trees.find(t => t.screen === a.screen && t.x === a.supportX && t.growth >= 1 && t.fall === undefined);
        if (!tree) { this.walk(a); break; }
        if (a.state === "treeApproach") {
          if (this.move(a,a.targetX,this.ground(),a.speed,dt)) {
            a.state = "treeChop"; a.timer = 3; a.dir = tree.x >= a.x+16 ? 1 : -1;
          } else if (a.timer <= 0) this.walk(a);
        } else if (a.timer <= 0) {
          tree.fall = 0; tree.direction = a.dir; a.activityCooldown = 12; this.walk(a);
        }
        break;
      }
      case "social": {
        const b = this.actors.find(p => p.id === a.partnerId && p.state === "social");
        if (!b || a.timer <= 0) { a.socialCooldown = 10; this.walk(a); break; }
        const arrived = this.move(a, a.targetX, this.ground(), a.speed, dt);
        if (arrived && Math.abs(b.x - b.targetX) < 1) {
          a.state = b.state = "talk"; a.timer = b.timer = rand(3, 6);
          a.dir = b.x >= a.x ? 1 : -1; b.dir = -a.dir;
        }
        break;
      }
      case "talk":
        if (a.timer <= 0 || !this.actors.some(p => p.id === a.partnerId && p.state === "talk")) {
          a.socialCooldown = rand(12, 24); this.walk(a);
        }
        break;
      case "fly": {
        a.flightTime -= dt;
        const wind = sampleWind(this.accumulatedTime, a.x + (this.screens.find(s => s.id === a.screen)?.bounds.x ?? 0));
        const dx = a.targetX - a.x, dy = a.targetY - a.y;
        const distance = Math.hypot(dx, dy);
        const along = distance > 0 ? (wind.x * dx + wind.y * dy) / distance : 0;
        const airspeed = Math.max(75, a.speed * 3);
        if (this.move(a, a.targetX, a.targetY, clamp(airspeed + along * 0.55, airspeed * 0.75, airspeed * 1.25), dt)) {
          const source = this.screens.find(s => s.id === a.screen);
          const target = this.screens.find(s => s.id === a.destination);
          if (source && target) {
            a.x = (source.bounds.x + a.x*source.scaleFactor-target.bounds.x)/target.scaleFactor;
            a.y = (source.bounds.y + a.y*source.scaleFactor-target.bounds.y)/target.scaleFactor;
            a.screen = target.id; this.select(a.screen);
          }
          a.destination = "";
          if (a.flightTime > 0) this.flightTarget(a);
        }
        if (a.flightTime <= 0 && !a.destination) {
          this.chooseLanding(a);
        }
        break;
      }
      case "land":
        if (this.move(a, a.targetX, this.ground(), Math.max(65, a.speed * 2.8), dt)) {
          if (a.age >= a.lifespan) this.depart(a);
          else { a.state = "idle"; a.timer = rand(2, 4); }
        }
        break;
      case "communityApproach":
      case "communityWork": {
        const h = this.houses.find(h=>h.id===a.houseId && h.worker===a.id && h.screen===a.screen && h.mode==="standing");
        if (!h) { this.releaseHouse(a); this.walk(a); break; }
        if (a.state === "communityApproach") {
          if (this.move(a,a.targetX,this.ground(),a.speed,dt)) { a.state="communityWork"; a.timer=rand(3,6); a.dir=1; }
          else if (a.timer<=0) { this.releaseHouse(a); this.walk(a); }
        } else if (a.timer<=0) this.finishCommunity(a,h);
        break;
      }
      case "approach":
        if (this.move(a, a.targetX, this.ground(), a.speed, dt)) {
          a.state = "work";
          const site = this.houses.find(h => h.id === a.houseId);
          if (site) a.dir = this.houseX(site) >= a.x ? 1 : -1;
        }
        break;
      case "work":
        // Actual construction progress is owned by the job site.
        if (!this.houses.some(h => h.id === a.houseId && h.worker === a.id)) this.walk(a);
        break;
      case "lay":
        if (a.timer <= 0) {
          this.eggs.push({ screen: a.screen, x: a.x + 10, elapsed: 0, incubation: rand(12, 20) });
          a.laid = true; a.state = "idle"; a.timer = rand(2, 4);
        }
        break;
      case "hatch":
        if (a.timer <= 0) this.walk(a);
        break;
    }
    return true;
  }
  private updateHouses(dt: number): void {
    for (const h of this.houses) {
      this.select(h.screen);
      h.wait = Math.max(0, h.wait - dt);
      if (h.mode === "standing") {
        h.elapsed += dt;
        if (h.kind === "farm" && h.crop === 2) h.growth = Math.min(1,(h.growth ?? 0)+dt/12);
        if (h.elapsed >= 40 + h.id * 13) { h.mode = "dismantle"; h.work = 0; h.worker = 0; }
        continue;
      }
      const worker = this.actors.find(a => a.id === h.worker);
      if (!worker || worker.houseId !== h.id) { h.worker = 0; continue; }
      if (worker.state !== "work") continue;
      h.work += dt;
      if (h.work < 3.4) continue;
      h.work -= 3.4;
      if (h.mode === "build") {
        h.stage += 1;
        if (h.stage >= 5) {
          h.stage = 5; h.mode = "standing"; h.elapsed = 0; h.work = 0;
          this.releaseHouse(worker); this.walk(worker);
        }
      } else {
        h.stage -= 1;
        if (h.stage <= 0) {
          h.stage = 0; h.crop = 0; h.growth = 0; h.kind = BUILDINGS[this.nextBuilding++ % BUILDINGS.length]!; h.mode = "build"; h.wait = rand(12, 25); h.work = 0;
          this.releaseHouse(worker); this.walk(worker);
        }
      }
    }
  }
  private updateEggs(dt: number): void {
    const remaining: Egg[] = [];
    for (const e of this.eggs) {
      this.select(e.screen);
      e.elapsed += dt;
      if (e.elapsed >= e.incubation) {
        const a = this.make("duckling");
        a.x = clamp(e.x - 9, 0, Math.max(0, this.width - SIZE));
        a.y = this.ground();
        a.state = "hatch"; a.timer = 2; a.dir = Math.random() < 0.5 ? -1 : 1;
        this.actors.push(a);
      } else remaining.push(e);
    }
    this.eggs = remaining;
  }
  private resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return;
    const oldW = this.width, oldH = this.height;
    this.width = width; this.height = height;
    for (const a of this.actors) {
      a.x = a.x / oldW * width;
      a.targetX = a.targetX / oldW * width;
      a.bottomX = a.bottomX / oldW * width;
      if (a.state === "fly" || a.state === "land" || a.edge === "bottom" && (a.state === "enter" || a.state === "leave")) {
        a.y = a.y / oldH * height;
        a.targetY = a.targetY / oldH * height;
      } else a.y = this.ground();
      if (a.state === "approach" || a.state === "work") {
        const site = this.houses.find(h => h.id === a.houseId);
        if (site) {
          a.targetX = clamp(this.houseX(site) - 30, 0, Math.max(0, width - SIZE));
          if (a.state === "work") a.state = "approach";
        }
      }
    }
    for (const e of this.eggs) e.x = clamp(e.x / oldW * width, 0, Math.max(0, width - 12));
  }

  private drawHouse(c: CanvasRenderingContext2D, h: House, time: number): void {
    if (h.stage === 0) return;
    const x = Math.floor(this.houseX(h)), y = Math.floor(this.floor());
    const r = (dx: number, dy: number, w: number, ht: number, color: string): void => {
      c.fillStyle = color; c.fillRect(x + dx, y + dy, w, ht);
    };
    const k = h.kind;
    const wall = k === "medieval" ? "#d1c6af" : k === "church" ? "#d9d5c7" : k === "farm" ? "#ad6743" : k === "japanese" ? "#e6d5b0" : "#c9a478";
    const roof = k === "japanese" ? "#344b56" : k === "medieval" || k === "church" ? "#555b65" : "#99503c";
    const tall = k === "church" || k === "mill";
    const top = tall ? -57 : -38;
    r(0,-5,64,5,"#594031"); r(4,-8,56,3,"#c6a16e");
    if (h.stage >= 2) {
      r(6,top,5,-8-top,"#75462c"); r(53,top,5,-8-top,"#75462c");
      r(6,top,52,5,"#986037"); r(29,top,4,-8-top,"#986037");
    }
    if (h.stage >= 3) {
      r(11,top+5,42,-13-top,wall);
      r(26,-28,12,20,"#533d30");
      r(15,-29,8,10,"#93b9c7"); r(41,-29,8,10,"#93b9c7");
      if (k === "stable") { r(12,-31,17,23,"#49382c"); r(35,-31,17,23,"#49382c"); r(12,-18,17,4,"#c6a16e"); r(35,-18,17,4,"#c6a16e"); }
      if (k === "medieval" || k === "japanese") { r(29,top+5,4,-13-top,"#75462c"); r(11,-21,42,3,"#75462c"); }
      if (k === "coop") { r(12,-15,40,7,"#594031"); r(17,-15,4,10,"#a77c51"); r(45,-15,4,10,"#a77c51"); }
    }
    if (h.stage >= 4) {
      for (let i=0;i<7;i++) r(i*4,top-4-i*3,64-i*8,4,roof);
      if (k === "japanese") { r(0,top-4,64,4,roof); r(4,top-22,56,4,roof); r(12,top-28,40,4,roof); }
      if (k === "church") { r(29,top-33,5,13,"#a58a54"); r(24,top-29,15,4,"#a58a54"); }
      if (k === "classic" || k === "workshop") r(46,top-23,7,17,"#8c6150");
    }
    if (h.stage >= 5) {
      if (k === "farm") { for(let i=0;i<3;i++) { r(44+i*6,-12,5,7,"#795337"); if(h.crop) { const ht=2+Math.floor((h.growth ?? 0)*9); r(46+i*6,-10-ht,2,ht,h.growth===1?"#d9b64a":"#648c42"); } } }
      if (k === "coop") { for(let i=0;i<5;i++) r(35+i*4,-18+i*2,5,3,"#a77c51"); }
      if (k === "mill") {
        c.save(); c.translate(x+32,y+top+4); c.rotate(time*0.65);
        c.fillStyle="#795337"; c.fillRect(-2,-25,4,50); c.fillRect(-25,-2,50,4);
        c.fillStyle="#c6a16e"; for(let i=0;i<4;i++){ c.fillRect(2,-25,9,18); c.rotate(Math.PI/2); } c.restore();
      }
      if (k === "workshop") { r(5,-15,15,4,"#795337"); r(8,-11,3,6,"#795337"); r(15,-11,3,6,"#795337"); r(9,-19,8,3,"#a5adb4"); }
      if (k === "church") r(29,top+8,6,13,"#7596aa");
      if (k === "classic" || k === "japanese" || k === "medieval") { r(13,-18,12,3,"#75462c"); r(40,-18,12,3,"#75462c"); }
    }
  }

  private drawEgg(c: CanvasRenderingContext2D, e: Egg): void {
    const shake = e.elapsed > e.incubation - 2 ? Math.round(Math.sin(e.elapsed * 24)) : 0;
    const x = Math.round(e.x) + shake, y = Math.floor(this.floor() - 10);
    c.fillStyle = "#b79871"; c.fillRect(x + 2, y, 6, 11); c.fillRect(x, y + 3, 10, 6);
    c.fillStyle = "#fff1cf"; c.fillRect(x + 3, y + 1, 4, 8); c.fillRect(x + 1, y + 3, 8, 5);
    if (e.elapsed > e.incubation - 2) {
      c.fillStyle = "#9d7654"; c.fillRect(x + 4, y + 2, 1, 3); c.fillRect(x + 5, y + 5, 2, 1);
    }
  }
  private drawLadder(c: CanvasRenderingContext2D, a: Actor): void {
    const retained = a.ladder && a.ladder.support === a.support && ["windowRest","windowWalk","windowExit"].includes(a.state) ? a.ladder : undefined;
    if (!isPerson(a.kind) || (!retained && !["ladderBuild","climb","windowMount","windowDescend"].includes(a.state))) return;
    const x = Math.round((retained?.x ?? a.targetX) + 9);
    const fullTop = Math.max(0,Math.round(a.supportY-12));
    const bottom = Math.min(this.floor(),Math.round(retained?.bottom ?? (a.targetY+SIZE)));
    const progress = a.state === "ladderBuild" ? clamp(1-a.timer/4,0,1) : 1;
    const top = Math.round(bottom-(bottom-fullTop)*progress);
    if (bottom <= top) return;
    c.fillStyle = "#594332";
    c.fillRect(x,top,3,bottom-top); c.fillRect(x+12,top,3,bottom-top);
    c.fillStyle = "#b48b59";
    for (let y=top+4;y+2<=bottom;y+=7) c.fillRect(x+3,y,9,2);
  }
  private drawActor(c: CanvasRenderingContext2D, a: Actor, t: number): void {
    const walking = a.state === "communityApproach" || a.state === "cross" || a.state === "walk" || a.state === "enter" || a.state === "leave" || a.state === "approach" || a.state === "social" ||
      a.state === "windowApproach" || a.state === "windowWalk" || a.state === "windowMount" || a.state === "windowExit" || a.state === "climb" || a.state === "windowDescend";
    const airborne = a.state === "fly" || a.state === "land" || a.state === "windowLand";
    const strideLength = a.kind === "duckling" ? 9 : a.kind === "goose" ? 17 : 14;
    const phase = a.strideDistance / strideLength * Math.PI * 2;
    const stepping = walking && a.moving;
    const swing = stepping ? Math.sin(phase) : 0;
    const lift = (p: number): number => stepping ? Math.round(Math.max(0, Math.cos(p)) * 4) : 0;
    const bob = stepping ? -Math.round(Math.abs(swing) * 2) : Math.round(Math.sin(t * 2 + a.id) * 0.6);
    c.save();
    c.translate(Math.floor(a.x + 16), Math.floor(a.y + 32));
    c.scale(a.dir, 1);
    c.translate(-16, -32);
    const small = a.kind === "duckling" ? 0.62 + Math.min(1, a.growth) * 0.38 : 1;
    const hatch = a.state === "hatch" ? clamp((2 - a.timer) / 1.3, 0.22, 1) : 1;
    if (small < 1 || hatch < 1) {
      c.translate(16, 32); c.scale(small, small * hatch); c.translate(-16, -32);
    }
    const r = (x: number, y: number, w: number, h: number, color: string): void => {
      c.fillStyle = color; c.fillRect(x, y, w, h);
    };
    if (!isPerson(a.kind)) {
      const goose = a.kind === "goose", baby = a.kind === "duckling";
      const body = goose ? "#eeeeec" : baby ? "#ffd65b" : "#f9c94e";
      const shade = goose ? "#b9c5cc" : "#d39b32";
      const orange = "#e48b31";
      r(3, 18 + bob, 20, 10, shade); r(5, 15 + bob, 19, 10, body);
      r(1, 16 + bob, 6, 5, shade);
      if (goose) {
        const neck = Math.round(swing * 2);
        r(19, 5 + bob, 5, 15, body); r(21 + neck, 3 + bob, 8, 8, "#fffdf4");
        r(28 + neck, 7 + bob, 4, 3, orange); r(26 + neck, 5 + bob, 2, 2, "#25303a");
      }
      else { r(19, 9 + bob, 10, 11, body); r(28, 14 + bob, 4, 4, orange); r(25, 11 + bob, 2, 2, "#302c28"); }
      if (airborne) {
        const flap = Math.round(Math.sin(t * 13 + a.id) * 7);
        r(7, 15 + flap, 12, 6, shade); r(4, 14 + flap * 2, 9, 5, body);
        r(10, 25, 6, 3, orange); r(17, 25, 5, 3, orange);
      } else {
        const leg = (hip: number, offset: number, raised: number, color: string): void => {
          const foot = hip + offset;
          r(hip, 24 + bob, 3, 4, color);
          r(Math.min(hip, foot), 27 + bob, Math.abs(offset) + 3, 2, color);
          r(foot, 27 + bob, 3, Math.max(1, 3 - raised - bob), color);
          r(foot - 1, 30 - raised, 7, 2, color);
        };
        leg(17, -Math.round(swing * 4), lift(phase + Math.PI), "#b86a28");
        leg(9, Math.round(swing * 4), lift(phase), orange);
        r(8, 18 + bob, 10, 6, shade); r(9, 18 + bob, 8, 3, body);
      }
    } else {
      const tool = a.state === "treeChop" || a.state === "treeApproach" ? "axe" : a.kind === "human" ? (["shovel", "hoe", "hammer", "water"] as const)[(a.id - 1) % 4] : a.kind === "robot" ? "wrench" : a.kind === "samurai" ? "sword" : "kunai";
      const stowed = a.state === "ladderBuild" || a.state === "climb" || a.state === "windowDescend" || a.state === "windowMount" || a.state === "fall" || a.state === "work" || a.state === "communityWork";
      const suit = a.kind === "ninja" ? "#333b52" : a.kind === "samurai" ? "#9d423e" : a.kind === "robot" ? "#819ca7" : "#517da9";
      const dark = a.kind === "robot" ? "#425c68" : "#263542";
      const face = a.kind === "robot" ? "#b8d6db" : "#e8bc91";
      r(11, 3 + bob, 12, 13, dark);
      r(13, 6 + bob, 10, 9, face);
      if (a.kind === "ninja") r(12, 9 + bob, 11, 4, dark);
      r(20, 8 + bob, 2, 2, a.kind === "robot" ? "#52e6d4" : "#332a2a");
      r(10, 15 + bob, 14, 10, suit);
      const step = Math.round(swing * 4);
      r(9, 24 + bob, 5, 4, dark); r(9 + step, 27 - lift(phase), 5, 5, dark);
      r(19, 24 + bob, 5, 4, dark); r(19 - step, 27 - lift(phase + Math.PI), 5, 5, dark);
      r(6 - Math.round(step / 2), 16 + bob, 5, 9, suit);
      r(24 + Math.round(step / 2), 17 + bob, 4, 7, face);
      if (a.state === "climb" || a.state === "windowDescend") {
        const reach=Math.round(Math.sin(phase)*5);
        r(24,9+reach,5,11,suit); r(28,7+reach,4,4,face);
        r(23,13-reach,5,8,suit); r(27,11-reach,4,4,face);
      } else if (a.state === "fall") {
        r(4,12,6,5,suit); r(24,10,7,5,face);
      } else if (a.state === "communityWork") {
        const hand = Math.floor(t*3)%2;
        r(25,hand?12:20,5,5,face);
        if(a.activity === "farm" || a.activity === "workshop") r(28,hand?17:24,3,7,"#95633c");
      } else if (a.state === "work" || a.state === "ladderBuild") {
        const raise = Math.floor(t * 3) % 2;
        r(25, raise ? 9 : 20, 3, 9, "#95633c");
        r(22, raise ? 7 : 18, 10, 4, "#a5adb4");
      } else if (a.state === "talk") {
        const hand = Math.floor(t * 2 + a.id) % 2;
        r(25, hand ? 12 : 17, 5, 4, face);
      }
      if (a.state === "windowApproach") {
        r(2, 12, 4, 18, "#95633c"); r(6, 14, 3, 15, "#b48b59");
      }
      // Equipment remains attached to the actor, including on ladders.
      const tx = stowed ? 3 : 27 + Math.round(step / 2);
      const ty = (stowed ? 10 : 16) + bob;
      const metal = "#c4d1d6", wood = "#95633c";
      if (tool === "axe") {
        const raised = a.state === "treeChop" && Math.floor(t*5)%2 === 0;
        const ay = raised ? 5 : 19;
        r(26,ay,3,12,wood); r(25,ay-2,8,5,metal); r(30,ay-3,3,7,"#788c97");
      } else if (tool === "shovel") {
        r(tx, ty - 5, 2, 15, wood); r(tx - 2, ty - 7, 6, 2, wood);
        r(tx - 2, ty + 8, 6, 5, metal); r(tx - 1, ty + 13, 4, 2, "#788c97");
      } else if (tool === "hoe") {
        r(tx, ty - 7, 2, 18, wood); r(tx - 4, ty - 8, 8, 3, metal); r(tx - 4, ty - 5, 3, 3, metal);
      } else if (tool === "hammer") {
        r(tx, ty - 3, 2, 12, wood); r(tx - 3, ty - 6, 8, 4, metal);
      } else if (tool === "water") {
        r(tx - 3, ty + 3, 8, 7, "#478e88"); r(tx - 1, ty, 5, 2, "#76b6ad");
        r(tx + 4, ty + 2, 4, 2, "#76b6ad"); r(tx + 7, ty, 2, 3, "#76b6ad");
      } else if (tool === "wrench") {
        r(tx, ty, 3, 11, metal); r(tx - 2, ty - 5, 2, 6, metal); r(tx + 3, ty - 5, 2, 6, metal); r(tx - 2, ty, 7, 2, metal);
      } else if (tool === "sword") {
        r(3, 10 + bob, 3, 18, "#8d7a60"); r(1, 12 + bob, 7, 2, "#d5b46e"); r(3, 6 + bob, 3, 6, dark);
      } else {
        r(5, 18 + bob, 2, 8, metal); r(3, 17 + bob, 6, 2, dark);
      }
      if (a.kind === "human" && (tool === "shovel" || tool === "hoe" || tool === "water")) {
        r(10, 2 + bob, 15, 4, "#b99754"); r(7, 6 + bob, 21, 2, "#d5b46e");
      }
      if (a.kind === "samurai") { r(10, 15 + bob, 14, 2, "#d5b46e"); r(12, 19 + bob, 10, 2, dark); }

    }
    c.restore();
    if (a.state === "hatch") {
      const x = Math.round(a.x + 10), y = Math.floor(a.y + SIZE - 4);
      c.fillStyle = "#fff1cf"; c.fillRect(x - 3, y, 5, 3); c.fillRect(x + 11, y - 1, 4, 4);
    }
  }

  public advance(width: number, height: number, elapsedSeconds: number): void {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
    if (!this.screens.length) this.resize(width, height);
    const now = Number.isFinite(elapsedSeconds) ? elapsedSeconds : (this.lastTime ?? 0);
    const dt = this.lastTime === undefined ? 0 : clamp(now - this.lastTime, 0, 0.15);
    this.lastTime = now;
    this.accumulatedTime += dt;
    this.spawnIn -= dt;
    if (this.spawnIn <= 0) { this.spawn(); this.spawnIn = rand(2.5, 4.5); }
    this.actors = this.actors.filter(a => {
      this.select(a.screen);
      const x = a.x, y = a.y;
      const keep = this.updateActor(a, dt);
      const distance = Math.hypot(a.x - x, a.y - y);
      a.moving = distance > 0.001;
      if (a.state !== "fly" && a.state !== "land" && a.state !== "windowLand" && a.state !== "fall") a.strideDistance += distance;
      return keep;
    });
    for (const id of this.manualDrops) if (!this.actors.some(a => a.id === id && a.state === "fall")) this.manualDrops.delete(id);
    this.updateHouses(dt); this.updateEggs(dt); this.updateTrees(dt);
  }

  public paint(context: CanvasRenderingContext2D, alreadyCleared = false): void {
    const now = this.lastTime ?? 0;
    context.save();
    context.imageSmoothingEnabled = false;
    if (!alreadyCleared) context.clearRect(0, 0, this.width, this.height);
    this.drawAtmosphere(context, now);
    for (const t of this.trees) if (t.screen === this.activeScreen) this.drawTree(context,t);
    for (const h of this.houses) this.drawHouse(context, h, now);
    for (const e of this.eggs) this.drawEgg(context, e);
    for (const a of this.actors) this.drawLadder(context,a);
    for (const a of this.actors) this.drawActor(context, a, now);
    context.restore();
  }
  public render(context: CanvasRenderingContext2D, width: number, height: number, elapsedSeconds: number): void {
    this.advance(width, height, elapsedSeconds);
    this.paint(context);
  }
}
export function createDesktopScene(): DesktopScene { return new DesktopScene(); }

export default DesktopScene;
