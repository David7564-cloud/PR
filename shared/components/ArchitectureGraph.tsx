import { useI18n } from '@shared/i18n/I18nProvider';
import type { Manifest } from '@shared/registry/schema';

export function ArchitectureGraph({ graph }: { graph: NonNullable<Manifest['architecture']> }) {
  const { loc } = useI18n();
  const label = (id: string) => {
    const node = graph.nodes.find((n) => n.id === id);
    return node ? loc(node.label) : id;
  };
  return (
    <div className="arch-graph">
      <ul className="arch-nodes">
        {graph.nodes.map((n) => (
          <li key={n.id}>{loc(n.label)}</li>
        ))}
      </ul>
      <ul className="arch-edges">
        {graph.edges.map(([a, b]) => (
          <li key={`${a}→${b}`}>
            {label(a)} → {label(b)}
          </li>
        ))}
      </ul>
    </div>
  );
}
