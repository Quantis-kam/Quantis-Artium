import type * as ThreeTypes from 'three';
import type { FloorplanConfig3D, SpatialPinMetadata } from '@/db/schema';
import type { SpatialPinKind } from '@/db/schema/enums';

export interface ProceduralPinInput {
  id: string;
  kind: SpatialPinKind;
  posX: number;
  posY: number;
  posZ: number;
  color: string;
  metadataJson: SpatialPinMetadata | null;
}

interface SharedPalette {
  darkWood: ThreeTypes.MeshStandardMaterial;
  warmOak: ThreeTypes.MeshStandardMaterial;
  brass: ThreeTypes.MeshStandardMaterial;
  linenWhite: ThreeTypes.MeshStandardMaterial;
  ceramic: ThreeTypes.MeshStandardMaterial;
  velvetGreen: ThreeTypes.MeshStandardMaterial;
  glass: ThreeTypes.MeshPhysicalMaterial | ThreeTypes.MeshStandardMaterial;
  glowLamp: ThreeTypes.MeshStandardMaterial;
  foliage: ThreeTypes.MeshStandardMaterial;
  terracotta: ThreeTypes.MeshStandardMaterial;
}

function createSharedPalette(THREE: typeof ThreeTypes): SharedPalette {
  return {
    darkWood: new THREE.MeshStandardMaterial({
      color: '#3a271c',
      roughness: 0.55,
      metalness: 0.08,
    }),
    warmOak: new THREE.MeshStandardMaterial({
      color: '#9e6b43',
      roughness: 0.48,
      metalness: 0.05,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: '#d9b26f',
      roughness: 0.28,
      metalness: 0.78,
    }),
    linenWhite: new THREE.MeshStandardMaterial({
      color: '#f7f3ea',
      roughness: 0.85,
      metalness: 0.02,
    }),
    ceramic: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.2,
      metalness: 0.05,
    }),
    velvetGreen: new THREE.MeshStandardMaterial({
      color: '#1b5b47',
      roughness: 0.72,
      metalness: 0.05,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: '#bfe3e8',
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.45,
    }),
    glowLamp: new THREE.MeshStandardMaterial({
      color: '#ffdf9e',
      emissive: '#ffb84d',
      emissiveIntensity: 0.9,
      roughness: 0.3,
    }),
    foliage: new THREE.MeshStandardMaterial({
      color: '#2b6f4b',
      roughness: 0.78,
      metalness: 0.02,
    }),
    terracotta: new THREE.MeshStandardMaterial({
      color: '#b56e4c',
      roughness: 0.75,
      metalness: 0.04,
    }),
  };
}

function findFloorSurfaceY(
  config: FloorplanConfig3D,
  x: number,
  z: number
): number {
  let surfaceY = 0;
  for (const zone of config.zones ?? []) {
    const halfW = zone.width / 2;
    const halfD = zone.depth / 2;
    if (
      x >= zone.x - halfW &&
      x <= zone.x + halfW &&
      z >= zone.z - halfD &&
      z <= zone.z + halfD
    ) {
      surfaceY = Math.max(surfaceY, zone.height ?? 0.14);
    }
  }
  return surfaceY;
}

export function getMarkerElevation(pin: ProceduralPinInput): number {
  const shape = pin.metadataJson?.shape ?? 'beacon';
  if (shape === 'bed') {
    return Math.max(pin.posY, 1.65);
  }
  if (shape === 'beacon') {
    return Math.max(pin.posY, 1.7);
  }
  return Math.max(pin.posY, 1.35);
}

function buildDiningChair(
  THREE: typeof ThreeTypes,
  palette: SharedPalette,
  seatMaterial: ThreeTypes.MeshStandardMaterial,
  castShadows: boolean
): ThreeTypes.Group {
  const chair = new THREE.Group();
  const legOffsets: Array<[number, number]> = [
    [-0.17, -0.17],
    [0.17, -0.17],
    [-0.17, 0.17],
    [0.17, 0.17],
  ];

  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.Mesh(
      new THREE.BoxGeometry(0.038, 0.44, 0.038),
      palette.darkWood
    );
    leg.position.set(lx, 0.22, lz);
    leg.castShadow = castShadows;
    chair.add(leg);
  }

  const cushion = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.06, 0.42),
    seatMaterial
  );
  cushion.position.set(0, 0.46, 0);
  cushion.castShadow = castShadows;
  chair.add(cushion);

  const backrest = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.36, 0.055),
    seatMaterial
  );
  backrest.position.set(0, 0.67, -0.185);
  backrest.rotation.x = -0.08;
  backrest.castShadow = castShadows;
  chair.add(backrest);

  return chair;
}

