import { describe, it, expect, vi } from "vitest";
import { DesktopScene } from "../../apps/desktop/src/desktop-scene";
import { DesktopWorld } from "../../apps/desktop/src/desktop-world";
import { projectWindows, nearestLedge, landingLedge } from "../../apps/desktop/src/window-navigation";
import type { ScreenGeometry, WindowGeometry } from "@patico/platform";

const screen = (id: string, x = 0, scaleFactor = 1): ScreenGeometry => {
    const bounds = { x, y: 0, width: 800, height: 600 };
    return { id, bounds, workArea: { ...bounds }, scaleFactor };
};
const a = screen("A");
const b = screen("B", -800, 2);
function scene() { const s = new DesktopScene(); s.configure([a,b]); return s; }
function snapshot(s: DesktopScene) {
    return JSON.parse(s.saveState()) as {
        version: number; serial: number; spawnIn: number; elapsed: number;
        actors: Array<{ id: number; kind: string; screen: string; x: number; age: number; lifespan: number; speed: number; growth: number; layAt: number; laid: boolean; dir: number }>;
        eggs: Array<{ screen: string; x: number; elapsed: number; incubation: number }>;
        houses: Array<{ id: number; kind: string; screen: string; stage: number; mode: string; crop?: number; growth?: number }>;
        resources: { grain: number; food: number; tools: number; materials: number };
    };
}
function actor(id: number, kind = "duck") {
    return { id, kind, screen: "B", x: 50, age: 5, lifespan: 100, speed: 25, growth: 0, layAt: 30, laid: false, dir: 1 };
}
function seeded() {
    const s = scene(); const data = snapshot(s);
    data.serial = 1; data.actors = [actor(1)]; data.spawnIn = 5;
    expect(s.restoreState(JSON.stringify(data))).toBe(true);
    return s;
}
describe("ecosystem persistence", () => {
    it("round trips identity, resources and crop", () => {
        const s = seeded(); const data = snapshot(s);
        data.resources.grain = 7; Object.assign(data.houses[0]!, { kind: "farm", stage: 5, mode: "standing", crop: 2, growth: 0.4 });
        const restored = scene(); expect(restored.restoreState(JSON.stringify(data))).toBe(true);
        expect(snapshot(restored)).toEqual(data);
    });
    it("validates without mutation", () => {
        const s = seeded(); const before = s.saveState(); const data = snapshot(s); data.resources.food = 9;
        expect(s.validateState(JSON.stringify(data))).toBe(true); expect(s.saveState()).toBe(before);
    });
    it.each(["{", "null", "[]", "x".repeat(65537)])("rejects malformed payload %#", text => {
        const s = seeded(); const before = s.saveState(); expect(s.restoreState(text)).toBe(false); expect(s.saveState()).toBe(before);
    });
    const invalid: Array<[string, (d: ReturnType<typeof snapshot>) => void]> = [
        ["version", d => { d.version = 2; }],
        ["duplicate identity", d => { d.actors.push(actor(1)); }],
        ["duck cap", d => { d.serial = 3; d.actors = [actor(1),actor(2),actor(3)]; }],
        ["goose cap", d => { d.serial = 4; d.actors = Array.from({length:4},(_,i)=>actor(i+1,"goose")); }],
        ["human cap", d => { d.serial = 5; d.actors = Array.from({length:5},(_,i)=>actor(i+1,"human")); }],
        ["adult cap", d => { d.serial = 7; d.actors = [actor(1),actor(2),actor(3,"goose"),actor(4,"goose"),actor(5,"human"),actor(6,"human"),actor(7,"human")]; }],
        ["offspring cap", d => { d.serial = 3; d.actors = [actor(1,"duckling"),actor(2,"duckling"),actor(3,"duckling")]; }],
        ["negative resource", d => { d.resources.food = -1; }],
        ["invalid direction", d => { d.actors[0]!.dir = 0; }],
        ["invalid building stage", d => { d.houses[0]!.stage = 6; }],
        ["duplicate building", d => { d.houses[1]!.id = d.houses[0]!.id; }],
        ["invalid egg", d => { d.eggs = [{screen:"A",x:20,elapsed:5,incubation:2}]; }],
    ];
    it.each(invalid)("rejects %s transactionally", (_name, mutate) => {
        const s = seeded(); const before = s.saveState(); const data = snapshot(s); mutate(data);
        expect(s.validateState(JSON.stringify(data))).toBe(false); expect(s.restoreState(JSON.stringify(data))).toBe(false); expect(s.saveState()).toBe(before);
    });
    it("recovers missing display and clamps coordinates", () => {
        const s = seeded(); const data = snapshot(s); data.actors[0]!.x = 9999;
        const target = new DesktopScene(); target.configure([a]); expect(target.restoreState(JSON.stringify(data))).toBe(true);
        expect(target.frame().actors[0]).toMatchObject({id:1,screen:"A",x:768,y:568});
    });
    it("preserves identity on monitor removal", () => {
        const s = seeded(); s.configure([a]); expect(s.frame().actors[0]).toMatchObject({id:1,screen:"A",age:5});
    });
    it("hatches one egg into one terrestrial duckling", () => {
        const s = seeded(); const data = snapshot(s); data.eggs = [{screen:"B",x:80,elapsed:1.95,incubation:2}];
        expect(s.restoreState(JSON.stringify(data))).toBe(true); s.advance(800,600,0); s.advance(800,600,0.1);
        expect(s.frame().eggs).toHaveLength(0); expect(s.frame().actors).toHaveLength(2);
        expect(s.frame().actors[1]).toMatchObject({kind:"duckling",screen:"B",state:"hatch"});
    });
    it("advances watered crops", () => {
        const s = seeded(); const data = snapshot(s); Object.assign(data.houses[0]!,{kind:"farm",stage:5,mode:"standing",crop:2,growth:0.2});
        expect(s.restoreState(JSON.stringify(data))).toBe(true); s.advance(800,600,0); s.advance(800,600,0.1);
        expect(s.frame().houses[0]!.growth).toBeGreaterThan(0.2);
    });
    it("keeps global population bounded during deterministic simulation", () => {
        const mock = vi.spyOn(Math,"random").mockReturnValue(0.42);
        try {
            const s = scene();
            for(let i=0;i<=18000;i++) {
                s.advance(800,600,i/60); const f=s.frame();
                expect(f.actors.length+f.eggs.length+f.actors.filter(v=>v.state==="lay").length).toBeLessThanOrEqual(8);
                expect(f.houses).toHaveLength(2);
            }
        } finally { mock.mockRestore(); }
    });
});
describe("desktop topology and navigation", () => {
    it("deduplicates equivalent topology and preserves negative bounds", () => {
        const w = new DesktopWorld(); expect(w.update([a,b])).toBe(true); const old=w.screens;
        expect(w.update([b,a])).toBe(false); expect(w.screens).toBe(old); expect(w.version).toBe(1);
        expect(w.bounds).toEqual({x:-800,y:0,width:1600,height:600});
    });
    it("rejects duplicate monitor IDs without mutation", () => {
        const w=new DesktopWorld(); w.update([a]); const old=w.screens; expect(()=>w.update([a,a])).toThrow(); expect(w.screens).toBe(old);
    });
    const win = (id:string,x:number,y:number,width:number,height:number): WindowGeometry => ({id,bounds:{x,y,width,height},visible:true,focused:false});
    it("retains native Z-order and deduplicates windows", () => {
        const w=new DesktopWorld(); const x=win("x",100,100,300,200), y=win("y",200,50,100,100);
        expect(w.updateWindows([x,y])).toBe(true); const old=w.windows; expect(w.updateWindows([{...x},y])).toBe(false); expect(w.windows).toBe(old); expect(w.updateWindows([y,x])).toBe(true);
    });
    it("projects foreground clipping and swept landing", () => {
        const {ledges}=projectWindows(a,[win("front",200,50,100,100),win("back",100,100,300,200)],32);
        const back=ledges.filter(l=>l.id==="back"); expect(back.map(l=>[l.left,l.right])).toEqual([[100,168],[300,368]]);
        expect(nearestLedge(ledges,"back",320)).toBe(back[1]); expect(landingLedge(ledges,320,0,200,"")).toBe(back[1]); expect(landingLedge(ledges,320,0,200,"back")).toBeUndefined();
    });
});


