import styles from './asset-import.module.css';

const STEPS = ['Upload file', 'Map columns and check', 'Import'];

/** 1-2-3 progress header. `step` is 1-based. */
export function ImportSteps({ step }: { step: number }) {
  return (
    <ol className={styles.steps}>
      {STEPS.map((label, i) => (
        <li key={label} className={step === i + 1 ? styles.stepOn : step > i + 1 ? styles.stepDone : undefined}>
          <span className={styles.stepNo}>{step > i + 1 ? '✓' : i + 1}</span> {label}
        </li>
      ))}
    </ol>
  );
}
