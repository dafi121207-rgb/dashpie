import { buildBackupV2, parseAndValidateBackup, type ParsedBackupResult } from '../domain/backup';
import type {
  Dashboard,
  DashpieBackupV2,
  Note,
  NoteInput,
  Project,
  ProjectInput,
  SyncEntityType,
  SyncMutation,
  SyncOperation,
  SyncStateRecord,
  Task,
  TaskInput,
  WidgetInstance,
  WidgetType,
  WorkspaceSnapshot,
} from '../domain/types';
import { WIDGET_REGISTRY } from '../domain/widgetRegistry';
import { DashpieDB, DEFAULT_DASHBOARD_ID, ensureWorkspaceSeeded } from './db';

function nowStamp() {
  const ms = Date.now();
  return { ms, iso: new Date(ms).toISOString() };
}

function makeMutation(
  entityType: SyncEntityType,
  entityId: string,
  operation: SyncOperation,
  baseVersion: number,
  payload: unknown,
  createdAt: string,
): SyncMutation {
  return {
    id: crypto.randomUUID(),
    clientMutationId: crypto.randomUUID(),
    entityType,
    entityId,
    operation,
    baseVersion,
    payloadJson: JSON.stringify(payload),
    status: 'pending',
    retryCount: 0,
    errorMessage: null,
    createdAt,
    appliedAt: null,
  };
}

export class WorkspaceRepository {
  private readonly db: DashpieDB;

  constructor(db: DashpieDB) {
    this.db = db;
  }

  async init(): Promise<void> {
    await this.db.open();
    await ensureWorkspaceSeeded(this.db);
  }

