/** Silhueta clássica de peça de quebra-cabeça (encaixes em cima/direita, vãos embaixo/esquerda). */
export const PIECE_PATH =
  'M20 20H41C35 6 65 6 59 20H80V41C94 35 94 65 80 59V80H59C65 66 35 66 41 80H20V59C34 65 34 35 20 41Z';

interface PuzzlePieceShapeProps {
  className?: string;
  color?: string;
}

export function PuzzlePieceShape({ className, color = 'currentColor' }: PuzzlePieceShapeProps) {
  return (
    <svg className={className} viewBox="6 6 92 92" aria-hidden="true">
      <path d={PIECE_PATH} fill={color} />
    </svg>
  );
}
