/**
 * The bag mascot. The grid, stamps and colours are a copy of
 * `kriko-mobile-app/src/components/mascot/grid.ts`; keep the two the same.
 */

const BODY = [
  '....oooooooo....',
  '...ohllllllso...',
  '..oho......oso..',
  '..olo......oso..',
  '.oooooooooooooo.',
  'ohhllllllllllbso',
  'ohlbbbbbbbbbbbso',
  'olbbbbbbbbbbbbso',
  'olbbbbbbbbbbbbso',
  'olbbbbbbbbbbbbso',
  'olbbbbbbbbbbbbso',
  'olbbbbbbbbbbbbso',
  'olbbbbbbbbbbbsso',
  'osbbbbbbbbbbssdo',
  'ossssssssssssddo',
  '.oooooooooooooo.',
];

const EYES = {
  idle: ['bewb', 'beeb', 'beeb'],
  happy: ['bbbb', 'beeb', 'ebbe'],
  sad: ['bbbb', 'beeb', 'bewb'],
  sleep: ['bbbb', 'bbbb', 'eeee'],
};

const MOUTHS = {
  idle: ['ebbe', 'beeb', 'bbbb'],
  happy: ['eeee', 'eppe', 'beeb'],
  sad: ['bbbb', 'beeb', 'ebbe'],
  sleep: ['bbbb', 'beeb', 'bbbb'],
};

const PAINT: Record<string, string> = {
  o: '#1B2B4B',
  h: '#D6E4F5',
  l: '#95B5DE',
  b: '#6E96C8',
  s: '#5579AE',
  d: '#3F5D8E',
  e: '#0B1020',
  w: '#FFFFFF',
  p: '#F49AB4',
  c: '#4A6DFF',
  a: '#F5B83D',
  n: '#3DBE7A',
  z: '#B9CBE6',
};

type Cell = readonly [row: number, column: number];

export type BagMood = 'idle' | 'sleep' | 'cheer' | 'sad';

const MOODS: Record<BagMood, { eye: keyof typeof EYES; mouth: keyof typeof MOUTHS; blush: boolean; extra: Array<[string, Cell]> }> = {
  idle: { eye: 'idle', mouth: 'idle', blush: true, extra: [] },
  sleep: {
    eye: 'sleep',
    mouth: 'sleep',
    blush: true,
    extra: ([[0, 17], [0, 18], [0, 19], [1, 18], [2, 17], [2, 18], [2, 19], [-3, 20], [-3, 21], [-2, 21], [-1, 20], [-1, 21]] as Cell[]).map((cell) => ['z', cell]),
  },
  cheer: { eye: 'happy', mouth: 'happy', blush: true, extra: [['c', [-1, 4]], ['n', [-2, 7]], ['a', [-1, 10]]] },
  sad: { eye: 'sad', mouth: 'sad', blush: false, extra: [['c', [12, 4]]] },
};

const EYE_AT: Cell[] = [[8, 3], [8, 9]];
const MOUTH_AT: Cell = [11, 6];
const CHEEKS_AT: Cell[] = [[11, 2], [11, 12]];
const ORIGIN_X = 3;
const ORIGIN_Y = 5;

function cells(mood: BagMood): Array<[string, number, number]> {
  const def = MOODS[mood];
  const grid = BODY.map((row) => row.split(''));
  const stamp = ([y, x]: Cell, rows: readonly string[]) => rows.forEach((row, dy) => row.split('').forEach((tone, dx) => {
    if (grid[y + dy]?.[x + dx] && grid[y + dy][x + dx] !== '.') grid[y + dy][x + dx] = tone;
  }));
  EYE_AT.forEach((at) => stamp(at, EYES[def.eye]));
  stamp(MOUTH_AT, MOUTHS[def.mouth]);
  if (def.blush) CHEEKS_AT.forEach((at) => stamp(at, ['pp']));
  const out: Array<[string, number, number]> = [];
  grid.forEach((row, y) => row.forEach((tone, x) => {
    if (tone !== '.') out.push([tone, x, y]);
  }));
  return out;
}

/** The bag at a whole multiple of its 16 rows, so each pixel stays square. */
export function Bag({ mood = 'idle', size = 64, className = '' }: { mood?: BagMood; size?: number; className?: string }) {
  const def = MOODS[mood];
  const box = Math.round((size * 25) / 16);
  return (
    <svg
      className={`bag bag-${mood} ${className}`}
      width={box}
      height={box}
      viewBox="0 0 25 25"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <g className="bag-body" transform={`translate(${ORIGIN_X} ${ORIGIN_Y})`}>
        {cells(mood).map(([tone, x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={PAINT[tone]} />)}
        {def.eye !== 'sleep' && (
          <g className="bag-lids">
            {EYE_AT.map(([y, x]) => <rect key={x} x={x} y={y} width={4} height={2} fill={PAINT.b} />)}
          </g>
        )}
      </g>
      {def.extra.length > 0 && (
        <g className="bag-extra" transform={`translate(${ORIGIN_X} ${ORIGIN_Y})`}>
          {def.extra.map(([tone, [y, x]]) => <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={PAINT[tone]} />)}
        </g>
      )}
    </svg>
  );
}