describe("physical window ladders", () => {
    function setup(shared = false) {
        const s=scene(); const data=snapshot(s);
        data.serial=shared?2:1; data.spawnIn=10; data.actors=[{...actor(1,"human"),screen:"A",x:168}];
        if (shared) data.actors.push({...actor(2,"robot"),screen:"A",x:200});
        expect(s.restoreState(JSON.stringify(data))).toBe(true);
        s.setWindows([{id:"ladder",bounds:{x:200,y:200,width:300,height:400},visible:true,focused:true}]);
        const person=s.frame().actors[0]!;
        Object.assign(person,{state:"windowApproach",support:"ladder",supportX:200,supportY:200,side:-1,targetX:168,targetY:568,timer:22});
        if (!shared) s.advance(800,600,0);
        return {s,person};
    }
    it("climbs continuously and mounts the window", () => {
        const {s,person}=setup();
        s.advance(800,600,0.1); expect(person.state).toBe("ladderBuild");
        for(let i=2;i<=30;i++) s.advance(800,600,i/10);
        expect(person.state).toBe("ladderBuild"); expect(person.y).toBe(568);
        for(let i=31;i<=43;i++) s.advance(800,600,i/10);
        expect(person.state).toBe("climb"); expect(person.y).toBeLessThan(568); expect(person.x).toBe(168);
        for(let i=44;i<=160 && person.state!=="windowRest";i++) s.advance(800,600,i/10);
        expect(person.state).toBe("windowRest"); expect(person.y).toBe(168); expect(person.x).toBe(200);
    });
    it("retains the constructed ladder while resting and clears it when support closes", () => {
        const {s,person}=setup();
        for(let i=1;i<=160 && person.state!=="windowRest";i++) s.advance(800,600,i/10);
        expect(person.state).toBe("windowRest");
        expect(person.ladder).toEqual({x:168,bottom:600,support:"ladder",side:-1});
        s.setWindows([]); s.advance(800,600,17);
        expect(person.ladder).toBeUndefined();
    });
    it("reuses a completed ladder on the same unchanged route", () => {
        const {s,person}=setup(true);
        const owner=s.frame().actors[1]!;
        Object.assign(owner,{state:"windowRest",support:"ladder",supportX:200,supportY:200,x:200,y:168,timer:20,ladder:{x:168,bottom:600,support:"ladder",side:-1}});
        expect(person.state).toBe("windowApproach");
        s.advance(800,600,0);
        expect(person.state).toBe("climb");
        s.advance(800,600,0.1);
        expect(person.state).toBe("climb");
        expect(person.ladder).toEqual(owner.ladder);
        expect(person.ladder).not.toBe(owner.ladder);
        s.setWindows([]); s.advance(800,600,0.2);
        expect(person.ladder).toBeUndefined(); expect(owner.ladder).toBeUndefined();
    });
    it("cancels construction when the window closes", () => {
        const {s,person}=setup();
        s.advance(800,600,0.1); expect(person.state).toBe("ladderBuild");
        s.setWindows([]); s.advance(800,600,0.2); expect(person.state).toBe("fall");
    });
    it("descends on the ladder without free fall", () => {
        const {s,person}=setup();
        Object.assign(person,{state:"windowExit",x:200,y:168,timer:30});
        for(let i=1;i<=25 && person.state!=="windowDescend";i++) s.advance(800,600,i/10);
        expect(person.state).toBe("windowDescend");
        let time=3;
        for(let i=0;i<110 && person.state==="windowDescend";i++) {s.advance(800,600,time); time+=0.1;}
        expect(person.state).toBe("idle"); expect(person.y).toBe(568);
    });
    it("budgets exit time from actual distance and speed", () => {
        const {s,person}=setup();
        const mock=vi.spyOn(Math,"random").mockReturnValue(0.9);
        try {
            Object.assign(person,{state:"windowRest",x:330,y:168,speed:1,timer:0});
            s.advance(800,600,0.1);
            expect(person.state).toBe("windowExit");
            expect(person.timer).toBeGreaterThan(30);
        } finally { mock.mockRestore(); }
    });
    it("loses support safely when the window closes", () => {
        const {s,person}=setup();
        Object.assign(person,{state:"windowDescend",x:168,y:300,timer:30});
        s.setWindows([]); s.advance(800,600,0.1); expect(person.state).toBe("fall");
    });
});

