import type { SpatialFileFormat } from '@/db/schema/enums';
import { AppError } from '@/lib/errors';

export const MAX_SPATIAL_ASSET_BYTES = 25 * 1024 * 1024;

export interface ValidatedSpatialAsset {
  format: Exclude<SpatialFileFormat, 'procedural_plan'>;
  contentType: string;
  extension: string;
  sizeBytes: number;
}

function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx < 0) return '';
  return filename.slice(idx + 1).toLowerCase().trim();
}

export function getSpatialAssetContentType(
  format: Exclude<SpatialFileFormat, 'procedural_plan'>
): string {
  switch (format) {
    case 'glb':
      return 'model/gltf-binary';
    case 'gltf':
      return 'model/gltf+json';
    case 'ply':
      return 'application/x-ply';
    case 'splat':
      return 'application/octet-stream';
  }
}

export function validateSpatialAssetBuffer(
  filename: string,
  buffer: Buffer
): ValidatedSpatialAsset {
  if (buffer.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Le fichier 3D est vide.');
  }
  if (buffer.length > MAX_SPATIAL_ASSET_BYTES) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Le fichier 3D dépasse la taille maximale autorisée (25 Mo).'
    );
  }

  const ext = getExtension(filename);

  if (ext === 'glb') {
    if (buffer.length < 20) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Fichier GLB incomplet.');
    }
    const magic = buffer.readUInt32LE(0);
    const version = buffer.readUInt32LE(4);
    const totalLength = buffer.readUInt32LE(8);
    if (magic !== 0x46546c67 || version !== 2 || totalLength !== buffer.length) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'En-tête binaire GLB (glTF 2.0) invalide.'
      );
    }
    return {
      format: 'glb',
      contentType: getSpatialAssetContentType('glb'),
      extension: 'glb',
      sizeBytes: buffer.length,
    };
  }

  if (ext === 'gltf') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(buffer.toString('utf8'));
    } catch {
      throw new AppError(400, 'VALIDATION_ERROR', 'Fichier glTF JSON invalide.');
    }
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !('asset' in parsed) ||
      typeof (parsed as { asset?: { version?: unknown } }).asset?.version !==
        'string'
    ) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Structure glTF invalide (champ asset.version manquant).'
      );
    }

    const doc = parsed as {
      buffers?: Array<{ uri?: unknown }>;
      images?: Array<{ uri?: unknown }>;
    };
    const uriEntries = [
      ...(Array.isArray(doc.buffers) ? doc.buffers : []),
      ...(Array.isArray(doc.images) ? doc.images : []),
    ];
    for (const entry of uriEntries) {
      if (typeof entry?.uri === 'string') {
        const lower = entry.uri.trim().toLowerCase();
        if (
          lower.startsWith('http://') ||
          lower.startsWith('https://') ||
          lower.startsWith('file://') ||
          lower.includes('..')
        ) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Utilisez un fichier GLB autonome ou un glTF à tampons embarqués (data URI).'
          );
        }
      }
    }

    return {
      format: 'gltf',
      contentType: getSpatialAssetContentType('gltf'),
      extension: 'gltf',
      sizeBytes: buffer.length,
    };
  }

  if (ext === 'ply') {
    const headerSample = buffer
      .subarray(0, Math.min(buffer.length, 8192))
      .toString('utf8');
    if (
      !(
        headerSample.startsWith('ply\n') || headerSample.startsWith('ply\r\n')
      ) ||
      !headerSample.includes('end_header') ||
      !/element vertex \d+/.test(headerSample)
    ) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'En-tête PLY (scan 3D / Gaussian Splat) invalide.'
      );
    }
    return {
      format: 'ply',
      contentType: getSpatialAssetContentType('ply'),
      extension: 'ply',
      sizeBytes: buffer.length,
    };
  }

  if (ext === 'splat') {
    if (buffer.length < 32 || buffer.length % 32 !== 0) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Format .splat invalide (alignement 32 octets par splat requis).'
      );
    }
    return {
      format: 'splat',
      contentType: getSpatialAssetContentType('splat'),
      extension: 'splat',
      sizeBytes: buffer.length,
    };
  }

  throw new AppError(
    400,
    'VALIDATION_ERROR',
    'Format 3D non pris en charge (.glb, .gltf, .ply ou .splat requis).'
  );
}