function addPlaceSetting(
  THREE: typeof ThreeTypes,
  palette: SharedPalette,
  group: ThreeTypes.Group,
  x: number,
  tableTopY: number,
  z: number,
  seg: number
): void {
  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.1, 0.02, seg),
    palette.ceramic
  );
  plate.position.set(x, tableTopY + 0.015, z);
  group.add(plate);

  const glassCup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.028, 0.09, Math.max(8, seg / 2)),
    palette.glass
  );
  glassCup.position.set(x + 0.12, tableTopY + 0.045, z + 0.04);
  group.add(glassCup);
}

function addTableCenterpieceLamp(
  THREE: typeof ThreeTypes,
  palette: SharedPalette,
  group: ThreeTypes.Group,
  tableTopY: number,
  seg: number
): void {
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.06, 0.03, seg),
    palette.brass
  );
  base.position.set(0, tableTopY + 0.015, 0);
  group.add(base);

  const lantern = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.045, 0.13, seg),
    palette.glowLamp
  );
  lantern.position.set(0, tableTopY + 0.095, 0);
  group.add(lantern);
}

function buildTableRect(
  THREE: typeof ThreeTypes,
  palette: SharedPalette,
  accentColor: string,
  width: number,
  depth: number,
  mobileLightMode: boolean,
  castShadows: boolean
): ThreeTypes.Group {
  const group = new THREE.Group();
  const seg = mobileLightMode ? 10 : 18;
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.65,
  });

  // Tabletop + underside apron
  const top = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.055, depth),
    palette.warmOak
  );
  top.position.set(0, 0.75, 0);
  top.castShadow = castShadows;
  top.receiveShadow = castShadows;
  group.add(top);

  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.88, 0.05, depth * 0.82),
    palette.darkWood
  );
  apron.position.set(0, 0.7, 0);
  group.add(apron);

  // 4 corners legs
  const lx = width / 2 - 0.1;
  const lz = depth / 2 - 0.1;
  const legCorners: Array<[number, number]> = [
    [-lx, -lz],
    [lx, -lz],
    [-lx, lz],
    [lx, lz],
  ];
  for (const [x, z] of legCorners) {
    const leg = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.72, 0.06),
      palette.darkWood
    );
    leg.position.set(x, 0.36, z);
    leg.castShadow = castShadows;
    group.add(leg);
  }

  // Table runner & settings
  const runner = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.82, 0.014, depth * 0.34),
    palette.linenWhite
  );
  runner.position.set(0, 0.785, 0);
  group.add(runner);

  const tableTopY = 0.78;
  addTableCenterpieceLamp(THREE, palette, group, tableTopY, seg);

  const seatSpread = width * 0.25;
  const seatZOffset = depth / 2 - 0.22;
  addPlaceSetting(THREE, palette, group, -seatSpread, tableTopY, seatZOffset, seg);
  addPlaceSetting(THREE, palette, group, seatSpread, tableTopY, seatZOffset, seg);
  addPlaceSetting(THREE, palette, group, -seatSpread, tableTopY, -seatZOffset, seg);
  addPlaceSetting(THREE, palette, group, seatSpread, tableTopY, -seatZOffset, seg);

  // 4 chairs facing inward around long sides
  const chairZ = depth / 2 + 0.28;
  const chairPositions: Array<{ x: number; z: number; rotY: number }> = [
    { x: -seatSpread, z: -chairZ, rotY: 0 },
    { x: seatSpread, z: -chairZ, rotY: 0 },
    { x: -seatSpread, z: chairZ, rotY: Math.PI },
    { x: seatSpread, z: chairZ, rotY: Math.PI },
  ];
  for (const pos of chairPositions) {
    const chair = buildDiningChair(THREE, palette, accentMat, castShadows);
    chair.position.set(pos.x, 0, pos.z);
    chair.rotation.y = pos.rotY;
    group.add(chair);
  }

  return group;
}