describe("taskbar physical floor", () => {
    it.each([1,2])("restores above bottom reserved area at scale %s", (scale) => {
        const s = new DesktopScene();
        const m = screen("B",-800,scale);
        s.configure([{...m,workArea:{...m.bounds,height:552}}]);
        const data = snapshot(s); data.serial=1; data.actors=[actor(1,"human")];
        expect(s.restoreState(JSON.stringify(data))).toBe(true);
        expect(s.frame().actors[0]!.y).toBe(552/scale-32);
    });
    it("updates the floor when only the reserved area changes", () => {
        const s = seeded();
        s.configure([a,{...b,workArea:{...b.bounds,height:552}}]);
        expect(s.frame().actors[0]!.y).toBe(244);
    });
});

describe("native window discovery routes", () => {
    const maximized: WindowGeometry = {
        id: "maximized", bounds: {x:0,y:0,width:800,height:552}, visible:true, focused:true
    };
    const reserved = {...a,workArea:{...a.bounds,height:552}};
    it("creates visible interior routes for a maximized window", () => {
        const {ledges,climbs} = projectWindows(reserved,[maximized],32);
        expect(ledges).toHaveLength(1);
        expect(ledges[0]).toMatchObject({top:64,left:0,right:768});
        expect(climbs.map(r=>[r.x,r.mount])).toEqual([[0,32],[768,736]]);
    });
    it("keeps the maximized rail and routes DPI aware", () => {
        const doubled: ScreenGeometry = {
            id:"DPI",bounds:{x:-1600,y:0,width:1600,height:1200},
            workArea:{x:-1600,y:0,width:1600,height:1104},scaleFactor:2
        };
        const w = {...maximized,bounds:{x:-1600,y:0,width:1600,height:1104}};
        const {ledges,climbs} = projectWindows(doubled,[w],32);
        expect(ledges[0]).toMatchObject({top:64,left:0,right:768});
        expect(climbs.map(r=>[r.x,r.mount])).toEqual([[0,32],[768,736]]);
    });
    it("rejects routes occluded by foreground windows", () => {
        const front = {...maximized,id:"front",bounds:{x:0,y:0,width:800,height:552}};
        const {ledges,climbs}=projectWindows(reserved,[front,maximized],32);
        expect(ledges.some(l=>l.id==="maximized")).toBe(false);
        expect(climbs.some(r=>r.ledge.id==="maximized")).toBe(false);
    });
    it("autonomously builds and climbs before taking a construction job", () => {
        const s = new DesktopScene(); s.configure([reserved]);
        const data = snapshot(s); data.serial=1; data.spawnIn=10;
        data.actors=[{...actor(1,"human"),screen:"A",x:40}];
        expect(s.restoreState(JSON.stringify(data))).toBe(true);
        s.setWindows([maximized]);
        const person = s.frame().actors[0]!;
        Object.assign(person,{state:"walk",navCooldown:0,timer:5,targetX:120});
        s.advance(800,600,0);
        expect(person.state).toBe("windowApproach");
        let built=false;
        for (let i=1;i<=240 && person.state!=="windowRest";i++) {
            s.advance(800,600,i/10);
            if(person.state==="ladderBuild") built=true;
        }
        expect(built).toBe(true);
        expect(person.state).toBe("windowRest");
        expect(person.y).toBe(32);
        expect(person.x).toBe(32);
    });
});

 describe("tree lifecycle", () => {
    it("grows gradually and keeps population bounded", () => {
        const s = scene();
        for(let i=0;i<=40;i++) s.advance(800,600,i/10);
        const tree=s.frame().trees[0]!;
        expect(tree.growth).toBeGreaterThan(0); expect(tree.growth).toBeLessThan(1);
        for(let i=41;i<=1800;i++) s.advance(800,600,i/10);
        expect(tree.growth).toBe(1);
        expect(s.frame().trees.length).toBeLessThanOrEqual(8);
    });
    it("persists growth and rejects invalid growth transactionally", () => {
        const s=scene(); for(let i=0;i<=40;i++) s.advance(800,600,i/10);
        const other=scene(); expect(other.restoreState(s.saveState())).toBe(true);
        expect(other.frame().trees).toEqual(s.frame().trees);
        const before=other.saveState(); const data=JSON.parse(before); data.trees[0].growth=2;
        expect(other.restoreState(JSON.stringify(data))).toBe(false); expect(other.saveState()).toBe(before);
    });
    it("removes trees on disconnected displays", () => {
        const s=scene(); for(let i=0;i<=1000;i++) s.advance(800,600,i/10);
        s.configure([a]); expect(s.frame().trees.every(t=>t.screen===a.id)).toBe(true);
    });
});

