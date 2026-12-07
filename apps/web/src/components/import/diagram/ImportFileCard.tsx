import type { ImportedDiagram } from '@adp/diagram-import';

import styles from './diagram-import.module.css';

import type { DiagramDetails } from './useDiagramImport';

/** The chosen file, the new diagram's name/folder/location, and the page to import. */
export function ImportFileCard(p: {
  fileName: string;
  diagram: ImportedDiagram;
  details: DiagramDetails;
  onDetails: (d: DiagramDetails) => void;
  locations: string[];
  pageIndex: number;
  onPage: (index: number) => void;
  onChooseAnother: () => void;
}) {
  const { diagram, details } = p;
  const pages = diagram.pages.length;
  return (
    <section className={styles.fileCard}>
      <span className={styles.format}>{diagram.format === 'vsdx' ? 'VSDX' : 'DRAWIO'}</span>
      <div className={styles.fileName}>
        <strong>{p.fileName}</strong>
        <span className="ui-muted">
          {diagram.format === 'vsdx' ? 'Microsoft Visio' : 'diagrams.net'} · {pages} page{pages > 1 ? 's' : ''}
        </span>
      </div>
      <label className={styles.inline}>
        <span>Diagram name</span>
        <input
          className="ui-input"
          value={details.name}
          onChange={(e) => p.onDetails({ ...details, name: e.target.value })}
          maxLength={120}
        />
      </label>
      <label className={styles.inline}>
        <span>Folder</span>
        <input
          className="ui-input"
          value={details.folder}
          onChange={(e) => p.onDetails({ ...details, folder: e.target.value })}
        />
      </label>
      <label className={styles.inline}>
        <span>Location</span>
        <select
          className="ui-select"
          value={details.location}
          onChange={(e) => p.onDetails({ ...details, location: e.target.value })}
        >
          {p.locations.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      {pages > 1 && (
        <label className={styles.inline}>
          <span>Page</span>
          <select className="ui-select" value={p.pageIndex} onChange={(e) => p.onPage(Number(e.target.value))}>
            {diagram.pages.map((pg, i) => (
              <option key={i} value={i}>
                {pg.name} ({pg.shapes.length} shapes)
              </option>
            ))}
          </select>
        </label>
      )}
      <button className="ui-btn" onClick={p.onChooseAnother}>
        Choose another file
      </button>
    </section>
  );
}
