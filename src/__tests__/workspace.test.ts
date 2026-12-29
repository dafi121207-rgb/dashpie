import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it, beforeEach } from 'vitest';
import { parseAndValidateBackup } from '../domain/backup';
import { classifyDeadline } from '../domain/dates';
import { parseMarkdown, sanitizeUrl } from '../domain/markdown';
import { searchWorkspace } from '../domain/search';
import { DashpieDB } from '../repositories/db';
import { WorkspaceRepository } from '../repositories/workspaceRepository';
import { deriveSyncStatus } from '../services/syncAdapter';

function makeDbName() {
  return `dashpie-test-${crypto.randomUUID()}`;
}

describe('Dashpie Phase 1 domain & repository', () => {
  let db: DashpieDB;
  let repo: WorkspaceRepository;

  beforeEach(async () => {
    db = new DashpieDB(makeDbName());
    repo = new WorkspaceRepository(db);
    await repo.init();
  });

  it('migrates an existing v0.1.0 IndexedDB database cleanly to v2 without data loss', async () => {
    const name = makeDbName();
    const legacy = new Dexie(name);
    legacy.version(1).stores({
      projects: 'id, status, priority, updatedAt',
      tasks: 'id, status, projectId, dueDate, updatedAt',
      notes: 'id, updatedAt',
      widgets: 'id, order',
    });
    await legacy.open();
    await legacy.table('projects').add({
      id: 'p-v1',
      name: 'Legacy Project',
      description: 'Saved in v0.1.0',
      status: 'Active',
      priority: 'High',
      dueDate: '2027-01-15',
      updatedAt: 1700000000000,
    });
    await legacy.table('tasks').add({
      id: 't-v1',
      title: 'Legacy Task',
      status: 'Done',
      priority: 'Medium',
      projectId: 'p-v1',
      dueDate: '',
      updatedAt: 1700000000100,
    });
    await legacy.table('notes').add({
      id: 'n-v1',
      title: 'Legacy Note',
      body: 'Body preserved',
      updatedAt: 1700000000200,
    });
    legacy.close();

    const upgradedDb = new DashpieDB(name);
    const upgradedRepo = new WorkspaceRepository(upgradedDb);
    const snap = await upgradedRepo.getSnapshot();

    expect(snap.projects).toHaveLength(1);
    expect(snap.projects[0].name).toBe('Legacy Project');
    expect(snap.projects[0].version).toBe(1);
    expect(snap.projects[0].deletedAt).toBeNull();
    expect(snap.projects[0].archived).toBe(false);

    expect(snap.tasks).toHaveLength(1);
    expect(snap.tasks[0].projectId).toBe('p-v1');
    expect(snap.tasks[0].status).toBe('Done');

    expect(snap.notes).toHaveLength(1);
    expect(snap.notes[0].body).toBe('Body preserved');

    expect(snap.dashboards.length).toBeGreaterThanOrEqual(1);
    expect(snap.widgets.length).toBeGreaterThanOrEqual(5);

    upgradedDb.close();
  });

  it('performs project/task/note CRUD and records unique outbox mutations', async () => {
    const project = await repo.createProject({
      name: 'Personal Finance',
      status: 'Active',
      priority: 'High',
      dueDate: '2027-02-01',
    });
    const updatedProject = await repo.updateProject(project.id, { status: 'Completed' });
    expect(updatedProject.version).toBe(2);
    expect(updatedProject.status).toBe('Completed');

    const task = await repo.createTask({
      title: 'Export tax summary',
      projectId: project.id,
      priority: 'High',
    });
    const doneTask = await repo.updateTask(task.id, { status: 'Done' });
    expect(doneTask.version).toBe(2);

    const note = await repo.createNote({
      title: 'Sync Architecture',
      body: '# Outbox\n- [x] Idempotent IDs',
      projectId: project.id,
    });
    expect(note.version).toBe(1);

    const mutations = await repo.listMutations(20);
    expect(mutations).toHaveLength(5);
    const ids = new Set(mutations.map((m) => m.clientMutationId));
    expect(ids.size).toBe(5);
    expect(mutations.every((m) => m.status === 'pending')).toBe(true);
  });

  it('soft-deletes, restores tombstones, and unlinks references on permanent delete', async () => {
    const project = await repo.createProject({ name: 'Temp Project' });
    const task = await repo.createTask({ title: 'Linked Task', projectId: project.id });

    await repo.softDeleteProject(project.id);
    let snap = await repo.getSnapshot();
    expect(snap.projects).toHaveLength(0);
    expect(snap.trashedProjects).toHaveLength(1);

    await repo.restoreProject(project.id);
    snap = await repo.getSnapshot();
    expect(snap.projects).toHaveLength(1);
    expect(snap.trashedProjects).toHaveLength(0);

    await repo.softDeleteProject(project.id);
    await repo.permanentlyDeleteProject(project.id);
    snap = await repo.getSnapshot();
    expect(snap.trashedProjects).toHaveLength(0);
    expect(snap.tasks.find((t) => t.id === task.id)?.projectId).toBeNull();
  });

  it('manages custom dashboards and widget add/reorder/resize/remove', async () => {
    const dash = await repo.createDashboard('Weekly Focus');
    const w1 = await repo.addWidget(dash.id, 'kpi-tasks');
    const w2 = await repo.addWidget(dash.id, 'upcoming-tasks');

    await repo.reorderWidgets(dash.id, [w2.id, w1.id]);
    await repo.updateWidget(w2.id, { colSpan: 8 });

    let snap = await repo.getSnapshot();
    const dashWidgets = snap.widgets.filter((w) => w.dashboardId === dash.id);
    expect(dashWidgets.map((w) => w.id)).toEqual([w2.id, w1.id]);
    expect(dashWidgets[0].colSpan).toBe(8);

    await repo.removeWidget(w1.id);
    snap = await repo.getSnapshot();
    expect(snap.widgets.filter((w) => w.dashboardId === dash.id)).toHaveLength(1);
  });

  it('exports v2 backup and imports both v1 and v2 backups with validation', async () => {
    const v1Raw = JSON.stringify({
      app: 'Dashpie',
      version: 1,
      projects: [{ id: 'p1', name: 'Imported V1 Project', status: 'Active', priority: 'High' }],
      tasks: [{ id: 't1', title: 'Imported V1 Task', status: 'Todo', projectId: 'p1' }],
      notes: [{ id: 'n1', title: 'Imported V1 Note', body: 'Hello from v1' }],
      widgets: [],
    });

    const parsedV1 = repo.parseBackup(v1Raw);
    expect(parsedV1.sourceVersion).toBe(1);
    expect(parsedV1.summary.projects).toBe(1);
    await repo.importBackup(parsedV1.backup, 'merge');

    const exported = await repo.exportBackup();
    expect(exported.version).toBe(2);
    expect(exported.projects.some((p) => p.id === 'p1')).toBe(true);

    // Replace mode restores exact v2 snapshot
    await repo.createProject({ name: 'Extra Unsaved' });
    const parsedV2 = parseAndValidateBackup(JSON.stringify(exported));
    await repo.importBackup(parsedV2.backup, 'replace');
    const snap = await repo.getSnapshot();
    expect(snap.projects.some((p) => p.name === 'Extra Unsaved')).toBe(false);
    expect(snap.projects.some((p) => p.id === 'p1')).toBe(true);

    expect(() => parseAndValidateBackup('{not-json')).toThrow(/valid JSON/i);
    expect(() => parseAndValidateBackup(JSON.stringify({ app: 'Other', version: 1 }))).toThrow(/Dashpie/);
    expect(() => parseAndValidateBackup(JSON.stringify({ app: 'Dashpie', version: 99 }))).toThrow(/version/i);
  });

  it('ranks global search across projects, tasks, and notes', async () => {
    await repo.createProject({ name: 'Android Build', description: 'Capacitor APK' });
    await repo.createTask({ title: 'Test Android keyboard' });
    await repo.createNote({ title: 'Release notes', body: 'Mentioned android signing setup' });

    const snap = await repo.getSnapshot();
    const hits = searchWorkspace('android', snap);
    expect(hits).toHaveLength(3);
    expect(hits[0].kind).toBe('project');
  });

  it('sanitizes dangerous Markdown URLs and parses blocks safely', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeUrl('https://github.com/dafi121207-rgb/dashpie')).toBe(
      'https://github.com/dafi121207-rgb/dashpie',
    );

    const blocks = parseMarkdown('# Title\n\n- [x] Done\n- [ ] Open\n\n[click](javascript:evil())');
    expect(blocks[0].type).toBe('heading');
    expect(blocks[1].type).toBe('list');
    expect(blocks[2].type).toBe('paragraph');
    if (blocks[2].type === 'paragraph') {
      expect(blocks[2].children[0]).toEqual({ type: 'text', text: 'click' });
    }
  });

  it('classifies deadlines and derives honest sync status', async () => {
    const fixedNow = new Date(2026, 11, 29);
    expect(classifyDeadline('2026-12-28', false, fixedNow)).toBe('overdue');
    expect(classifyDeadline('2026-12-31', false, fixedNow)).toBe('due-soon');
    expect(classifyDeadline('2027-01-20', false, fixedNow)).toBe('upcoming');
    expect(classifyDeadline('2026-12-28', true, fixedNow)).toBe('done');

    const snap = await repo.getSnapshot();
    expect(deriveSyncStatus(snap, true).status).toBe('local-only');
    expect(deriveSyncStatus(snap, false).status).toBe('offline');
  });
});