describe("tree harvesting", () => {
    it("approaches, chops, falls and credits wood once", () => {
        const s=scene(); const data=JSON.parse(s.saveState());
        data.serial=1; data.spawnIn=10; data.actors=[{...actor(1,"human"),screen:"A",x:80}];
        data.trees=[{screen:"A",x:120,growth:1}]; data.treeSpawnIn=12;
        expect(s.restoreState(JSON.stringify(data))).toBe(true);
        const person=s.frame().actors[0]!; Object.assign(person,{state:"idle",timer:0,activityCooldown:0});
        s.advance(800,600,0); expect(person.state).toBe("treeApproach");
        for(let i=1;i<=10;i++) s.advance(800,600,i/10);
        expect(person.state).toBe("treeChop");
        for(let i=11;i<=40;i++) s.advance(800,600,i/10);
        expect(s.frame().trees[0]!.fall).toBeGreaterThanOrEqual(0);
        for(let i=41;i<=70;i++) s.advance(800,600,i/10);
        expect(s.frame().trees).toHaveLength(0);
        expect(snapshot(s).resources.materials).toBe(3);
    });
    it("reserves a mature tree for only one worker", () => {
        const s=scene(); const data=JSON.parse(s.saveState());
        data.serial=2; data.spawnIn=10; data.actors=[{...actor(1,"human"),screen:"A",x:80},{...actor(2,"human"),screen:"A",x:160}];
        data.trees=[{screen:"A",x:120,growth:1}]; data.treeSpawnIn=12;
        expect(s.restoreState(JSON.stringify(data))).toBe(true);
        for(const person of s.frame().actors) Object.assign(person,{state:"idle",timer:0,activityCooldown:0});
        s.advance(800,600,0);
        expect(s.frame().actors.filter(p=>p.state==="treeApproach")).toHaveLength(1);
    });
});

 describe("character grab contract", () => {
    it("holds a character without advancing its autonomous movement", () => {
        const s=seeded(); const a=s.frame().actors[0]!;
        expect(s.grab(a.screen,a.x+16,a.y+16)).toBe(a.id);
        expect(s.drag(a.id,"A",200,100)).toBe(true);
        const age=a.age; s.advance(800,600,0); s.advance(800,600,0.1);
        expect(a).toMatchObject({screen:"A",x:184,y:84,state:"held",age});
        expect(s.drop(a.id)).toBe(true); expect(a.state).toBe("fall");
    });
    it("rejects empty space and invalid drag coordinates", () => {
        const s=seeded(); const a=s.frame().actors[0]!;
        expect(s.grab("B",0,0)).toBeNull();
        expect(s.grab(a.screen,a.x+16,a.y+16)).toBe(a.id);
        expect(s.drag(a.id,"missing",100,100)).toBe(false);
        expect(s.drag(a.id,"A",NaN,100)).toBe(false);
        expect(s.grab(a.screen,a.x+16,a.y+16)).toBeNull();
        expect(s.drop(a.id)).toBe(true); expect(s.drop(a.id)).toBe(false);
    });
 });

 describe("manual drop physics", () => {
    it("falls vertically with acceleration and resumes walking on the floor", () => {
        const s=seeded(); const p=s.frame().actors[0]!;
        expect(s.grab(p.screen,p.x+16,p.y+16)).toBe(p.id);
        expect(s.drag(p.id,"A",200,100)).toBe(true);
        expect(s.drop(p.id)).toBe(true);
        s.advance(800,600,0); s.advance(800,600,0.1);
        const first=p.y; expect(first).toBeGreaterThan(84);
        s.advance(800,600,0.2); expect(p.y-first).toBeGreaterThan(first-84);
        expect(p.x).toBe(184);
        for(let i=3;i<=30 && p.state==="fall";i++) s.advance(800,600,i/10);
        expect(p.y).toBe(568); expect(p.state).toBe("walk"); expect(p.vy).toBe(0);
    });
    it("lands on a window without passing through its top", () => {
        const s=seeded(); const p=s.frame().actors[0]!;
        s.setWindows([{id:"drop-platform",bounds:{x:100,y:200,width:400,height:300},visible:true,focused:true}]);
        expect(s.grab(p.screen,p.x+16,p.y+16)).toBe(p.id);
        expect(s.drag(p.id,"A",200,100)).toBe(true); expect(s.drop(p.id)).toBe(true);
        s.advance(800,600,0);
        for(let i=1;i<=20 && p.state==="fall";i++) s.advance(800,600,i/10);
        expect(p).toMatchObject({state:"windowRest",support:"drop-platform",y:168,vy:0});
    });
 });