  async getSnapshot(): Promise<WorkspaceSnapshot> {
    await this.init();
    const [dashboardsAll, widgetsAll, projectsAll, tasksAll, notesAll, mutations, syncState] =
      await Promise.all([
        this.db.dashboards.toArray(),
        this.db.widgets.toArray(),
        this.db.projects.toArray(),
        this.db.tasks.toArray(),
        this.db.notes.toArray(),
        this.db.syncMutations.toArray(),
        this.db.syncState.get('default'),
      ]);

    const fallbackState: SyncStateRecord = syncState ?? {
      id: 'default',
      deviceId: 'local',
      ownerId: null,
      cloudConfigured: false,
      lastCursor: null,
      lastSyncAt: null,
      lastError: null,
    };

    const byUpdatedDesc = <T extends { updatedAt: number }>(a: T, b: T) => b.updatedAt - a.updatedAt;

    return {
      dashboards: dashboardsAll
        .filter((d) => !d.deletedAt)
        .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.createdAt.localeCompare(b.createdAt)),
      widgets: widgetsAll
        .filter((w) => !w.deletedAt)
        .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)),
      projects: projectsAll.filter((p) => !p.deletedAt).sort(byUpdatedDesc),
      tasks: tasksAll.filter((t) => !t.deletedAt).sort(byUpdatedDesc),
      notes: notesAll.filter((n) => !n.deletedAt).sort(byUpdatedDesc),
      trashedProjects: projectsAll.filter((p) => Boolean(p.deletedAt)).sort(byUpdatedDesc),
      trashedTasks: tasksAll.filter((t) => Boolean(t.deletedAt)).sort(byUpdatedDesc),
      trashedNotes: notesAll.filter((n) => Boolean(n.deletedAt)).sort(byUpdatedDesc),
      pendingMutationsCount: mutations.filter((m) => m.status === 'pending' || m.status === 'syncing' || m.status === 'error').length,
      conflictMutationsCount: mutations.filter((m) => m.status === 'conflict').length,
      errorMutationsCount: mutations.filter((m) => m.status === 'error').length,
      syncState: fallbackState,
    };
  }

  async listMutations(limit = 50): Promise<SyncMutation[]> {
    const all = await this.db.syncMutations.toArray();
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }

  private async logAudit(
    action: string,
    entityType: SyncEntityType | 'backup' | 'sync',
    entityId: string,
    metadata: Record<string, string | number | boolean> = {},
  ): Promise<void> {
    await this.db.auditEvents.add({
      id: crypto.randomUUID(),
      actor: 'local-app',
      action,
      entityType,
      entityId,
      metadataJson: JSON.stringify(metadata),
      createdAt: new Date().toISOString(),
    });
  }

  // ---- Projects ----
  async createProject(input: ProjectInput): Promise<Project> {
    const name = input.name.trim();
    if (!name) throw new Error('Project name is required.');
    const { ms, iso } = nowStamp();
    const project: Project = {
      id: crypto.randomUUID(),
      name,
      description: (input.description ?? '').trim(),
      status: input.status ?? 'Planning',
      priority: input.priority ?? 'Medium',
      startDate: input.startDate ?? '',
      dueDate: input.dueDate ?? '',
      archived: Boolean(input.archived),
      version: 1,
      createdAt: iso,
      updatedAt: ms,
      updatedAtIso: iso,
      deletedAt: null,
    };

    await this.db.transaction('rw', [this.db.projects, this.db.syncMutations, this.db.auditEvents], async () => {
      await this.db.projects.add(project);
      await this.db.syncMutations.add(makeMutation('project', project.id, 'create', 0, project, iso));
      await this.logAudit('project.create', 'project', project.id);
    });
    return project;
  }

  async updateProject(id: string, patch: Partial<ProjectInput>): Promise<Project> {
    const { ms, iso } = nowStamp();
    let updated!: Project;
    await this.db.transaction('rw', [this.db.projects, this.db.syncMutations, this.db.auditEvents], async () => {
      const existing = await this.db.projects.get(id);
      if (!existing) throw new Error('Project not found.');
      const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
      if (!nextName) throw new Error('Project name cannot be empty.');
      updated = {
        ...existing,
        name: nextName,
        description: patch.description !== undefined ? patch.description.trim() : existing.description,
        status: patch.status ?? existing.status,
        priority: patch.priority ?? existing.priority,
        startDate: patch.startDate !== undefined ? patch.startDate : existing.startDate,
        dueDate: patch.dueDate !== undefined ? patch.dueDate : existing.dueDate,
        archived: patch.archived !== undefined ? patch.archived : existing.archived,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      };
      await this.db.projects.put(updated);
      await this.db.syncMutations.add(
        makeMutation('project', id, 'update', existing.version, updated, iso),
      );
      await this.logAudit('project.update', 'project', id);
    });
    return updated;
  }

  async softDeleteProject(id: string): Promise<void> {
    const { ms, iso } = nowStamp();
    await this.db.transaction('rw', [this.db.projects, this.db.syncMutations, this.db.auditEvents], async () => {
      const existing = await this.db.projects.get(id);
      if (!existing || existing.deletedAt) return;
      const updated: Project = {
        ...existing,
        deletedAt: iso,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      };
      await this.db.projects.put(updated);
      await this.db.syncMutations.add(
        makeMutation('project', id, 'soft_delete', existing.version, { id, deletedAt: iso }, iso),
      );
      await this.logAudit('project.soft_delete', 'project', id);
    });
  }

  async restoreProject(id: string): Promise<void> {
    const { ms, iso } = nowStamp();
    await this.db.transaction('rw', [this.db.projects, this.db.syncMutations, this.db.auditEvents], async () => {
      const existing = await this.db.projects.get(id);
      if (!existing || !existing.deletedAt) return;
      const updated: Project = {
        ...existing,
        deletedAt: null,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      };
      await this.db.projects.put(updated);
      await this.db.syncMutations.add(
        makeMutation('project', id, 'restore', existing.version, { id, deletedAt: null }, iso),
      );
      await this.logAudit('project.restore', 'project', id);
    });
  }

  async permanentlyDeleteProject(id: string): Promise<void> {
    await this.db.transaction('rw', [this.db.projects, this.db.tasks, this.db.notes], async () => {
      await this.db.projects.delete(id);
      await this.db.tasks.where('projectId').equals(id).modify({ projectId: null });
      await this.db.notes.where('projectId').equals(id).modify({ projectId: null });
    });
  }

  // ---- Tasks ----
  async createTask(input: TaskInput): Promise<Task> {
    const title = input.title.trim();
    if (!title) throw new Error('Task title is required.');
    const { ms, iso } = nowStamp();
    const task: Task = {
      id: crypto.randomUUID(),
      title,
      description: (input.description ?? '').trim(),
      status: input.status ?? 'Todo',
      priority: input.priority ?? 'Medium',
      projectId: input.projectId || null,
      dueDate: input.dueDate ?? '',
      version: 1,
      createdAt: iso,
      updatedAt: ms,
      updatedAtIso: iso,
      deletedAt: null,
    };

    await this.db.transaction('rw', [this.db.tasks, this.db.syncMutations, this.db.auditEvents], async () => {
      await this.db.tasks.add(task);
      await this.db.syncMutations.add(makeMutation('task', task.id, 'create', 0, task, iso));
      await this.logAudit('task.create', 'task', task.id);
    });
    return task;
  }

  async updateTask(id: string, patch: Partial<TaskInput>): Promise<Task> {
    const { ms, iso } = nowStamp();
    let updated!: Task;
    await this.db.transaction('rw', [this.db.tasks, this.db.syncMutations, this.db.auditEvents], async () => {
      const existing = await this.db.tasks.get(id);
      if (!existing) throw new Error('Task not found.');
      const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
      if (!nextTitle) throw new Error('Task title cannot be empty.');
      updated = {
        ...existing,
        title: nextTitle,
        description: patch.description !== undefined ? patch.description.trim() : existing.description,
        status: patch.status ?? existing.status,
        priority: patch.priority ?? existing.priority,
        projectId: patch.projectId !== undefined ? patch.projectId || null : existing.projectId,
        dueDate: patch.dueDate !== undefined ? patch.dueDate : existing.dueDate,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      };
      await this.db.tasks.put(updated);
      await this.db.syncMutations.add(makeMutation('task', id, 'update', existing.version, updated, iso));
      await this.logAudit('task.update', 'task', id);
    });
    return updated;
  }

  async softDeleteTask(id: string): Promise<void> {
    const { ms, iso } = nowStamp();
    await this.db.transaction('rw', [this.db.tasks, this.db.syncMutations, this.db.auditEvents], async () => {
      const existing = await this.db.tasks.get(id);
      if (!existing || existing.deletedAt) return;
      const updated: Task = {
        ...existing,
        deletedAt: iso,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      };
      await this.db.tasks.put(updated);
      await this.db.syncMutations.add(
        makeMutation('task', id, 'soft_delete', existing.version, { id, deletedAt: iso }, iso),
      );
      await this.logAudit('task.soft_delete', 'task', id);
    });
  }

  async restoreTask(id: string): Promise<void> {
    const { ms, iso } = nowStamp();
    await this.db.transaction('rw', [this.db.tasks, this.db.syncMutations, this.db.auditEvents], async () => {
      const existing = await this.db.tasks.get(id);
      if (!existing || !existing.deletedAt) return;
      const updated: Task = {
        ...existing,
        deletedAt: null,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      };
      await this.db.tasks.put(updated);
      await this.db.syncMutations.add(
        makeMutation('task', id, 'restore', existing.version, { id, deletedAt: null }, iso),
      );
      await this.logAudit('task.restore', 'task', id);
    });
  }

  async permanentlyDeleteTask(id: string): Promise<void> {
    await this.db.tasks.delete(id);
  }

  // ---- Notes ----
  async createNote(input: NoteInput): Promise<Note> {
    const title = input.title.trim();
    if (!title) throw new Error('Note title is required.');
    const { ms, iso } = nowStamp();
    const note: Note = {
      id: crypto.randomUUID(),
      title,
      body: input.body ?? '',
      projectId: input.projectId || null,
      version: 1,
      createdAt: iso,
      updatedAt: ms,
      updatedAtIso: iso,
      deletedAt: null,
    };

    await this.db.transaction('rw', [this.db.notes, this.db.syncMutations, this.db.auditEvents], async () => {
      await this.db.notes.add(note);
      await this.db.syncMutations.add(makeMutation('note', note.id, 'create', 0, note, iso));
      await this.logAudit('note.create', 'note', note.id);
    });
    return note;
  }

  async updateNote(id: string, patch: Partial<NoteInput>): Promise<Note> {
    const { ms, iso } = nowStamp();
    let updated!: Note;
    await this.db.transaction('rw', [this.db.notes, this.db.syncMutations, this.db.auditEvents], async () => {
      const existing = await this.db.notes.get(id);
      if (!existing) throw new Error('Note not found.');
      const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
      if (!nextTitle) throw new Error('Note title cannot be empty.');
      updated = {
        ...existing,
        title: nextTitle,
        body: patch.body !== undefined ? patch.body : existing.body,
        projectId: patch.projectId !== undefined ? patch.projectId || null : existing.projectId,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      };
      await this.db.notes.put(updated);
      await this.db.syncMutations.add(makeMutation('note', id, 'update', existing.version, updated, iso));
      await this.logAudit('note.update', 'note', id);
    });
    return updated;
  }

  async softDeleteNote(id: string): Promise<void> {
    const { ms, iso } = nowStamp();
    await this.db.transaction('rw', [this.db.notes, this.db.syncMutations, this.db.auditEvents], async () => {
      const existing = await this.db.notes.get(id);
      if (!existing || existing.deletedAt) return;
      const updated: Note = {
        ...existing,
        deletedAt: iso,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      };
      await this.db.notes.put(updated);
      await this.db.syncMutations.add(
        makeMutation('note', id, 'soft_delete', existing.version, { id, deletedAt: iso }, iso),
      );
      await this.logAudit('note.soft_delete', 'note', id);
    });
  }

  async restoreNote(id: string): Promise<void> {
    const { ms, iso } = nowStamp();
    await this.db.transaction('rw', [this.db.notes, this.db.syncMutations, this.db.auditEvents], async () => {
      const existing = await this.db.notes.get(id);
      if (!existing || !existing.deletedAt) return;
      const updated: Note = {
        ...existing,
        deletedAt: null,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      };
      await this.db.notes.put(updated);
      await this.db.syncMutations.add(
        makeMutation('note', id, 'restore', existing.version, { id, deletedAt: null }, iso),
      );
      await this.logAudit('note.restore', 'note', id);
    });
  }

  async permanentlyDeleteNote(id: string): Promise<void> {
    await this.db.notes.delete(id);
  }

  // ---- Dashboards & Widgets ----
  async createDashboard(name: string): Promise<Dashboard> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Dashboard name is required.');
    const { ms, iso } = nowStamp();
    const dashboard: Dashboard = {
      id: crypto.randomUUID(),
      name: trimmed,
      isDefault: false,
      version: 1,
      createdAt: iso,
      updatedAt: ms,
      updatedAtIso: iso,
      deletedAt: null,
    };

    await this.db.transaction('rw', [this.db.dashboards, this.db.syncMutations], async () => {
      await this.db.dashboards.add(dashboard);
      await this.db.syncMutations.add(makeMutation('dashboard', dashboard.id, 'create', 0, dashboard, iso));
    });
    return dashboard;
  }

  async renameDashboard(id: string, name: string): Promise<void> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Dashboard name cannot be empty.');
    const { ms, iso } = nowStamp();
    await this.db.transaction('rw', [this.db.dashboards, this.db.syncMutations], async () => {
      const existing = await this.db.dashboards.get(id);
      if (!existing) throw new Error('Dashboard not found.');
      const updated: Dashboard = {
        ...existing,
        name: trimmed,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      };
      await this.db.dashboards.put(updated);
      await this.db.syncMutations.add(makeMutation('dashboard', id, 'update', existing.version, updated, iso));
    });
  }

  async deleteDashboard(id: string): Promise<void> {
    const { ms, iso } = nowStamp();
    await this.db.transaction('rw', [this.db.dashboards, this.db.widgets, this.db.syncMutations], async () => {
      const active = (await this.db.dashboards.toArray()).filter((d) => !d.deletedAt);
      if (active.length <= 1) {
        throw new Error('At least one dashboard must remain.');
      }
      const existing = await this.db.dashboards.get(id);
      if (!existing) return;
      await this.db.dashboards.put({
        ...existing,
        isDefault: false,
        deletedAt: iso,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      });
      await this.db.syncMutations.add(
        makeMutation('dashboard', id, 'soft_delete', existing.version, { id, deletedAt: iso }, iso),
      );
      if (existing.isDefault) {
        const nextDefault = active.find((d) => d.id !== id);
        if (nextDefault) {
          await this.db.dashboards.put({
            ...nextDefault,
            isDefault: true,
            version: nextDefault.version + 1,
            updatedAt: ms,
            updatedAtIso: iso,
          });
        }
      }
    });
  }

  async addWidget(dashboardId: string, type: WidgetType): Promise<WidgetInstance> {
    const def = WIDGET_REGISTRY[type];
    const { ms, iso } = nowStamp();
    let widget!: WidgetInstance;
    await this.db.transaction('rw', [this.db.widgets, this.db.syncMutations], async () => {
      const existing = (await this.db.widgets.where('dashboardId').equals(dashboardId).toArray()).filter(
        (w) => !w.deletedAt,
      );
      const maxOrder = existing.reduce((max, w) => Math.max(max, w.order), -1);
      widget = {
        id: crypto.randomUUID(),
        dashboardId,
        type,
        title: def.title,
        visible: true,
        order: maxOrder + 1,
        colSpan: def.defaultSpan,
        config: {},
        version: 1,
        createdAt: iso,
        updatedAt: ms,
        updatedAtIso: iso,
        deletedAt: null,
      };
      await this.db.widgets.add(widget);
      await this.db.syncMutations.add(makeMutation('widget', widget.id, 'create', 0, widget, iso));
    });
    return widget;
  }

  async updateWidget(
    id: string,
    patch: Partial<Pick<WidgetInstance, 'title' | 'colSpan' | 'visible' | 'config'>>,
  ): Promise<void> {
    const { ms, iso } = nowStamp();
    await this.db.transaction('rw', [this.db.widgets, this.db.syncMutations], async () => {
      const existing = await this.db.widgets.get(id);
      if (!existing) return;
      const updated: WidgetInstance = {
        ...existing,
        title: patch.title !== undefined ? patch.title.trim() || existing.title : existing.title,
        colSpan: patch.colSpan ?? existing.colSpan,
        visible: patch.visible ?? existing.visible,
        config: patch.config ?? existing.config,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      };
      await this.db.widgets.put(updated);
      await this.db.syncMutations.add(makeMutation('widget', id, 'update', existing.version, updated, iso));
    });
  }

  async removeWidget(id: string): Promise<void> {
    const { ms, iso } = nowStamp();
    await this.db.transaction('rw', [this.db.widgets, this.db.syncMutations], async () => {
      const existing = await this.db.widgets.get(id);
      if (!existing || existing.deletedAt) return;
      await this.db.widgets.put({
        ...existing,
        deletedAt: iso,
        version: existing.version + 1,
        updatedAt: ms,
        updatedAtIso: iso,
      });
      await this.db.syncMutations.add(
        makeMutation('widget', id, 'soft_delete', existing.version, { id, deletedAt: iso }, iso),
      );
    });
  }

  async reorderWidgets(dashboardId: string, orderedIds: string[]): Promise<void> {
    const { ms, iso } = nowStamp();
    await this.db.transaction('rw', [this.db.widgets, this.db.syncMutations], async () => {
      const current = await this.db.widgets.where('dashboardId').equals(dashboardId).toArray();
      const map = new Map(current.map((w) => [w.id, w]));
      for (let i = 0; i < orderedIds.length; i += 1) {
        const widget = map.get(orderedIds[i]);
        if (!widget || widget.deletedAt || widget.order === i) continue;
        const updated: WidgetInstance = {
          ...widget,
          order: i,
          version: widget.version + 1,
          updatedAt: ms,
          updatedAtIso: iso,
        };
        await this.db.widgets.put(updated);
        await this.db.syncMutations.add(
          makeMutation('widget', widget.id, 'update', widget.version, { id: widget.id, order: i }, iso),
        );
      }
    });
  }

  // ---- Backup Export & Import ----
  async exportBackup(): Promise<DashpieBackupV2> {
    await this.init();
    const [dashboards, widgets, projects, tasks, notes] = await Promise.all([
      this.db.dashboards.toArray(),
      this.db.widgets.toArray(),
      this.db.projects.toArray(),
      this.db.tasks.toArray(),
      this.db.notes.toArray(),
    ]);
    await this.logAudit('backup.export', 'backup', 'local', {
      projects: projects.length,
      tasks: tasks.length,
      notes: notes.length,
    });
    return buildBackupV2({ dashboards, widgets, projects, tasks, notes });
  }

  parseBackup(rawJson: string): ParsedBackupResult {
    return parseAndValidateBackup(rawJson);
  }

  async importBackup(backup: DashpieBackupV2, mode: 'merge' | 'replace'): Promise<void> {
    await this.init();
    await this.db.transaction(
      'rw',
      [
        this.db.dashboards,
        this.db.widgets,
        this.db.projects,
        this.db.tasks,
        this.db.notes,
        this.db.auditEvents,
      ],
      async () => {
        if (mode === 'replace') {
          await Promise.all([
            this.db.dashboards.clear(),
            this.db.widgets.clear(),
            this.db.projects.clear(),
            this.db.tasks.clear(),
            this.db.notes.clear(),
          ]);
        }

        await this.db.dashboards.bulkPut(backup.dashboards);
        await this.db.widgets.bulkPut(backup.widgets);
        await this.db.projects.bulkPut(backup.projects);
        await this.db.tasks.bulkPut(backup.tasks);
        await this.db.notes.bulkPut(backup.notes);

        const defaultDash = await this.db.dashboards.get(DEFAULT_DASHBOARD_ID);
        if (!defaultDash && (await this.db.dashboards.count()) === 0) {
          const { ms, iso } = nowStamp();
          await this.db.dashboards.add({
            id: DEFAULT_DASHBOARD_ID,
            name: 'Overview',
            isDefault: true,
            version: 1,
            createdAt: iso,
            updatedAt: ms,
            updatedAtIso: iso,
            deletedAt: null,
          });
        }

        await this.logAudit('backup.import', 'backup', 'local', {
          mode,
          projects: backup.projects.length,
          tasks: backup.tasks.length,
          notes: backup.notes.length,
        });
      },
    );
  }
}
