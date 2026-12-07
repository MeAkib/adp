'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';

import type { AssetDisplay, DiagramEngine, LinkDisplay, Selection } from '@adp/diagram-engine';
import type { ShapeType } from '@adp/diagram-model';

import { downloadBlob, useOnline } from '@/lib/browser';
import type { UiState } from '@/lib/mode';
import { liveVersion, repo } from '@/lib/repo';
import { useCurrentUser } from '@/lib/session';

import { AdminActions } from './AdminActions';
import { Canvas } from './Canvas';
import { ChangeLegend, EmptyCanvasHint, PrivacyLegend, ZoomControls } from './CanvasOverlays';
import styles from './editor.module.css';
import { EditorDialogs, type EditorDialog } from './EditorDialogs';
import { EditorTopBar, ToolbarSeparator } from './EditorTopBar';
import { EditTools } from './EditTools';
import { useCanvasSync } from './hooks/useCanvasSync';
import { useDiagramRecord } from './hooks/useDiagramRecord';
import { useDraftEditing } from './hooks/useDraftEditing';
import { useEditorShortcuts } from './hooks/useEditorShortcuts';
import { useEditorView } from './hooks/useEditorView';
import { LinkRefsProvider, useLinkRefs } from './hooks/useLinkRefs';
import { useVersionDoc } from './hooks/useVersionDoc';
import { useWorkflow } from './hooks/useWorkflow';
import { Inspector, type InspectorTab } from './inspector/Inspector';
import { ErrorBanner, ModeBanner } from './ModeBanner';
import { Palette } from './Palette';
import { ViewTools, type ExportKind } from './ViewTools';
import { WorkflowActions } from './WorkflowActions';

/**
 * Diagram editor screen. A container: state lives in the hooks (./hooks), the
 * markup in presentational components. It wires the two together.
 */
