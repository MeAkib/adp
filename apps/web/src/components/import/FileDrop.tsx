'use client';

import { useRef, useState } from 'react';

import { Icon } from '@/components/Icon';

import styles from './FileDrop.module.css';

interface Props {
  accept: string;
  /** e.g. "diagrams.net (.drawio, .xml) or Visio (.vsdx)" */
  hint: string;
  busy?: boolean;
  onFile: (file: File) => void;
}

/** Drop zone + file picker. Keyboard users get a real button. */
export function FileDrop({ accept, hint, busy, onFile }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <div
      className={`${styles.drop} ${over ? styles.dropOver : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const file = e.dataTransfer.files[0];
        if (file) onFile(file);
      }}
    >
      <Icon name="download" size={28} className={styles.dropIcon} />
      <strong>{busy ? 'Reading file…' : 'Drop a file here'}</strong>
      <span className="ui-muted">{hint}</span>
      <button type="button" className="ui-btn" disabled={busy} onClick={() => input.current?.click()}>
        Choose file
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = '';
        }}
      />
    </div>
  );
}