function buildTableRound(
  THREE: typeof ThreeTypes,
  palette: SharedPalette,
  accentColor: string,
  diameter: number,
  mobileLightMode: boolean,
  castShadows: boolean
): ThreeTypes.Group {
  const group = new THREE.Group();
  const radius = Math.max(diameter / 2, 0.55);
  const seg = mobileLightMode ? 14 : 26;
  const seatMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.65,
  });

  // Circular wood/marble top + brass rim
  const top = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 0.05, seg),
    palette.warmOak
  );
  top.position.set(0, 0.75, 0);
  top.castShadow = castShadows;
  top.receiveShadow = castShadows;
  group.add(top);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.018, 8, seg),
    palette.brass
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, 0.75, 0);
  group.add(rim);

  // Weighted pedestal base & central column
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.075, 0.68, seg),
    palette.darkWood
  );
  pedestal.position.set(0, 0.39, 0);
  pedestal.castShadow = castShadows;
  group.add(pedestal);

  const foot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.32, 0.05, seg),
    palette.darkWood
  );
  foot.position.set(0, 0.025, 0);
  group.add(foot);

  addTableCenterpieceLamp(THREE, palette, group, 0.78, Math.max(8, seg / 2));

  // 4 radial place settings + 4 chairs facing center
  const chairDist = radius + 0.34;
  const angles = [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2];
  for (const angle of angles) {
    const px = Math.sin(angle) * (radius * 0.54);
    const pz = Math.cos(angle) * (radius * 0.54);
    addPlaceSetting(THREE, palette, group, px, 0.78, pz, Math.max(8, seg / 2));

    const chair = buildDiningChair(THREE, palette, seatMat, castShadows);
    chair.position.set(
      Math.sin(angle) * chairDist,
      0,
      Math.cos(angle) * chairDist
    );
    chair.rotation.y = angle + Math.PI;
    group.add(chair);
  }

  return group;
}

function buildHotelBedSuite(
  THREE: typeof ThreeTypes,
  palette: SharedPalette,
  accentColor: string,
  width: number,
  depth: number,
  mobileLightMode: boolean,
  castShadows: boolean
): ThreeTypes.Group {
  const group = new THREE.Group();
  const seg = mobileLightMode ? 10 : 16;
  const duvetMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.75,
    metalness: 0.04,
  });
  const rugMat = new THREE.MeshStandardMaterial({
    color: '#dfd5c5',
    roughness: 0.92,
  });

  // Woven area rug under entire sleeping area
  const rug = new THREE.Mesh(
    new THREE.BoxGeometry(width + 1.35, 0.02, depth + 0.9),
    rugMat
  );
  rug.position.set(0, 0.01, 0.18);
  rug.receiveShadow = castShadows;
  group.add(rug);

  // Dark walnut platform frame + solid legs
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.24, depth),
    palette.darkWood
  );
  frame.position.set(0, 0.14, 0);
  frame.castShadow = castShadows;
  group.add(frame);

  // Plush white mattress
  const mattress = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.93, 0.22, depth * 0.93),
    palette.linenWhite
  );
  mattress.position.set(0, 0.36, 0.02);
  mattress.castShadow = castShadows;
  group.add(mattress);

  // Folded quilt/duvet + decorative brass runner across foot
  const duvetLen = depth * 0.62;
  const duvet = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.96, 0.24, duvetLen),
    duvetMat
  );
  duvet.position.set(0, 0.38, depth * 0.17);
  duvet.castShadow = castShadows;
  group.add(duvet);

  const bedRunner = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.98, 0.25, 0.34),
    palette.brass
  );
  bedRunner.position.set(0, 0.385, depth * 0.34);
  group.add(bedRunner);

  // Two angled plush sleeping pillows + smaller throw cushions
  const pillowW = width * 0.38;
  for (const px of [-width * 0.23, width * 0.23]) {
    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(pillowW, 0.14, 0.36),
      palette.ceramic
    );
    pillow.position.set(px, 0.53, -depth * 0.31);
    pillow.rotation.x = 0.22;
    pillow.castShadow = castShadows;
    group.add(pillow);

    const accentCushion = new THREE.Mesh(
      new THREE.BoxGeometry(pillowW * 0.72, 0.12, 0.22),
      duvetMat
    );
    accentCushion.position.set(px, 0.51, -depth * 0.18);
    accentCushion.rotation.x = 0.32;
    group.add(accentCushion);
  }

  // Tall upholstered headboard with brass framing
  const headboard = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.32, 1.18, 0.14),
    palette.velvetGreen
  );
  headboard.position.set(0, 0.6, -depth / 2 + 0.05);
  headboard.castShadow = castShadows;
  group.add(headboard);

  const headboardTrim = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.36, 0.06, 0.16),
    palette.brass
  );
  headboardTrim.position.set(0, 1.2, -depth / 2 + 0.05);
  group.add(headboardTrim);

  // Pair of nightstands + glowing bedside lamps
  const standOffsetX = width / 2 + 0.42;
  const standZ = -depth / 2 + 0.26;
  for (const sx of [-standOffsetX, standOffsetX]) {
    const nightstand = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.5, 0.42),
      palette.warmOak
    );
    nightstand.position.set(sx, 0.25, standZ);
    nightstand.castShadow = castShadows;
    group.add(nightstand);

    const lampBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.07, 0.06, seg),
      palette.brass
    );
    lampBase.position.set(sx, 0.53, standZ);
    group.add(lampBase);

    const lampStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.18, 8),
      palette.brass
    );
    lampStem.position.set(sx, 0.63, standZ);
    group.add(lampStem);

    const lampShade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.14, 0.16, seg),
      palette.glowLamp
    );
    lampShade.position.set(sx, 0.76, standZ);
    group.add(lampShade);
  }

  // Foot-of-bed upholstered bench on larger rooms/suites
  if (width >= 2.2) {
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.68, 0.38, 0.4),
      palette.velvetGreen
    );
    bench.position.set(0, 0.21, depth / 2 + 0.36);
    bench.castShadow = castShadows;
    group.add(bench);
  }

  return group;
}

