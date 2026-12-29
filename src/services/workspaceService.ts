import { defaultDb } from '../repositories/db';
import { WorkspaceRepository } from '../repositories/workspaceRepository';
import { CloudSyncAdapter } from './cloudSync';
import { SyncConflictRepository } from '../repositories/syncConflictRepository';

export const workspaceService = new WorkspaceRepository(defaultDb);
export const syncAdapter = new CloudSyncAdapter(defaultDb);
export const syncConflictService = new SyncConflictRepository(defaultDb);
