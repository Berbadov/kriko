import { useMemo } from 'react';

import { tileSvg } from './logoArt';

let tileCount = 0;

/** The Kriko lockup: the knotted-tote tile, then KRIKO. */
export function BrandMark({ size = 26, word = true, className = '' }: { size?: number; word?: boolean; className?: string }) {
  const svg = useMemo(() => tileSvg(size, `kt${(tileCount += 1)}`), [size]);
  return (
    <span className={`brand-lockup ${className}`} style={{ gap: Math.round(size * 0.3) }}>
      <span className="brand-mark" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />
      {word && <span className="brand-word" style={{ fontSize: Math.max(15, Math.round(size * 0.62)) }}>KRIKO</span>}
    </span>
  );
}
