import * as THREE from 'three';

export interface PieceEdges {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Adiciona uma borda de quebra-cabeça entre dois pontos (x1, y1) -> (x2, y2).
 * dir = 0 (reta), +1 (saliência para fora), -1 (encaixe para dentro).
 * Assumimos percurso sentido anti-horário (CCW), então a normal para fora é (dy, -dx).
 */
function appendJigsawEdge(
  shape: THREE.Shape,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  dir: number
): void {
  if (dir === 0) {
    shape.lineTo(x2, y2);
    return;
  }

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  // Normal apontando para fora em percurso CCW
  const nx = (dy / len) * dir;
  const ny = (-dx / len) * dir;

  const pt = (t: number, n: number): [number, number] => [
    x1 + dx * t + nx * (n * len),
    y1 + dy * t + ny * (n * len),
  ];

  // Curva clássica de encaixe suave e simétrica
  const [p1x, p1y] = pt(0.36, 0);
  shape.lineTo(p1x, p1y);

  const [c1x, c1y] = pt(0.42, -0.02);
  const [c2x, c2y] = pt(0.31, 0.21);
  const [m1x, m1y] = pt(0.5, 0.22);
  shape.bezierCurveTo(c1x, c1y, c2x, c2y, m1x, m1y);

  const [c3x, c3y] = pt(0.69, 0.21);
  const [c4x, c4y] = pt(0.58, -0.02);
  const [p2x, p2y] = pt(0.64, 0);
  shape.bezierCurveTo(c3x, c3y, c4x, c4y, p2x, p2y);

  shape.lineTo(x2, y2);
}

export interface PieceGeometryBundle {
  meshGeometry: THREE.ExtrudeGeometry;
  outlineGeometry: THREE.BufferGeometry;
}

export const PIECE_THICKNESS = 0.065;

/**
 * Gera a geometria 3D extrudada da peça com UVs mapeados exatamente para a fatia (row, col)
 * da imagem original, além de um contorno exato da silhueta para destacar quando segurada.
 */
export function createPuzzlePieceGeometry(
  row: number,
  col: number,
  cols: number,
  rows: number,
  edges: PieceEdges,
  pieceWidth: number,
  pieceDepth: number
): PieceGeometryBundle {
  const hw = pieceWidth / 2;
  const hd = pieceDepth / 2;

  // Percurso CCW no plano XY (depois rotacionamos -PI/2 em X, então +Y vira -Z = TOPO)
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hd);
  // Borda inferior (em world: +Z = bottom)
  appendJigsawEdge(shape, -hw, -hd, hw, -hd, edges.bottom);
  // Borda direita (em world: +X = right)
  appendJigsawEdge(shape, hw, -hd, hw, hd, edges.right);
  // Borda superior (em world: -Z = top)
  appendJigsawEdge(shape, hw, hd, -hw, hd, edges.top);
  // Borda esquerda (em world: -X = left)
  appendJigsawEdge(shape, -hw, hd, -hw, -hd, edges.left);

  const meshGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: PIECE_THICKNESS,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 14,
  });

  // Deita no plano XZ com a face da imagem virada para +Y
  meshGeometry.rotateX(-Math.PI / 2);

  // Remapeia UVs antes da micro-fenda para a imagem alinhar perfeitamente sem distorção
  const posAttr = meshGeometry.attributes.position;
  const uvAttr = meshGeometry.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const wx = posAttr.getX(i);
    const wz = posAttr.getZ(i);
    const u = (col + (wx / pieceWidth + 0.5)) / cols;
    const v = 1 - (row + (wz / pieceDepth + 0.5)) / rows;
    uvAttr.setXY(i, u, v);
  }
  uvAttr.needsUpdate = true;

  // Micro-encolhimento de ~1.4% em XZ para deixar uma divisão limpa (~2px) visível entre peças encaixadas
  meshGeometry.scale(0.986, 1, 0.986);
  meshGeometry.computeVertexNormals();

  // Contorno 2D da silhueta flutuando logo acima da face superior da peça
  const pts2d = shape.getSpacedPoints(88);
  const outlinePositions = new Float32Array(pts2d.length * 3);
  const outlineY = PIECE_THICKNESS + 0.014;
  for (let i = 0; i < pts2d.length; i++) {
    outlinePositions[i * 3] = pts2d[i].x * 0.986;
    outlinePositions[i * 3 + 1] = outlineY;
    outlinePositions[i * 3 + 2] = -pts2d[i].y * 0.986;
  }
  const outlineGeometry = new THREE.BufferGeometry();
  outlineGeometry.setAttribute('position', new THREE.BufferAttribute(outlinePositions, 3));

  return { meshGeometry, outlineGeometry };
}
