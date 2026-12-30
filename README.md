# Starship Evolution

Open the arena and the first generation starts immediately. A cube and a ruler fight while a worker evaluates them alongside their offspring. After each fight the top two designs appear automatically. **Evolution** shows the live population and recent survivors without pausing the fight.

## Run

Use Node 22.12 or newer. Run `npm ci` once, then `npm run dev` and open the local address Vite prints. Run `npm test` for simulation checks and `npm run build` for the production bundle. The viewer uses Three.js and WebGL 2. The simulator runs without a renderer in Node or a browser worker.

## What evolves

- The starting ships are a 4 × 4 × 4 m cube and a 16 × 1 × 4 m ruler. Both have 64 m³ of volume, 16 m² of head-on area, 100 hull points, two machine guns, a laser, a missile launcher and six thrusters.
- Each generation includes both parents and six offspring. All offspring inherit and mutate thruster faces and control weights. Two preserve a parent's hull. The other four can also change dimensions and primitive family. Each child also has a 50% chance to exchange a weapon. Mount faces are inherited from the parent providing the hull.
- Every hull gets four weapon points. A machine gun, laser or guided missile launcher costs one. A sniper cannon costs two. Its 1.95 m barrel fires a faster, tighter group but reloads slowly. Upgrading removes the last other one-point gun. Downgrading restores one machine gun.
- Each candidate faces both parents over two seeds on both sides, giving eight evaluations per candidate and 64 per generation. The live duel uses the first seed and is included in the worker's evaluation. Winning it does not guarantee selection. Fitness combines win fraction (75%, draws worth half a win) and remaining hull advantage (25%, scaled from ±100 to 0–1). Flight paths, speed and style earn no points.
- The two highest-ranked distinct genomes seed the next generation. Seeds advance by two. Refreshing resets the run. Keeping the arena visible lets it continue. Opening Shipyard, settings or batch pauses the fight.

## Flight

Every 100 ms an inherited linear controller reads local opponent displacement, relative velocity, own velocity, predicted projectile miss vector, threat urgency and hull integrity. Its four outputs request local X, Y and Z thrust and a roll rate. There are no paths, preferred distances or timed maneuvers. Both initial controllers use the same weights selected after seven generations of cube duels starting from zero weights, with hull changes disabled and seeds 69 through 81 in steps of two. Both initial layouts have one jet on each face.

A shared pilot compares that thrust proposal with coasting and thrust on each local axis at the requested effort. It estimates damage dealt minus return fire and incoming hits over 0.8 seconds. A tie favors the option dealing more damage. Only installed thrusters can produce acceleration. The estimate considers gun cooldowns, unobstructed barrels, projected hull dimensions, spread, current acceleration and the paths of rounds already in flight. The forecast holds orientations fixed and extrapolates missiles along their current velocity. The actual simulation continues to turn ships and guide missiles each tick.

A gun cannot fire with its barrel sunk into the target. There is no proximity score, contact penalty or weapon-specific steering rule. Reverse thrust can keep a precision cannon effective while making a machine gun miss. The same pilot can also decide to close in.

An installed nozzle accelerates the ship opposite its exhaust. Stacking ports trades directional coverage for more thrust along that axis. Ships coast between impulses. Speed is capped at 16 m/s and acceleration at 22 m/s². The center of each ship rebounds at the 32 m arena radius. Ship contact uses equal masses with approximate curved contacts. The shared orientation controller aims the weapon battery independently of translation. An approximate size-dependent turn limit slows long hulls. Individual nozzle torque is omitted.

The simulation uses 60 fixed ticks per second. Ballistic segments and guided missiles are tested against moving, oriented solids. Lasers are instantaneous. External details including weapons and thrusters are visual attachments outside the hull hitbox. Rear hits degrade drive power. Other hits slow weapon recharge. Both sides can fire on the final tick. At 60 seconds the higher remaining hull wins.

## Optional controls

- Choose **0.5×, 1×, 2×, 4×, 8×, 16× or 32×** during a fight. The same speed applies to the pause between generations. Physics still runs at 60 ticks per simulated second. At high speeds, scoring splits across up to four workers. Each generation still waits for all 64 evaluations, so actual throughput depends on the CPU.

- **Auto** follows the action with a stable world orientation. Color trails trace the ships' centers. **Fixed** shows the entire arena. **A → B** and **B → A** look down the line between the ships. Drag to orbit and scroll to zoom.
- **Telemetry** shows path length, speed, current acceleration, projected area and weapon effectiveness. Accuracy belongs to the shooter.
- **Shipyard** changes hulls, ratios, mount faces and thruster positions. Applying changes starts a new lineage. **Run batch** repeats a fixed matchup without breeding and reports the fraction of simulation ticks when the hulls required contact resolution.
- Space pauses, period steps one tick, R replays the current duel, F restores Auto, and G toggles the grid.

See [flight](src/flight.js), [combat](src/sim.js) and [selection](src/experiments.js).
