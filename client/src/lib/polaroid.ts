import * as THREE from 'three';
import type { PublicPuzzle, Room, User } from './api';

export interface PolaroidOptions {
  room: Room;
  puzzle: PublicPuzzle;
  members: User[];
  elapsedLabel: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível carregar a imagem.'));
    img.src = src;
  });
}

/**
 * Traça uma borda de peça de quebra-cabeça em Canvas 2D (sistema Y-down, sentido horário).
 * dir = 0 (reta), +1 (aba para fora), -1 (encaixe para dentro).
 */
function appendJigsawEdge2D(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  dir: number
): void {
  if (dir === 0) {
    ctx.lineTo(x2, y2);
    return;
  }

  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const nx = (dy / len) * dir;
  const ny = (-dx / len) * dir;

  const pt = (t: number, n: number): [number, number] => [
    x1 + dx * t + nx * (n * len),
    y1 + dy * t + ny * (n * len),
  ];

  const [p1x, p1y] = pt(0.36, 0);
  ctx.lineTo(p1x, p1y);

  const [c1x, c1y] = pt(0.42, -0.02);
  const [c2x, c2y] = pt(0.31, 0.21);
  const [m1x, m1y] = pt(0.5, 0.22);
  ctx.bezierCurveTo(c1x, c1y, c2x, c2y, m1x, m1y);

  const [c3x, c3y] = pt(0.69, 0.21);
  const [c4x, c4y] = pt(0.58, -0.02);
  const [p2x, p2y] = pt(0.64, 0);
  ctx.bezierCurveTo(c3x, c3y, c4x, c4y, p2x, p2y);

  ctx.lineTo(x2, y2);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Renderiza cada bolinha 3D olhando exatamente de frente (+Z),
 * preservando a cor base e a pintura customizada (avatarTexture).
 */
async function renderFrontOrbPortraits(
  members: User[],
  size = 280
): Promise<Map<string, HTMLCanvasElement>> {
  const portraits = new Map<string, HTMLCanvasElement>();

  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(size, size, false);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 10);
    camera.position.set(0, 0.03, 1.36);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.HemisphereLight('#ffffff', '#2c2c38', 1.1));
    scene.add(new THREE.AmbientLight('#ffffff', 0.45));
    const key = new THREE.DirectionalLight('#fff8f0', 1.55);
    key.position.set(2.0, 2.8, 4.2);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#d4d4e0', 0.75);
    rim.position.set(-2.6, 1.5, -2.0);
    scene.add(rim);

    const baseGeom = new THREE.SphereGeometry(0.32, 64, 64);
    const paintGeom = new THREE.SphereGeometry(0.323, 64, 64);

    for (const member of members) {
      const group = new THREE.Group();
      const baseMat = new THREE.MeshStandardMaterial({
        color: member.color,
        roughness: 0.28,
        metalness: 0.12,
      });
      group.add(new THREE.Mesh(baseGeom, baseMat));

      let paintTex: THREE.Texture | null = null;
      let paintMat: THREE.MeshStandardMaterial | null = null;

      if (member.avatarTexture) {
        try {
          const img = await loadImage(member.avatarTexture);
          paintTex = new THREE.Texture(img);
          paintTex.colorSpace = THREE.SRGBColorSpace;
          paintTex.needsUpdate = true;
          paintMat = new THREE.MeshStandardMaterial({
            map: paintTex,
            transparent: true,
            alphaTest: 0.01,
            roughness: 0.34,
            metalness: 0.05,
          });
          group.add(new THREE.Mesh(paintGeom, paintMat));
        } catch {
          // Segue só com a cor base se a textura falhar
        }
      }

      scene.add(group);
      renderer.render(scene, camera);

      const snapshot = document.createElement('canvas');
      snapshot.width = size;
      snapshot.height = size;
      const sCtx = snapshot.getContext('2d')!;
      sCtx.drawImage(renderer.domElement, 0, 0, size, size);
      portraits.set(member.id, snapshot);

      scene.remove(group);
      baseMat.dispose();
      paintMat?.dispose();
      paintTex?.dispose();
    }

    baseGeom.dispose();
    paintGeom.dispose();
  } catch {
    for (const member of members) {
      const fallback = document.createElement('canvas');
      fallback.width = size;
      fallback.height = size;
      const fCtx = fallback.getContext('2d')!;
      const cx = size / 2;
      const cy = size / 2;
      const r = size * 0.4;
      const grad = fCtx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.08, cx, cy, r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.22, member.color);
      grad.addColorStop(1, '#121216');
      fCtx.fillStyle = grad;
      fCtx.beginPath();
      fCtx.arc(cx, cy, r, 0, Math.PI * 2);
      fCtx.fill();
      portraits.set(member.id, fallback);
    }
  } finally {
    renderer?.dispose();
  }

  return portraits;
}

