import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Maximize2,
  Plus,
  SlidersHorizontal,
  Trash2,
  LayoutGrid,
} from 'lucide-react';
import type {
  Dashboard,
  Note,
  Project,
  Task,
  ViewRoute,
  WidgetInstance,
  WidgetSpan,
} from '../domain/types';
import { WIDGET_REGISTRY } from '../domain/widgetRegistry';
import { EmptyState } from './States';
import { ProjectsKpiWidget, TasksKpiWidget } from './widgets/KpiWidgets';
import { DeadlineTimelineWidget } from './widgets/DeadlineTimelineWidget';
import { TaskProgressWidget } from './widgets/TaskProgressWidget';
import {
  ActiveProjectsWidget,
  QuickNotesWidget,
  UpcomingTasksWidget,
} from './widgets/WorkspaceWidgets';

export function DashboardView({
  dashboards,
  activeDashboard,
  widgets,
  projects,
  tasks,
  notes,
  onSelectDashboard,
  onOpenLibrary,
  onNavigate,
  onReorderWidgets,
  onResizeWidget,
  onRemoveWidget,
  onToggleTask,
  onQuickAddTask,
  onQuickAddNote,
}: {
  dashboards: Dashboard[];
  activeDashboard: Dashboard;
  widgets: WidgetInstance[];
  projects: Project[];
  tasks: Task[];
  notes: Note[];
  onSelectDashboard: (id: string) => void;
  onOpenLibrary: () => void;
  onNavigate: (r: ViewRoute) => void;
  onReorderWidgets: (orderedIds: string[]) => Promise<void>;
  onResizeWidget: (id: string, nextSpan: WidgetSpan) => Promise<void>;
  onRemoveWidget: (id: string) => Promise<void>;
  onToggleTask: (task: Task) => Promise<void>;
  onQuickAddTask: (title: string) => Promise<void>;
  onQuickAddNote: (title: string, body: string) => Promise<void>;
}) {
  const [editMode, setEditMode] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const visibleWidgets = widgets
    .filter((w) => w.dashboardId === activeDashboard.id && w.visible)
    .sort((a, b) => a.order - b.order);

  const moveWidget = async (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= visibleWidgets.length) return;
    const ids = visibleWidgets.map((w) => w.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIndex, 0, moved);
    await onReorderWidgets(ids);
  };

  const handleDrop = async (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      return;
    }
    const ids = visibleWidgets.map((w) => w.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx !== -1 && toIdx !== -1) {
      const [moved] = ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, moved);
      await onReorderWidgets(ids);
    }
    setDraggedId(null);
  };

  const cycleSpan = async (widget: WidgetInstance) => {
    const def = WIDGET_REGISTRY[widget.type];
    const currentIdx = def.allowedSpans.indexOf(widget.colSpan);
    const nextSpan = def.allowedSpans[(currentIdx + 1) % def.allowedSpans.length] ?? def.defaultSpan;
    await onResizeWidget(widget.id, nextSpan);
  };

  const renderWidgetContent = (widget: WidgetInstance) => {
    switch (widget.type) {
      case 'kpi-projects':
        return <ProjectsKpiWidget projects={projects} onNavigate={onNavigate} />;
      case 'kpi-tasks':
        return <TasksKpiWidget tasks={tasks} onNavigate={onNavigate} />;
      case 'deadline-timeline':
        return <DeadlineTimelineWidget projects={projects} tasks={tasks} onNavigate={onNavigate} />;
      case 'task-progress':
        return <TaskProgressWidget tasks={tasks} onNavigate={onNavigate} />;
      case 'active-projects':
        return <ActiveProjectsWidget projects={projects} tasks={tasks} onNavigate={onNavigate} />;
      case 'upcoming-tasks':
        return (
          <UpcomingTasksWidget
            tasks={tasks}
            onToggleTask={onToggleTask}
            onQuickAddTask={onQuickAddTask}
          />
        );
      case 'quick-notes':
        return (
          <QuickNotesWidget
            notes={notes}
            onQuickAddNote={onQuickAddNote}
            onOpenNotes={() => onNavigate('notes')}
          />
        );
    }
  };

  return (
    <section className="page-section">
      <div className="page-header">
        <div>
          <p className="page-eyebrow">PERSONAL WORKSPACE</p>
          <h1 className="page-title">{activeDashboard.name.toUpperCase()}</h1>
        </div>

        <div className="page-actions">
          {dashboards.length > 1 && (
            <div className="filter-pills" role="tablist" aria-label="Switch dashboard">
              {dashboards.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  role="tab"
                  aria-selected={d.id === activeDashboard.id}
                  className={`filter-pill ${d.id === activeDashboard.id ? 'is-active' : ''}`}
                  onClick={() => onSelectDashboard(d.id)}
                >
                  {d.name}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            className={`btn ${editMode ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setEditMode((prev) => !prev)}
            aria-pressed={editMode}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>{editMode ? 'Done editing' : 'Customize'}</span>
          </button>

          <button type="button" className="btn btn-secondary" onClick={onOpenLibrary}>
            <Plus size={16} aria-hidden="true" />
            <span>Widgets</span>
          </button>
        </div>
      </div>

      {visibleWidgets.length === 0 ? (
        <div className="widget-card">
          <EmptyState
            icon={<LayoutGrid size={28} aria-hidden="true" />}
            title="This dashboard is empty"
            description="Add widgets from the library to build your personal overview."
            action={
              <button type="button" className="btn btn-primary" onClick={onOpenLibrary}>
                <Plus size={16} aria-hidden="true" />
                Open widget library
              </button>
            }
          />
        </div>
      ) : (
        <div className={`dashboard-grid ${editMode ? 'is-editing' : ''}`}>
          {visibleWidgets.map((widget, index) => (
            <article
              key={widget.id}
              className={`widget-card span-${widget.colSpan} ${draggedId === widget.id ? 'is-dragging' : ''}`}
              draggable={editMode}
              onDragStart={() => setDraggedId(widget.id)}
              onDragOver={(e) => {
                if (editMode) e.preventDefault();
              }}
              onDrop={() => {
                if (editMode) void handleDrop(widget.id);
              }}
              onDragEnd={() => setDraggedId(null)}
            >
              <header className="widget-header">
                <div className="widget-title-wrap">
                  {editMode && (
                    <span className="drag-handle" aria-hidden="true" title="Drag to reorder">
                      <GripVertical size={16} />
                    </span>
                  )}
                  <h2 className="widget-title">{widget.title}</h2>
                </div>

                {editMode && (
                  <div className="widget-controls" role="group" aria-label={`Controls for ${widget.title}`}>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm"
                      onClick={() => void moveWidget(index, -1)}
                      disabled={index === 0}
                      aria-label={`Move ${widget.title} earlier`}
                      title="Move earlier"
                    >
                      <ArrowUp size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm"
                      onClick={() => void moveWidget(index, 1)}
                      disabled={index === visibleWidgets.length - 1}
                      aria-label={`Move ${widget.title} later`}
                      title="Move later"
                    >
                      <ArrowDown size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm"
                      onClick={() => void cycleSpan(widget)}
                      aria-label={`Resize ${widget.title} (currently ${widget.colSpan} columns)`}
                      title={`Span ${widget.colSpan}/12 — click to resize`}
                    >
                      <Maximize2 size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm danger-hover"
                      onClick={() => void onRemoveWidget(widget.id)}
                      aria-label={`Remove ${widget.title}`}
                      title="Remove widget"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </header>

              <div className="widget-content">{renderWidgetContent(widget)}</div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