function buildCocktailBar(
  THREE: typeof ThreeTypes,
  palette: SharedPalette,
  accentColor: string,
  mobileLightMode: boolean,
  castShadows: boolean
): ThreeTypes.Group {
  const group = new THREE.Group();
  const seg = mobileLightMode ? 12 : 20;
  const barStoolMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.6,
  });

  // Main wooden bar counter body + marble countertop
  const counterBody = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 1.02, 0.76),
    palette.darkWood
  );
  counterBody.position.set(0, 0.51, 0);
  counterBody.castShadow = castShadows;
  group.add(counterBody);

  const marbleTop = new THREE.Mesh(
    new THREE.BoxGeometry(3.38, 0.08, 0.92),
    palette.linenWhite
  );
  marbleTop.position.set(0, 1.05, 0);
  marbleTop.castShadow = castShadows;
  group.add(marbleTop);

  // Brass footrail along front
  const footRail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 3.05, 8),
    palette.brass
  );
  footRail.rotation.z = Math.PI / 2;
  footRail.position.set(0, 0.18, 0.52);
  group.add(footRail);

  // Back bottle display bar shelf + espresso machine / shakers silhouette
  const backCredenza = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.92, 0.45),
    palette.warmOak
  );
  backCredenza.position.set(0, 0.46, -1.15);
  group.add(backCredenza);

  const espressoMachine = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.44, 0.38),
    palette.brass
  );
  espressoMachine.position.set(-0.55, 1.14, -1.12);
  group.add(espressoMachine);

  // Decorative backlit glassware on shelf
  for (let i = -2; i <= 2; i += 1) {
    const decanter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.055, 0.24, 10),
      i % 2 === 0 ? palette.glowLamp : palette.glass
    );
    decanter.position.set(0.35 + i * 0.2, 1.04, -1.12);
    group.add(decanter);
  }

  // 3 high bar stools along front of bar
  for (const sx of [-1.0, 0, 1.0]) {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.2, 0.03, seg),
      palette.brass
    );
    base.position.set(sx, 0.015, 0.78);
    group.add(base);

    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.035, 0.68, 10),
      palette.brass
    );
    post.position.set(sx, 0.36, 0.78);
    group.add(post);

    const seat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.18, 0.09, seg),
      barStoolMat
    );
    seat.position.set(sx, 0.73, 0.78);
    seat.castShadow = castShadows;
    group.add(seat);
  }

  return group;
}