/**
 * Gera a Foto Lembrança (estilo Polaroid Dark de estúdio) em alta resolução:
 * - Fundo grafite minimalista com textura de pontinhos e brilho de estúdio
 * - Quebra-cabeça montado com micro-espacinho real (~1.5px) entre cada peça recortada
 * - Bolinhas 3D da turma olhando de frente, posando na borda inferior do quebra-cabeça
 *   com tags estilo 3D
 * - Nome da sala, tempo final, contagem de peças e logo oficial PreuLulu
 */
export async function renderPolaroidDataUrl({
  room,
  puzzle,
  members,
  elapsedLabel,
}: PolaroidOptions): Promise<string> {
  const W = 1080;
  const H = 1350;
  const padX = 52;
  const padTop = 52;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // 1. Fundo Dark Studio (mesma paleta grafite do PreuLulu)
  const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.14, 40, W * 0.5, H * 0.42, H * 0.85);
  bgGrad.addColorStop(0, '#272731');
  bgGrad.addColorStop(0.45, '#191920');
  bgGrad.addColorStop(1, '#101014');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Textura sutil de pontinhos (igual ao StudioBackdrop)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  for (let y = 24; y < H; y += 28) {
    for (let x = 24; x < W; x += 28) {
      ctx.beginPath();
      ctx.arc(x, y, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Brilho fino no topo do card (igual .card-top-sheen)
  const sheen = ctx.createLinearGradient(W * 0.15, 0, W * 0.85, 0);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0)');
  sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.35)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, 2);

  // Borda externa delicada
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);

  // 2. Área do quebra-cabeça (sem moldura preta feia — a imagem respira limpa no card)
  const puzzleImg = await loadImage(puzzle.imageUrl);
  const imgAspect =
    puzzle.imageWidth && puzzle.imageHeight
      ? puzzle.imageWidth / puzzle.imageHeight
      : puzzleImg.width / Math.max(1, puzzleImg.height);

  const maxPhotoW = W - padX * 2;
  const maxPhotoH = 860;
  let drawW = maxPhotoW;
  let drawH = maxPhotoH;
  if (imgAspect > maxPhotoW / maxPhotoH) {
    drawH = maxPhotoW / imgAspect;
  } else {
    drawW = maxPhotoH * imgAspect;
  }
  const drawX = (W - drawW) / 2;
  const drawY = padTop + (maxPhotoH - drawH) / 2;

  // Halo difuso bem suave atrás do quebra-cabeça usando a própria imagem borrada
  ctx.save();
  ctx.filter = 'blur(52px)';
  ctx.globalAlpha = 0.28;
  ctx.drawImage(puzzleImg, drawX - 24, drawY - 16, drawW + 48, drawH + 48);
  ctx.restore();

  // Sombra profunda de estúdio atrás do quebra-cabeça
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 20;
  drawRoundedRect(ctx, drawX, drawY, drawW, drawH, 16);
  ctx.fillStyle = '#0e0e12';
  ctx.fill();
  ctx.restore();

  // Fundo escuro que aparece nas micro-fendas (~1px) entre as peças
  ctx.save();
  drawRoundedRect(ctx, drawX, drawY, drawW, drawH, 16);
  ctx.clip();
  ctx.fillStyle = '#0e0e12';
  ctx.fillRect(drawX, drawY, drawW, drawH);

  // Desenha cada peça individualmente com micro-encolhimento real (~1.5px de vão entre peças!)
  const cellW = drawW / puzzle.cols;
  const cellH = drawH / puzzle.rows;
  const gapScale = 0.992;

  for (const piece of puzzle.pieces) {
    const x0 = drawX + piece.col * cellW;
    const y0 = drawY + piece.row * cellH;
    const x1 = x0 + cellW;
    const y1 = y0 + cellH;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(gapScale, gapScale);
    ctx.translate(-cx, -cy);

    ctx.beginPath();
    ctx.moveTo(x0, y0);
    appendJigsawEdge2D(ctx, x0, y0, x1, y0, piece.top);
    appendJigsawEdge2D(ctx, x1, y0, x1, y1, piece.right);
    appendJigsawEdge2D(ctx, x1, y1, x0, y1, piece.bottom);
    appendJigsawEdge2D(ctx, x0, y1, x0, y0, piece.left);
    ctx.closePath();

    ctx.save();
    ctx.clip();
    ctx.drawImage(puzzleImg, drawX, drawY, drawW, drawH);
    ctx.restore();

    // Brilho sutil de chanfro na borda de cada peça
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.restore();
  }

  // Degradê escuro suave só na base da foto para destacar as bolinhas posando na frente
  const bottomFade = ctx.createLinearGradient(0, drawY + drawH - 130, 0, drawY + drawH);
  bottomFade.addColorStop(0, 'rgba(14, 14, 18, 0)');
  bottomFade.addColorStop(1, 'rgba(14, 14, 18, 0.62)');
  ctx.fillStyle = bottomFade;
  ctx.fillRect(drawX, drawY + drawH - 130, drawW, 130);

  ctx.restore();

  // Contorno fino elegante ao redor do quebra-cabeça
  ctx.save();
  drawRoundedRect(ctx, drawX, drawY, drawW, drawH, 16);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // 3. Bolinhas 3D da turma posando na frente da base do quebra-cabeça (estilo selfie!)
  const uniqueMembers = members.slice(0, 8);
  const portraits = await renderFrontOrbPortraits(uniqueMembers, 280);

  const count = uniqueMembers.length;
  const orbSize = count <= 3 ? 176 : count <= 5 ? 148 : 118;
  const orbGap = count <= 3 ? 28 : count <= 5 ? 18 : 10;
  const totalOrbsW = count * orbSize + Math.max(0, count - 1) * orbGap;
  const orbsStartX = (W - totalOrbsW) / 2;
  // Ancoradas na borda inferior do quebra-cabeça (metade sobre a foto, metade para baixo)
  const orbsCenterY = drawY + drawH + 14;

  uniqueMembers.forEach((member, idx) => {
    const cx = orbsStartX + idx * (orbSize + orbGap) + orbSize / 2;

    // Sombra suave atrás/abaixo da bolinha
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.filter = 'blur(10px)';
    ctx.beginPath();
    ctx.ellipse(
      cx,
      orbsCenterY + orbSize * 0.37,
      orbSize * 0.3,
      orbSize * 0.08,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();

    const portrait = portraits.get(member.id);
    if (portrait) {
      ctx.drawImage(
        portrait,
        cx - orbSize / 2,
        orbsCenterY - orbSize / 2,
        orbSize,
        orbSize
      );
    }

    // Tag pill com o nome (igual à .player-tag-3d da sala 3D!)
    const rawName =
      member.username.length > 12 ? `${member.username.slice(0, 11)}…` : member.username;
    const fontSize = count <= 5 ? 21 : 18;
    ctx.font = `600 ${fontSize}px "Inter", system-ui, sans-serif`;
    const textW = ctx.measureText(rawName).width;
    const pillW = textW + 28;
    const pillH = fontSize + 14;
    const pillX = cx - pillW / 2;
    const pillY = orbsCenterY + orbSize * 0.38;

    ctx.save();
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fillStyle = 'rgba(18, 18, 22, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = '#fafafa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rawName, cx, pillY + pillH / 2 + 1);
    ctx.restore();
  });

  // 4. Rodapé editorial (nome da sala + tempo + peças + logo oficial PreuLulu)
  const footerY = H - 205;

  // Divisor suave
  const divGrad = ctx.createLinearGradient(padX, 0, W - padX, 0);
  divGrad.addColorStop(0, 'rgba(255, 255, 255, 0.03)');
  divGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.14)');
  divGrad.addColorStop(1, 'rgba(255, 255, 255, 0.03)');
  ctx.fillStyle = divGrad;
  ctx.fillRect(padX, footerY, W - padX * 2, 1.5);

  const roomTitle = room.name.trim() ? room.name.trim() : `Sala #${room.code}`;
  const trimmedTitle = roomTitle.length > 22 ? `${roomTitle.slice(0, 21)}…` : roomTitle;

  // Nome da sala
  ctx.fillStyle = '#fafafa';
  ctx.font = '700 46px "Space Grotesk", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(trimmedTitle, padX, footerY + 34);

  // Badges de Tempo + Peças + Data logo abaixo do nome
  const today = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const drawMetaPill = (
    x: number,
    y: number,
    text: string,
    accent: boolean
  ): number => {
    ctx.font = '600 23px "Space Grotesk", system-ui, sans-serif';
    const tw = ctx.measureText(text).width;
    const pw = tw + 32;
    const ph = 44;

    ctx.save();
    drawRoundedRect(ctx, x, y, pw, ph, ph / 2);
    ctx.fillStyle = accent ? '#fafafa' : 'rgba(255, 255, 255, 0.07)';
    ctx.fill();
    if (!accent) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.fillStyle = accent ? '#111115' : '#d4d4dc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + pw / 2, y + ph / 2 + 1);
    ctx.restore();
    return x + pw + 12;
  };

  let pillCursorX = padX;
  const pillsY = footerY + 100;
  pillCursorX = drawMetaPill(pillCursorX, pillsY, `⏱ ${elapsedLabel}`, true);
  pillCursorX = drawMetaPill(pillCursorX, pillsY, `${puzzle.pieceCount} peças`, false);
  drawMetaPill(pillCursorX, pillsY, today, false);

  // Logo oficial PreuLulu à direita no rodapé
  try {
    const logoImg = await loadImage('/logo-preu-lulu.svg');
    const logoH = 88;
    const logoW = logoH * (logoImg.width / Math.max(1, logoImg.height));
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.drawImage(logoImg, W - padX - logoW, footerY + 46, logoW, logoH);
    ctx.restore();
  } catch {
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '700 26px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('PREULULU', W - padX, footerY + 72);
  }

  return canvas.toDataURL('image/png');
}
