/**
 * Logo PreuLulu inline: cada letra é uma "peça" independente,
 * o que permite colorir, animar a entrada e balançar no hover.
 */
const LETTERS = [
  // PREU — linha de cima (branco)
  { t: 'translate(70 56) rotate(-7 50 65)', d: 'M8 6Q55 -4 82 10Q102 28 94 58Q84 86 50 82L51 124L10 128Z M47 32L47 56Q64 58 64 44Q64 31 47 32Z', c: 'var(--pl-white)' },
  { t: 'translate(159 48) rotate(-2 50 65)', d: 'M8 6Q56 -4 82 10Q100 26 92 54Q88 68 76 74L100 122L60 128L48 90L48 124L10 128Z M47 32L47 54Q63 56 63 43Q63 31 47 32Z', c: 'var(--pl-white)' },
  { t: 'translate(248 48) rotate(2 50 65)', d: 'M8 6L92 0L94 36L49 39L49 50L82 48L83 78L49 80L49 92L96 89L97 124L10 128Z', c: 'var(--pl-white)' },
  { t: 'translate(337 54) rotate(6 50 65)', d: 'M5 5L45 2L43 75Q43 91 52 91Q62 91 61 74L60 3L98 0L97 76Q95 129 52 129Q7 130 7 78Z', c: 'var(--pl-white)' },
  // LULU — linha de baixo (cinza)
  { t: 'translate(74 196) rotate(5 50 65)', d: 'M8 4L51 0L50 88L94 85L97 124L10 128Z', c: 'var(--pl-logo-2)' },
  { t: 'translate(163 200) rotate(-2 50 65)', d: 'M5 5L45 2L43 75Q43 91 52 91Q62 91 61 74L60 3L98 0L97 76Q95 129 52 129Q7 130 7 78Z', c: 'var(--pl-logo-2)' },
  { t: 'translate(252 198) rotate(2 50 65)', d: 'M8 4L51 0L50 88L94 85L97 124L10 128Z', c: 'var(--pl-logo-2)' },
  { t: 'translate(341 194) rotate(-6 50 65)', d: 'M5 5L45 2L43 75Q43 91 52 91Q62 91 61 74L60 3L98 0L97 76Q95 129 52 129Q7 130 7 78Z', c: 'var(--pl-logo-2)' },
];

interface BrandLogoProps {
  className?: string;
  /** Anima a entrada das letras caindo como peças sobre a mesa. */
  animated?: boolean;
}

export function BrandLogo({ className = '', animated = false }: BrandLogoProps) {
  return (
    <svg
      className={`brand-svg ${animated ? 'is-animated' : ''} ${className}`}
      viewBox="55 30 395 315"
      role="img"
      aria-label="PreuLulu"
    >
      {LETTERS.map((l, i) => (
        <g key={i} transform={l.t}>
          <g className="brand-letter" style={{ ['--i' as string]: i }}>
            <path d={l.d} fill={l.c} fillRule="evenodd" />
          </g>
        </g>
      ))}
    </svg>
  );
}