describe("desktop population and movement controls", () => {
    it("accepts expanded capacity and restores existing population after lowering target", () => {
        const s = scene(); expect(s.setPopulationLimit(24)).toBe(true);
        const data = snapshot(s); data.serial=12;
        data.actors=Array.from({length:12},(_,i)=>actor(i+1,"human"));
        expect(s.restoreState(JSON.stringify(data))).toBe(true);
        expect(s.setPopulationLimit(8)).toBe(true);
        const restored=scene(); expect(restored.restoreState(s.saveState())).toBe(true);
        expect(restored.populationLimit).toBe(8); expect(restored.frame().actors).toHaveLength(12);
        expect(restored.setPopulationLimit(25)).toBe(false);
    });
    it("bounds movement multiplier without changing saved base speeds", () => {
        const s=seeded(); const before=s.saveState();
        expect(s.setMovementMultiplier(3)).toBe(true);
        expect(s.setMovementMultiplier(0)).toBe(false);
        expect(s.setMovementMultiplier(NaN)).toBe(false);
        expect(JSON.parse(s.saveState()).actors).toEqual(JSON.parse(before).actors);
    });
});

describe("movement settings persistence", () => {
    it("restores speed and population together", () => {
        const s=seeded(); s.setPopulationLimit(18); s.setMovementMultiplier(2.4);
        const restored=scene(); expect(restored.restoreState(s.saveState())).toBe(true);
        expect(restored.movementSpeed).toBe(2.4); expect(restored.populationLimit).toBe(18);
    });
    it("defaults legacy speed and rejects invalid speed transactionally", () => {
        const s=seeded(); s.setMovementMultiplier(2); const before=s.saveState();
        for (const value of [0,4,null,"2"]) {
            const data=JSON.parse(before); data.movementMultiplier=value;
            expect(s.restoreState(JSON.stringify(data))).toBe(false); expect(s.saveState()).toBe(before);
        }
        const legacy=JSON.parse(before); delete legacy.movementMultiplier;
        expect(s.restoreState(JSON.stringify(legacy))).toBe(true); expect(s.movementSpeed).toBe(1);
    });
});
