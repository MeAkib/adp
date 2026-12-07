'use client';

import { useEffect, useState } from 'react';

/** Text input that commits on blur or Enter: one undo step per edit, no cursor jumps. Esc reverts. */
export function CommitInput(props: {
  value: string;
  readOnly?: boolean;
  placeholder?: string;
  onCommit: (v: string) => void;
}) {
  const [draft, setDraft] = useState(props.value);
  useEffect(() => setDraft(props.value), [props.value]);
  const commit = () => {
    if (draft !== props.value) props.onCommit(draft);
  };
  return (
    <input
      className="ui-input"
      value={draft}
      readOnly={props.readOnly}
      placeholder={props.placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        if (e.key === 'Escape') setDraft(props.value);
      }}
    />
  );
}
