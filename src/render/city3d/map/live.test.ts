import { describe, expect, it } from 'vitest';
import { COORDS, districtPlan, placeIn } from '../../../world/places';
import { toMetres } from '../../../world/map/chunk';
import { fuelStationsFor } from '../../../world/map/pois';
import { NORTH_LONDON_STOPS } from '../../../world/map/northLondonDrive';
import { steady } from '../shapes';
import { liveMapFor } from './live';
import { RoadTraffic } from './roadTraffic';
import { Walkers } from './walkers';

const districts = Object.keys(COORDS.london);
const london = (d: string, year = 2026) => liveMapFor(districtPlan('london', d), year);

describe('playable London street patches', () => {
  it('starts on a real connected road in all 30 districts and puts every place door at a reachable street edge', async () => {
    expect(districts).toHaveLength(30);
    for (const district of districts) for (const year of [1950, 2026]) {
      const map = (await london(district, year))!;
      expect(map, `${district} should load a real road patch`).toBeDefined();
      expect(map.roads().length, `${district} should show local road lines`).toBeGreaterThan(0);
      const plan = districtPlan('london', district);
      expect(map.doors.map((d) => d.id).sort(), `${district} should keep every place id`).toEqual(plan.places.map((p) => p.id).sort());
      expect(new Set(map.doors.map((d) => d.id)).size, `${district} ids are unique`).toBe(map.doors.length);
      for (const door of map.doors) {
        const what = `${district} ${year} ${door.name}`;
        expect(door.name.trim(), `${district} has a blank place label`).not.toBe('');
        expect(Number.isFinite(door.x) && Number.isFinite(door.z), `${what} has an invalid position`).toBe(true);
        const road = map.nearRoad(door.x, door.z)!;
        expect(road.off, `${what} should be reachable from a road`).toBeLessThanOrEqual(road.edge.w / 2 + 8);
        expect(road.off, `${what} should not be in the traffic`).toBeGreaterThan(road.edge.w / 2);
        expect(map.inWall(door.x, door.z, 0.45), `${what} should be outside building walls`).toBe(false);
        // And you can really walk there: the straight way from the road is open.
        for (let t = 0; t <= 1; t += 0.1) expect(map.inWall(door.x + (road.x - door.x) * t, door.z + (road.z - door.z) * t, 0.15), `${what} has a wall in the way`).toBe(false);
        for (const other of map.doors) if (other !== door) expect(Math.hypot(other.x - door.x, other.z - door.z), `${what} shares a step with ${other.name}`).toBeGreaterThan(5);
      }
      expect(map.inWall(map.start.x, map.start.z, 0.34), `${district} start is outside`).toBe(false);
      expect(Math.hypot(map.start.x - map.doors.find((d) => d.kind === 'home')!.x, map.start.z - map.doors.find((d) => d.kind === 'home')!.z), `${district} starts at home`).toBeLessThan(3);
      expect(map.nearRoad(map.car.x, map.car.z)!.off, `${district} car is at the kerb`).toBeLessThan(map.nearRoad(map.car.x, map.car.z)!.edge.w / 2 + 0.6);
      expect(map.inWall(map.car.x, map.car.z, 0.8), `${district} car is not in a wall`).toBe(false);
    }
  }, 60_000);

  it('keeps non-London scenes on their existing renderer', async () => {
    expect(await liveMapFor(districtPlan('berlin', Object.keys(COORDS.berlin)[0]!), 2026)).toBeUndefined();
  });

  it('sets a journey at the distance its time was set for, and puts people by the door they were by', async () => {
    const plan = districtPlan('london', 'Hackney'); const [home, work] = [placeIn(plan, 'home').door, placeIn(plan, 'work').door];
    const map = (await liveMapFor(plan, 1985, { from: home, to: work, driving: true, people: [{ x: home.x + 2.4, z: home.z }] }))!;
    const metres = Math.abs(home.x - work.x) + Math.abs(home.z - work.z);
    expect(map.target).toEqual({ x: map.doors.find((d) => d.kind === 'work')!.x, z: map.doors.find((d) => d.kind === 'work')!.z });
    expect(map.way(map.start.x, map.start.z)!.metres).toBeLessThan(metres + 40); expect(map.isOnRoad(map.start.x, map.start.z)).toBe(true);
    const door = map.doors.find((d) => d.kind === 'home')!; expect(Math.hypot(map.people[0]!.x - door.x, map.people[0]!.z - door.z)).toBeLessThan(4); expect(map.isOnRoad(map.people[0]!.x, map.people[0]!.z)).toBe(false);
  });

  it('keeps the same district lighting and layout for Wembley on every visit', async () => {
    const map = (await london('Wembley'))!;
    expect({ x: map.start.x, z: map.start.z, angle: map.start.angle, doors: map.doors.map((d) => d.id).sort(), roads: map.roads().length }).toEqual(await (async () => {
      const again = (await london('Wembley'))!;
      return { x: again.start.x, z: again.start.z, angle: again.start.angle, doors: again.doors.map((d) => d.id).sort(), roads: again.roads().length };
    })());
  });

  it('keeps walkers safe when the ground under them streams to a new patch', async () => {
    const map = (await london('Wembley'))!;
    const start = toMetres('london', 51.552, -0.28); const here = { x: start.x - map.center.x, z: start.z - map.center.z };
    await map.follow(here.x, here.z);
    const folk = new Walkers(map, steady(7), 24, here);
    const far = toMetres('london', NORTH_LONDON_STOPS[2].lat, NORTH_LONDON_STOPS[2].lon);
    const there = { x: far.x - map.center.x, z: far.z - map.center.z };
    await map.follow(there.x, there.z);
    expect(() => { for (let i = 0; i < 120; i++) folk.step(1 / 30, { ...there, vx: 0, vz: 0, car: false }); }).not.toThrow();
    expect(folk.people.length).toBeGreaterThan(0);
    expect(folk.people.every((w) => Number.isFinite(w.x) && Number.isFinite(w.z))).toBe(true);
  });

  it('can be driven from Wembley to Finchley without running out of road, and finds the pumps on the way', async () => {
    const map = (await london('Wembley'))!; const end = toMetres('london', NORTH_LONDON_STOPS[4].lat, NORTH_LONDON_STOPS[4].lon);
    const seen = new Set(map.fuelStations().map((s) => s.id)); let versions = 0;
    const { northLondonDrive } = await import('../../../world/map/northLondonDrive'); const { readFileSync, readdirSync } = await import('node:fs');
    const line = northLondonDrive(readdirSync('src/world/map/london').map((f) => JSON.parse(readFileSync(`src/world/map/london/${f}`, 'utf8')))).route;
    for (let i = 1; i < line.length; i++) {
      const n = Math.ceil(Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.z - line[i - 1]!.z) / 40);
      for (let k = 1; k <= n; k++) {
        const x = line[i - 1]!.x + ((line[i]!.x - line[i - 1]!.x) * k) / n - map.center.x; const z = line[i - 1]!.z + ((line[i]!.z - line[i - 1]!.z) * k) / n - map.center.z;
        const v = map.version; await map.follow(x, z); versions += map.version - v;
        expect(map.open(x, z)).toBe(true); expect(map.isOnRoad(x, z), `${x},${z}`).toBe(true); map.fuelStations().forEach((s) => seen.add(s.id));
      }
    }
    expect(Math.hypot(line.at(-1)!.x - end.x, line.at(-1)!.z - end.z)).toBeLessThan(80); expect(versions).toBeGreaterThan(20);
    // The other two are a turning or two off that line.
    for (const s of fuelStationsFor('london', 2026)) { await map.follow(s.position.x - map.center.x - 400, s.position.z - map.center.z); await map.follow(s.position.x - map.center.x, s.position.z - map.center.z); map.fuelStations().forEach((f) => seen.add(f.id)); }
    expect([...seen].sort()).toEqual(['london:finchley:high-road-fuel', 'london:neasden:north-circular-fuel', 'london:wembley:empire-way-fuel']);
    for (const s of map.fuelStations()) {
      await map.follow(s.x - 300, s.z); await map.follow(s.x, s.z);
      const real = fuelStationsFor('london', 2026).find((f) => f.id === s.id)!.position; const road = map.nearRoad(s.x, s.z)!;
      expect(Math.hypot(real.x - map.center.x - s.x, real.z - map.center.z - s.z), s.id).toBeLessThan(150); expect(map.inWall(s.x, s.z, 0.9), s.id).toBe(false); expect(road.off, s.id).toBeGreaterThan(road.edge.w / 2 + 2); expect(road.off, s.id).toBeLessThan(road.edge.w / 2 + 12);
    }
  }, 60_000);

  it('has traffic that keeps to the road and out of each other, and people who keep out of walls', async () => {
    for (const district of ['Wembley', 'Brixton', 'Hackney']) {
      const map = (await london(district))!; const here = { x: map.start.x, z: map.start.z }; const roll = steady(7);
      const cars = new RoadTraffic(map, roll, 14, here); const folk = new Walkers(map, roll, 26, here);
      expect(cars.drivers.length, district).toBeGreaterThan(9); expect(folk.people.length, district).toBeGreaterThan(16);
      let [off, touching, samples, moved, walls] = [0, 0, 0, 0, 0];
      for (let t = 0; t < 60 * 60; t++) {
        cars.step(1 / 60, folk.people.filter((w) => w.crossing).map((w) => ({ x: w.x, z: w.z, vx: 0, vz: 0, r: 0.4, person: true })), here); folk.step(1 / 60, { ...here, vx: 0, vz: 0, car: false });
        if (t % 30) continue;
        for (const d of cars.drivers) { samples++; moved += d.v; const n = map.nearRoad(d.x, d.z)!; if (n.off > n.edge.w / 2 + 0.8) off++; for (const o of cars.drivers) if (o !== d && Math.hypot(o.x - d.x, o.z - d.z) < 1.5) touching++; }
        for (const w of folk.people) if (map.inWall(w.x, w.z, 0.2)) walls++;
      }
      expect(off / samples, `${district} off the road`).toBeLessThan(0.03); expect(touching / samples, `${district} into each other`).toBeLessThan(0.02); expect(moved / samples, `${district} gets about`).toBeGreaterThan(3); expect(walls, `${district} people in walls`).toBe(0);
    }
  }, 60_000);
  it('has people on Olympic Way, walking its length and clear of the walls, and knows its name', async () => {
    const map = (await london('Wembley'))!; const p = toMetres('london', 51.56, -0.2796); const here = { x: p.x - map.center.x, z: p.z - map.center.z }; await map.follow(here.x, here.z);
    expect(map.roadName(here.x, here.z)).toBe('Olympic Way');
    const folk = new Walkers(map, steady(11), 30, here); const on = () => folk.people.filter((w) => map.ground.walk(w.x + map.center.x, w.z + map.center.z)).length; expect(on()).toBeGreaterThan(12);
    const was = folk.people.map((w) => ({ x: w.x, z: w.z })); for (let t = 0; t < 60 * 40; t++) folk.step(1 / 60, { ...here, vx: 0, vz: 0, car: false });
    expect(on()).toBeGreaterThan(12); expect(folk.people.filter((w, i) => Math.hypot(w.x - was[i]!.x, w.z - was[i]!.z) > 5).length).toBeGreaterThan(20); expect(folk.people.some((w) => map.inWall(w.x, w.z, 0.2))).toBe(false);
  });
});
