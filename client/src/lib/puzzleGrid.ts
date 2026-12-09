export interface GridOption {
  cols: number;
  rows: number;
  pieceCount: number;
}

export interface GridCalculation {
  options: GridOption[];
  minPieces: number;
  maxPieces: number;
  defaultIndex: number;
}

/**
 * Calcula grades válidas (colunas x linhas) respeitando a proporção da imagem
 * e garantindo um tamanho mínimo em pixels por peça para não perder nitidez.
 */
export function calculatePuzzleGrids(imageWidth: number, imageHeight: number): GridCalculation {
  const w = Math.max(120, imageWidth);
  const h = Math.max(120, imageHeight);
  const aspect = w / h;

  const MIN_PIECE_PX = 56;
  const MAX_TOTAL_PIECES = 240;

  const maxColsByPx = Math.max(2, Math.floor(w / MIN_PIECE_PX));
  const maxRowsByPx = Math.max(2, Math.floor(h / MIN_PIECE_PX));

  const byCount = new Map<number, { option: GridOption; score: number }>();

  const maxRows = Math.min(maxRowsByPx, 20);
  const maxCols = Math.min(maxColsByPx, 24);

  for (let rows = 2; rows <= maxRows; rows++) {
    const idealCols = Math.round(rows * aspect);
    for (let cols = Math.max(2, idealCols - 1); cols <= Math.min(maxCols, idealCols + 1); cols++) {
      const pieceCount = cols * rows;
      if (pieceCount < 6 || pieceCount > MAX_TOTAL_PIECES) continue;

      const pieceW = w / cols;
      const pieceH = h / rows;
      if (pieceW < MIN_PIECE_PX || pieceH < MIN_PIECE_PX) continue;

      const pieceRatio = pieceW / pieceH;
      if (pieceRatio < 0.72 || pieceRatio > 1.38) continue;

      // Quanto mais próxima de quadrada (ratio = 1), melhor a grade
      const score = Math.abs(1 - pieceRatio);
      const existing = byCount.get(pieceCount);
      if (!existing || score < existing.score) {
        byCount.set(pieceCount, {
          option: { cols, rows, pieceCount },
          score,
        });
      }
    }
  }

  let options = Array.from(byCount.values())
    .map((entry) => entry.option)
    .sort((a, b) => a.pieceCount - b.pieceCount);

  if (options.length === 0) {
    options = [
      { cols: 2, rows: 2, pieceCount: 4 },
      { cols: 3, rows: 2, pieceCount: 6 },
      { cols: 3, rows: 3, pieceCount: 9 },
    ];
  }

  // Escolhe um padrão confortável perto de 24-36 peças
  let defaultIndex = 0;
  let bestDiff = Infinity;
  options.forEach((opt, idx) => {
    const diff = Math.abs(opt.pieceCount - 28);
    if (diff < bestDiff) {
      bestDiff = diff;
      defaultIndex = idx;
    }
  });

  return {
    options,
    minPieces: options[0].pieceCount,
    maxPieces: options[options.length - 1].pieceCount,
    defaultIndex,
  };
}

/**
 * Calcula dimensões ideais do tabuleiro e da mesa 3D conforme a proporção da imagem.
 */
export function computeBoardAndTableSize(imageWidth: number, imageHeight: number): {
  boardSize: { width: number; depth: number };
  tableSize: { width: number; depth: number };
} {
  const aspect = Math.max(0.45, Math.min(2.2, imageWidth / Math.max(1, imageHeight)));
  const MAX_BOARD_SIDE = 7.4;

  let boardWidth: number;
  let boardDepth: number;

  if (aspect >= 1) {
    boardWidth = MAX_BOARD_SIDE;
    boardDepth = MAX_BOARD_SIDE / aspect;
  } else {
    boardDepth = MAX_BOARD_SIDE;
    boardWidth = MAX_BOARD_SIDE * aspect;
  }

  return {
    boardSize: { width: boardWidth, depth: boardDepth },
    tableSize: {
      width: Math.max(9.6, boardWidth + 4.4),
      depth: Math.max(6.8, boardDepth + 3.4),
    },
  };
}

/**
 * Lê um arquivo/blob de imagem (upload ou Ctrl+V), normaliza resolução máxima para 1920px
 * e retorna DataURL + dimensões reais.
 */
export async function prepareImageBlob(blob: Blob): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  if (!blob.type.startsWith('image/')) {
    throw new Error('Selecione ou cole uma imagem válida (PNG, JPG ou WebP).');
  }

  const bitmapUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível ler essa imagem.'));
      el.src = bitmapUrl;
    });

    const maxSide = 1920;
    let targetW = img.naturalWidth;
    let targetH = img.naturalHeight;

    if (targetW > maxSide || targetH > maxSide) {
      const scale = maxSide / Math.max(targetW, targetH);
      targetW = Math.round(targetW * scale);
      targetH = Math.round(targetH * scale);
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Erro ao processar a imagem no navegador.');
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    return { dataUrl, width: targetW, height: targetH };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
