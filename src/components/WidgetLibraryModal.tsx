import { useState } from 'react';
import {
  LayoutGrid,
  Plus,
  Pencil,
  Check,
  X,
  Trash2,
} from 'lucide-react';
import type { Dashboard, WidgetInstance, WidgetType } from '../domain/types';
import { WIDGET_LIST, WIDGET_REGISTRY } from '../domain/widgetRegistry';
import { useDialogFocus } from '../hooks/useDialogFocus';

export function WidgetLibraryModal({
  open,
  onClose,
  dashboards,
  activeDashboard,
  dashboardWidgets,
  onSelectDashboard,
  onCreateDashboard,
  onRenameDashboard,
  onDeleteDashboard,
  onAddWidget,
}: {
  open: boolean;
  onClose: () => void;
  dashboards: Dashboard[];
  activeDashboard: Dashboard;
  dashboardWidgets: WidgetInstance[];
  onSelectDashboard: (id: string) => void;
  onCreateDashboard: (name: string) => Promise<void>;
  onRenameDashboard: (id: string, name: string) => Promise<void>;
  onDeleteDashboard: (id: string) => Promise<void>;
  onAddWidget: (type: WidgetType) => Promise<void>;
}) {
  const [newDashName, setNewDashName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>(open);

  if (!open) return null;

  const existingTypes = new Set(dashboardWidgets.map((w) => w.type));

  const handleCreate = async () => {
    if (!newDashName.trim()) return;
    setError(null);
    try {
      await onCreateDashboard(newDashName.trim());
      setNewDashName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create dashboard.');
    }
  };

  const handleRename = async (id: string) => {
    if (!renameDraft.trim()) return;
    setError(null);
    try {
      await onRenameDashboard(id, renameDraft.trim());
      setRenamingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename dashboard.');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="widget-lib-title">
      <div ref={dialogRef} className="modal-panel modal-lg" tabIndex={-1}>
        <div className="modal-header">
          <div>
            <h2 id="widget-lib-title" className="modal-title">
              WIDGET LIBRARY &amp; DASHBOARDS
            </h2>
            <p className="muted-text">Configure your personal cockpit views and add widgets.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close widget library">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}

        <section className="modal-section">
          <h3 className="section-label">Dashboards</h3>
          <div className="dash-list">
            {dashboards.map((dash) => (
              <div
                className={`dash-row ${dash.id === activeDashboard.id ? 'is-selected' : ''}`}
                key={dash.id}
              >
                {renamingId === dash.id ? (
                  <div className="inline-edit-row">
                    <label htmlFor={`rename-${dash.id}`} className="sr-only">
                      Dashboard name
                    </label>
                    <input
                      id={`rename-${dash.id}`}
                      type="text"
                      className="input"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                    />
                    <button
                      type="button"
                      className="icon-btn lime-text"
                      onClick={() => void handleRename(dash.id)}
                      aria-label="Save dashboard name"
                    >
                      <Check size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setRenamingId(null)}
                      aria-label="Cancel rename"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      className="dash-select-btn"
                      onClick={() => onSelectDashboard(dash.id)}
                      aria-pressed={dash.id === activeDashboard.id}
                    >
                      <LayoutGrid size={16} aria-hidden="true" />
                      <span>{dash.name}</span>
                      {dash.id === activeDashboard.id && <span className="pill-badge tone-lime">Active</span>}
                    </button>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Rename ${dash.name}`}
                        onClick={() => {
                          setRenamingId(dash.id);
                          setRenameDraft(dash.name);
                        }}
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                      {dashboards.length > 1 && (
                        <button
                          type="button"
                          className="icon-btn danger-hover"
                          aria-label={`Delete ${dash.name}`}
                          onClick={() => void onDeleteDashboard(dash.id).catch((e) => setError(e.message))}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>

          <div className="inline-add-row">
            <label htmlFor="new-dashboard-name" className="sr-only">
              New dashboard name
            </label>
            <input
              id="new-dashboard-name"
              type="text"
              className="input"
              placeholder="New dashboard name (e.g. Weekly Focus)"
              value={newDashName}
              onChange={(e) => setNewDashName(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void handleCreate()}
              disabled={!newDashName.trim()}
            >
              <Plus size={16} aria-hidden="true" />
              Create
            </button>
          </div>
        </section>

        <section className="modal-section">
          <h3 className="section-label">Available widgets</h3>
          <div className="library-grid">
            {WIDGET_LIST.map((def) => {
              const present = existingTypes.has(def.type);
              return (
                <div className="library-card" key={def.type}>
                  <div className="library-card-head">
                    <h4>{def.title}</h4>
                    <span className="mono muted-text">
                      {def.defaultSpan}/12 cols
                    </span>
                  </div>
                  <p className="muted-text">{def.description}</p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void onAddWidget(def.type)}
                  >
                    <Plus size={14} aria-hidden="true" />
                    {present ? `Add another ${WIDGET_REGISTRY[def.type].title}` : 'Add to dashboard'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