export function Editor({ id }: { id: string }) {
  const user = useCurrentUser();
  const online = useOnline();
  const { record, recordRef, show, load, assets, reloadAssets, error, setError } = useDiagramRecord(id);

  // screen state
  const [ui, setUi] = useState<UiState>({ compare: false, versionView: null });
  const [engine, setEngine] = useState<DiagramEngine | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [privacy, setPrivacy] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [tab, setTab] = useState<InspectorTab>('properties');
  const [dialog, setDialog] = useState<EditorDialog>(null);
  const [reload, setReload] = useState(0);

  const versionDoc = useVersionDoc(id, ui.versionView, setError);
  const view = useEditorView(record, user, ui, assets, versionDoc);
  const { mode, editable, draft, diff, shownDoc, showMarks } = view;
  const linkRefs = useLinkRefs([shownDoc, draft?.doc]);

  const clearSelection = useCallback(() => setSelection(null), []);
  const { autosave, history, onDocChange, undo, redo, setAssetAttr } = useDraftEditing({
    id,
    recordRef,
    show,
    load,
    setError,
    engine,
    user,
    ui,
    assetById: view.assetById,
    clearSelection,
  });

  const workflow = useWorkflow({
    id,
    flush: autosave.flush,
    cancelAutosave: autosave.cancel,
    show,
    load,
    setError,
    resetUndo: history.reset,
    resetView: () => setUi({ compare: false, versionView: null }),
    reloadCanvas: () => setReload((n) => n + 1),
    reloadAssets,
  });

  // ------------------------------------------------------------ engine

  const resolveAsset = useCallback(
    (assetId: string): AssetDisplay | undefined => view.assetById.get(assetId),
    [view.assetById],
  );
  const resolveLink = useCallback(
    (diagramId: string): LinkDisplay | undefined => linkRefs.refs.get(diagramId),
    [linkRefs.refs],
  );

  useCanvasSync({
    engine,
    loadKey: record
      ? [
          record.id,
          mode,
          ui.versionView,
          !!versionDoc,
          liveVersion(record),
          record.change?.status,
          record.lock?.userId,
          reload,
        ].join('|')
      : '',
    shownDoc,
    editable,
    showMarks,
    diff,
    privacy,
    assets,
    links: linkRefs.refs,
    onReload: () => setSelection(null),
  });

  useEditorShortcuts({ engine, editable, undo, redo });

  const exportAs = async (kind: ExportKind) => {
    if (!engine || !record || !shownDoc) return;
    const base = `${record.name}${mode === 'version' ? `_v${ui.versionView}` : ''}`;
    if (kind === 'svg') downloadBlob(new Blob([engine.exportSVG()], { type: 'image/svg+xml' }), `${base}.svg`);
    if (kind === 'png') downloadBlob(await engine.exportPNG(2), `${base}.png`);
    if (kind === 'json')
      downloadBlob(new Blob([JSON.stringify(shownDoc, null, 2)], { type: 'application/json' }), `${base}.json`);
  };

  // ------------------------------------------------------------- render

  if (record === undefined) return <div className={styles.loading}>Loading diagram…</div>;
  if (record === null || !shownDoc) {
    return (
      <div className={styles.loading}>
        <p>{error ?? 'Diagram not found.'}</p>
        {error && (
          <button className="ui-btn" onClick={() => void load()}>
            Try again
          </button>
        )}
        <Link href="/diagrams" className="ui-btn">
          Back to diagrams
        </Link>
      </div>
    );
  }

  const usedAssetIds = new Set((draft?.doc ?? shownDoc).shapes.map((s) => s.assetId).filter((x): x is string => !!x));
  const canCompare = mode === 'edit' || mode === 'returned' || mode === 'compare';

  return (
    <LinkRefsProvider value={linkRefs}>
      <div className={styles.editor}>
        <EditorTopBar record={record} saveState={editable ? autosave.state : null}>
          {editable && (
            <EditTools
              canUndo={history.canUndo}
              canRedo={history.canRedo}
              hasSelection={!!selection}
              onUndo={undo}
              onRedo={redo}
              onDelete={() => engine?.removeSelected()}
            />
          )}
          <ViewTools
            privacy={privacy}
            onTogglePrivacy={() => setPrivacy((v) => !v)}
            compare={canCompare ? ui.compare : null}
            canCompare={!!liveVersion(record)}
            onToggleCompare={() => setUi((u) => ({ ...u, compare: !u.compare }))}
            onExport={(kind) => void exportAs(kind)}
          />
          <ToolbarSeparator />
          <WorkflowActions
            mode={mode}
            record={record}
            user={user}
            online={online}
            workflow={workflow}
            onOpenSubmit={() => setDialog('submit')}
            onOpenReturn={() => setDialog('return')}
            onBackToEditing={() => setUi((u) => ({ ...u, compare: false }))}
            onBackToCurrent={() => setUi({ compare: false, versionView: null })}
            onRestore={() => setDialog('restore')}
          />
          <AdminActions record={record} user={user} show={show} setError={setError} />
        </EditorTopBar>

        <ModeBanner
          mode={mode}
          record={record}
          diff={diff}
          versionView={ui.versionView}
          online={online}
          storage={repo.kind}
          user={user}
        />
        {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

        <div className={styles.body}>
          <Palette
            disabled={!editable}
            assets={assets}
            usedAssetIds={usedAssetIds}
            onAdd={(type: ShapeType, assetId?: string) => engine?.addShapeAtCenter(type, assetId ?? null)}
          />

          <Canvas
            readOnly={!editable}
            resolveAsset={resolveAsset}
            resolveLink={resolveLink}
            onReady={setEngine}
            onChange={onDocChange}
            onSelect={setSelection}
            onZoom={setZoom}
          >
            {shownDoc.shapes.length === 0 && editable && <EmptyCanvasHint />}
            {showMarks && <ChangeLegend />}
            {privacy && <PrivacyLegend stacked={showMarks} />}
            <ZoomControls zoom={zoom} engine={engine} />
          </Canvas>

          <Inspector
            tab={tab}
            onTab={setTab}
            record={record}
            doc={shownDoc}
            editable={editable}
            selection={selection}
            assets={assets}
            assetEdits={view.assetEdits}
            diff={diff}
            versionView={ui.versionView}
            onShapeChange={(sid, patch) => engine?.updateShape(sid, patch)}
            onConnectorChange={(cid, patch) => engine?.updateConnector(cid, patch)}
            onAssetAttr={setAssetAttr}
            onSelect={(sel) => engine?.select(sel)}
            onViewVersion={(v) => setUi({ compare: false, versionView: v })}
          />
        </div>

        <EditorDialogs
          id={id}
          open={dialog}
          setOpen={setDialog}
          diff={diff}
          errors={view.errors}
          versionView={ui.versionView}
          workflow={workflow}
        />
      </div>
    </LinkRefsProvider>
  );
}
