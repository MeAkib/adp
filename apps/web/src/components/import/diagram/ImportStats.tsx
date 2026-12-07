import styles from './diagram-import.module.css';

/** Five numbers above the review: found, auto-mapped, to review, connections, linked. */
export function ImportStats(p: {
  total: number;
  reviewCount: number;
  openCount: number;
  connectors: number;
  skippedConnectors: number;
  linked: number;
}) {
  const auto = p.total - p.reviewCount;
  return (
    <section className={styles.stats}>
      <div>
        <span>Shapes found</span>
        <strong>{p.total}</strong>
      </div>
      <div>
        <span>Mapped automatically</span>
        <strong>
          {auto} <small>· {p.total ? Math.round((auto / p.total) * 100) : 0}%</small>
        </strong>
      </div>
      <div className={p.openCount ? styles.statWarn : undefined}>
        <span>Need your review</span>
        <strong>
          {p.openCount} <small>of {p.reviewCount}</small>
        </strong>
      </div>
      <div>
        <span>Connections</span>
        <strong>
          {p.connectors}
          {p.skippedConnectors ? <small> · {p.skippedConnectors} skipped</small> : null}
        </strong>
      </div>
      <div>
        <span>Linked to assets</span>
        <strong>{p.linked}</strong>
      </div>
    </section>
  );
}