function buildPlanterPalm(
  THREE: typeof ThreeTypes,
  palette: SharedPalette,
  mobileLightMode: boolean,
  castShadows: boolean
): ThreeTypes.Group {
  const group = new THREE.Group();
  const seg = mobileLightMode ? 8 : 14;

  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.2, 0.44, seg),
    palette.terracotta
  );
  pot.position.set(0, 0.22, 0);
  pot.castShadow = castShadows;
  group.add(pot);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.065, 0.9, seg),
    palette.darkWood
  );
  trunk.position.set(0, 0.75, 0);
  group.add(trunk);

  const crownOffsets: Array<[number, number, number, number]> = [
    [0, 1.32, 0, 0.36],
    [0.24, 1.18, 0.14, 0.26],
    [-0.22, 1.2, -0.15, 0.26],
    [0.14, 1.16, -0.22, 0.25],
    [-0.16, 1.16, 0.22, 0.25],
  ];
  for (const [cx, cy, cz, r] of crownOffsets) {
    const foliageBall = new THREE.Mesh(
      new THREE.DodecahedronGeometry(r, 0),
      palette.foliage
    );
    foliageBall.position.set(cx, cy, cz);
    foliageBall.castShadow = castShadows;
    group.add(foliageBall);
  }

  return group;
}