/**
 * Génère un fichier GLB binaire glTF 2.0 minimal valide (pavillon 3D simple)
 * lisible nativement par GLTFLoader pour la démonstration et les tests.
 */
export function generateDemoBinaryGlbBuffer(): Buffer {
  // Cube centré sur [-1, 1] x [0, 2] x [-1, 1] (8 sommets, 12 triangles = 36 indices)
  const positions = new Float32Array([
    -1.2, 0.0, -1.2, 1.2, 0.0, -1.2, 1.2, 1.6, -1.2, -1.2, 1.6, -1.2, -1.2,
    0.0, 1.2, 1.2, 0.0, 1.2, 1.2, 1.6, 1.2, -1.2, 1.6, 1.2,
  ]);
  const indices = new Uint16Array([
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2,
    6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0,
  ]);

  const posBytes = Buffer.from(positions.buffer);
  const idxBytes = Buffer.from(indices.buffer);
  const rawBinLen = posBytes.length + idxBytes.length;
  const paddedBinLen = Math.ceil(rawBinLen / 4) * 4;
  const binChunk = Buffer.alloc(paddedBinLen);
  posBytes.copy(binChunk, 0);
  idxBytes.copy(binChunk, posBytes.length);

  const gltfJson = {
    asset: { version: '2.0', generator: 'Quantis Atrium Spatial Generator' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'AtriumPavilion' }],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0 },
            indices: 1,
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        pbrMetallicRoughness: {
          baseColorFactor: [0.85, 0.7, 0.44, 1],
          metallicFactor: 0.25,
          roughnessFactor: 0.55,
        },
      },
    ],
    buffers: [{ byteLength: rawBinLen }],
    bufferViews: [
      {
        buffer: 0,
        byteOffset: 0,
        byteLength: posBytes.length,
        target: 34962,
      },
      {
        buffer: 0,
        byteOffset: posBytes.length,
        byteLength: idxBytes.length,
        target: 34963,
      },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 8,
        type: 'VEC3',
        min: [-1.2, 0, -1.2],
        max: [1.2, 1.6, 1.2],
      },
      {
        bufferView: 1,
        componentType: 5123,
        count: 36,
        type: 'SCALAR',
      },
    ],
  };

  const jsonStr = JSON.stringify(gltfJson);
  const jsonBytesRaw = Buffer.from(jsonStr, 'utf8');
  const paddedJsonLen = Math.ceil(jsonBytesRaw.length / 4) * 4;
  const jsonChunk = Buffer.alloc(paddedJsonLen, 0x20);
  jsonBytesRaw.copy(jsonChunk, 0);

  const totalLen = 12 + 8 + paddedJsonLen + 8 + paddedBinLen;
  const glb = Buffer.alloc(totalLen);

  glb.writeUInt32LE(0x46546c67, 0); // 'glTF'
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(totalLen, 8);

  glb.writeUInt32LE(paddedJsonLen, 12);
  glb.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
  jsonChunk.copy(glb, 20);

  const binHeaderOffset = 20 + paddedJsonLen;
  glb.writeUInt32LE(paddedBinLen, binHeaderOffset);
  glb.writeUInt32LE(0x004e4942, binHeaderOffset + 4); // 'BIN\0'
  binChunk.copy(glb, binHeaderOffset + 8);

  return glb;
}

/**
 * Génère un nuage de points / scan 3D PLY (format ASCII compact)
 * modélisant une terrasse côtière en 3D lisible par Three.js PLYLoader.
 */
