import type { DiffResult, DocIssue } from '@adp/diagram-model';

import { ReturnDialog, SubmitDialog } from './Dialogs';
import { RestoreDialog } from './RestoreDialog';

import type { Workflow } from './hooks/useWorkflow';

export type EditorDialog = 'submit' | 'return' | 'restore' | null;

/** The editor's dialogs: submit, return and restore. One open at a time. */
export function EditorDialogs(p: {
  id: string;
  open: EditorDialog;
  setOpen: (d: EditorDialog) => void;
  diff: DiffResult | null;
  errors: DocIssue[];
  versionView: number | null;
  workflow: Workflow;
}) {
  return (
    <>
      <SubmitDialog
        open={p.open === 'submit'}
        onOpenChange={(o) => p.setOpen(o ? 'submit' : null)}
        diff={p.diff}
        errors={p.errors}
        onSubmit={(note) => void p.workflow.submit(note)}
      />
      <ReturnDialog
        open={p.open === 'return'}
        onOpenChange={(o) => p.setOpen(o ? 'return' : null)}
        onReturn={(comment) => void p.workflow.returnChange(comment)}
      />
      <RestoreDialog
        diagramId={p.id}
        version={p.open === 'restore' ? p.versionView : null}
        onOpenChange={(o) => !o && p.setOpen(null)}
        onRestore={(v) => void p.workflow.restore(v)}
      />
    </>
  );
}