export function buildProceduralPlanGroup(
  THREE: typeof ThreeTypes,
  config: FloorplanConfig3D,
  pins: ProceduralPinInput[],
  mobileLightMode: boolean
): ThreeTypes.Group {
  const group = new THREE.Group();
  const palette = createSharedPalette(THREE);
  const width = config.widthMeters;
  const depth = config.depthMeters;
  const wallH = config.wallHeightMeters ?? 3.0;
  const castShadows = !mobileLightMode;

  // Base floor slab
  const floorMat = new THREE.MeshStandardMaterial({
    color: config.floorColor ?? '#1f2824',
    roughness: 0.78,
    metalness: 0.1,
  });
  const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.18, depth),
    floorMat
  );
  floorMesh.position.set(0, -0.09, 0);
  floorMesh.receiveShadow = castShadows;
  group.add(floorMesh);

  // Exterior perimeter curb & sunlit lagoon strip if spacious hotel/restaurant
  if (width >= 12) {
    const lagoonWater = new THREE.Mesh(
      new THREE.BoxGeometry(width + 2.4, 0.08, 2.1),
      new THREE.MeshStandardMaterial({
        color: '#1b6d82',
        roughness: 0.12,
        metalness: 0.25,
      })
    );
    lagoonWater.position.set(0, -0.12, depth / 2 + 1.15);
    group.add(lagoonWater);

    const woodenDeck = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.06, 0.45),
      palette.warmOak
    );
    woodenDeck.position.set(0, 0.03, depth / 2 + 0.18);
    group.add(woodenDeck);
  }

  // Architectural outer walls (opaque lower wainscot + glazed mullions)
  const wallMat = new THREE.MeshStandardMaterial({
    color: config.wallColor ?? '#e8e0d2',
    roughness: 0.75,
  });

  const backWall = new THREE.Mesh(
    new THREE.BoxGeometry(width, wallH, 0.18),
    wallMat
  );
  backWall.position.set(0, wallH / 2, -depth / 2);
  backWall.receiveShadow = castShadows;
  group.add(backWall);

  const leftWallLower = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, wallH * 0.72, depth),
    wallMat
  );
  leftWallLower.position.set(-width / 2, (wallH * 0.72) / 2, 0);
  group.add(leftWallLower);

  const rightWallLow = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 1.05, depth),
    wallMat
  );
  rightWallLow.position.set(width / 2, 0.525, 0);
  group.add(rightWallLow);

  const rightWallGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, wallH * 0.45, depth * 0.85),
    palette.glass
  );
  rightWallGlass.position.set(width / 2, 1.05 + (wallH * 0.45) / 2, 0);
  group.add(rightWallGlass);

  // Elevated zone platforms + interior suite dividers for wing zones
  for (const zone of config.zones ?? []) {
    const zHeight = zone.height ?? 0.14;
    const zoneMat = new THREE.MeshStandardMaterial({
      color: zone.color ?? '#176b54',
      roughness: 0.65,
      metalness: 0.08,
    });
    const zoneMesh = new THREE.Mesh(
      new THREE.BoxGeometry(zone.width, zHeight, zone.depth),
      zoneMat
    );
    zoneMesh.position.set(zone.x, zHeight / 2, zone.z);
    zoneMesh.receiveShadow = castShadows;
    group.add(zoneMesh);

    if (zone.id === 'zone-suites' || /suite|chambre/i.test(zone.label)) {
      const partH = Math.min(wallH * 0.72, 2.2);
      const divider = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, partH, zone.depth * 0.92),
        wallMat
      );
      divider.position.set(zone.x, zHeight + partH / 2, zone.z);
      divider.castShadow = castShadows;
      group.add(divider);

      // Front wing privacy wall segments leaving a wide hallway opening per room
      for (const side of [-1, 1]) {
        const frontSegment = new THREE.Mesh(
          new THREE.BoxGeometry(zone.width * 0.31, partH, 0.14),
          wallMat
        );
        frontSegment.position.set(
          zone.x + side * (zone.width * 0.345),
          zHeight + partH / 2,
          zone.z + zone.depth / 2 - 0.08
        );
        group.add(frontSegment);
      }
    }
  }

  // Real furniture for every spatial pin, seated flush on zone top
  let hasDiningTable = false;
  for (const pin of pins) {
    const shape = pin.metadataJson?.shape ?? 'beacon';
    const w = pin.metadataJson?.widthMeters ?? 1.6;
    const d = pin.metadataJson?.depthMeters ?? 1.1;
    const accentColor = pin.color || '#d9b26f';
    const surfaceY = findFloorSurfaceY(config, pin.posX, pin.posZ);

    let furnitureGroup: ThreeTypes.Group | null = null;
    if (shape === 'table_round') {
      furnitureGroup = buildTableRound(
        THREE,
        palette,
        accentColor,
        w,
        mobileLightMode,
        castShadows
      );
    } else if (shape === 'table_rect') {
      hasDiningTable = true;
      furnitureGroup = buildTableRect(
        THREE,
        palette,
        accentColor,
        w,
        d,
        mobileLightMode,
        castShadows
      );
    } else if (shape === 'bed') {
      furnitureGroup = buildHotelBedSuite(
        THREE,
        palette,
        accentColor,
        w,
        d,
        mobileLightMode,
        castShadows
      );
    } else if (pin.kind === 'menu_spot') {
      furnitureGroup = buildCocktailBar(
        THREE,
        palette,
        accentColor,
        mobileLightMode,
        castShadows
      );
    }

    if (furnitureGroup) {
      furnitureGroup.position.set(pin.posX, surfaceY, pin.posZ);
      group.add(furnitureGroup);
    }
  }

  // Un-pinned companion ambient bistro tables if a spacious hall has dining tables
  if (hasDiningTable && width >= 14) {
    const ambientCoords: Array<[number, number]> = [
      [-6.2, 4.6],
      [-1.8, 4.6],
    ];
    for (const [ax, az] of ambientCoords) {
      const surfaceY = findFloorSurfaceY(config, ax, az);
      const ambientTable = buildTableRound(
        THREE,
        palette,
        '#2b6f4b',
        1.15,
        mobileLightMode,
        castShadows
      );
      ambientTable.position.set(ax, surfaceY, az);
      group.add(ambientTable);
    }
  }

  // Potted architectural greenery in corners
  const cornerOffsets: Array<[number, number]> = [
    [-width / 2 + 0.75, depth / 2 - 0.75],
    [width / 2 - 0.75, depth / 2 - 0.75],
    [-width / 2 + 0.75, -depth / 2 + 0.75],
    [width / 2 - 0.75, -depth / 2 + 0.75],
  ];
  for (const [px, pz] of cornerOffsets) {
    const surfaceY = findFloorSurfaceY(config, px, pz);
    const palm = buildPlanterPalm(THREE, palette, mobileLightMode, castShadows);
    palm.position.set(px, surfaceY, pz);
    group.add(palm);
  }

  return group;
}