export function generateDemoBinaryPlyScanBuffer(pointDensity = 900): Buffer {
  const vertices: Array<[number, number, number, number, number, number]> = [];

  // 1. Sol terrasse en grille (bois / pierre chaude)
  const gridSteps = Math.max(10, Math.round(Math.sqrt(pointDensity * 0.65)));
  for (let ix = 0; ix < gridSteps; ix += 1) {
    for (let iz = 0; iz < gridSteps; iz += 1) {
      const x = -6 + (ix / (gridSteps - 1)) * 12;
      const z = -5 + (iz / (gridSteps - 1)) * 10;
      const edgeGlow = Math.abs(z - 4.8) < 0.6;
      const r = edgeGlow ? 54 : 196;
      const g = edgeGlow ? 132 : 168;
      const b = edgeGlow ? 156 : 124;
      vertices.push([x, 0.02, z, r, g, b]);
    }
  }

  // 2. Colonnes et pergola de la terrasse
  const pillars: Array<[number, number]> = [
    [-4.8, -3.8],
    [4.8, -3.8],
    [-4.8, 3.8],
    [4.8, 3.8],
    [0, -3.8],
  ];
  for (const [px, pz] of pillars) {
    for (let s = 0; s <= 18; s += 1) {
      const y = (s / 18) * 3.1;
      vertices.push([px, y, pz, 217, 178, 111]);
      vertices.push([px + 0.12, y, pz + 0.12, 184, 138, 68]);
    }
  }

  // 3. Toit pergola & bar central
  for (let ix = -10; ix <= 10; ix += 1) {
    const x = ix * 0.48;
    for (const pz of [-3.6, -1.2, 1.2, 3.6]) {
      vertices.push([x, 3.15, pz, 232, 220, 200]);
    }
  }

  // 4. Tables circulaires complètes (piédestal, plateau, 4 chaises) de la terrasse
  const ringSamples = pointDensity >= 600 ? 22 : 10;
  const tables: Array<[number, number]> = [
    [-2.5, 1.8],
    [0.2, 2.2],
    [2.8, 1.6],
    [-2.2, -1.4],
    [2.4, -1.5],
  ];
  for (const [tx, tz] of tables) {
    for (let a = 0; a < ringSamples; a += 1) {
      const theta = (a / ringSamples) * Math.PI * 2;
      vertices.push([
        tx + Math.cos(theta) * 0.65,
        0.78,
        tz + Math.sin(theta) * 0.65,
        214,
        175,
        118,
      ]);
      if (a % 2 === 0) {
        vertices.push([
          tx + Math.cos(theta) * 0.32,
          0.78,
          tz + Math.sin(theta) * 0.32,
          245,
          240,
          232,
        ]);
      }
    }
    for (let py = 0.05; py <= 0.76; py += pointDensity >= 600 ? 0.14 : 0.25) {
      vertices.push([tx, py, tz, 65, 50, 42]);
    }
    vertices.push([tx, 0.86, tz, 255, 223, 158]);

    // 4 chaises autour de chaque table
    for (const cAngle of [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2]) {
      const cx = tx + Math.cos(cAngle) * 0.92;
      const cz = tz + Math.sin(cAngle) * 0.92;
      vertices.push([cx, 0.46, cz, 27, 91, 71]);
      vertices.push([
        cx + Math.cos(cAngle) * 0.16,
        0.72,
        cz + Math.sin(cAngle) * 0.16,
        27,
        91,
        71,
      ]);
      vertices.push([
        cx + Math.cos(cAngle) * 0.16,
        0.85,
        cz + Math.sin(cAngle) * 0.16,
        217,
        178,
        111,
      ]);
    }
  }

  // 5. Comptoir bar & cuisine ouverte côté nord-ouest
  const barStep = pointDensity >= 600 ? 0.25 : 0.55;
  for (let bx = -3.4; bx <= -1.0; bx += barStep) {
    vertices.push([bx, 1.05, -2.1, 245, 240, 232]);
    vertices.push([bx, 0.55, -1.75, 158, 107, 67]);
  }

  const lines = [
    'ply',
    'format ascii 1.0',
    `element vertex ${vertices.length}`,
    'property float x',
    'property float y',
    'property float z',
    'property uchar red',
    'property uchar green',
    'property uchar blue',
    'end_header',
    ...vertices.map(
      ([x, y, z, r, g, b]) =>
        `${x.toFixed(3)} ${y.toFixed(3)} ${z.toFixed(3)} ${r} ${g} ${b}`
    ),
  ];

  return Buffer.from(`${lines.join('\n')}\n`, 'utf8');
}

export function generateDemoSplatBuffer(splatCount = 64): Buffer {
  return Buffer.alloc(splatCount * 32, 1);
}

