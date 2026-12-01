import type { Category } from '@shared/registry/schema';

const BARS = [28, 40, 33, 58, 49, 70, 65, 81];

export function CategoryViz({ category }: { category: Category }) {
  if (category === 'analytics') {
    return (
      <svg viewBox="0 0 260 100" aria-hidden="true">
        {BARS.map((v, i) => (
          <rect key={i} className="viz-bar" x={22 + i * 29} y={90 - v} width={16} height={v} rx={2} />
        ))}
      </svg>
    );
  }
  if (category === 'monitoring') {
    return (
      <svg viewBox="0 0 260 100" aria-hidden="true">
        {[0, 1, 2, 3].map((n) => (
          <g key={n}>
            <rect className="viz-node" x={10} y={4 + n * 24} width={240} height={20} rx={4} />
            <circle className="viz-bar" cx={22} cy={14 + n * 24} r={3.5} />
            <rect className="viz-bar" x={35} y={11 + n * 24} width={65 + n * 14} height={6} rx={2} opacity={0.35} />
          </g>
        ))}
      </svg>
    );
  }
  if (category === 'ai-agents' || category === 'ai-workflow') {
    return (
      <svg viewBox="0 0 260 100" aria-hidden="true">
        <path className="viz-edge" d="M55 50H83M150 50H176V20H190M176 50H190M176 50V80H190" />
        <rect className="viz-node" x={5} y={34} width={50} height={32} rx={5} />
        <rect className="viz-node" x={83} y={31} width={67} height={38} rx={5} />
        {[0, 1, 2].map((i) => (
          <rect key={i} className="viz-node" x={190} y={6 + i * 30} width={65} height={27} rx={4} />
        ))}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 260 100" aria-hidden="true">
      {[0, 1, 2].map((c) => (
        <g key={c}>
          <rect className="viz-node" x={10 + c * 83} y={10} width={75} height={80} rx={6} />
          <rect className="viz-bar" x={18 + c * 83} y={26} width={59} height={14} rx={3} opacity={0.4 + c * 0.2} />
        </g>
      ))}
    </svg>
  );
}
