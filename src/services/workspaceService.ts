import { defaultDb } from '../repositories/db';
import { WorkspaceRepository } from '../repositories/workspaceRepository';
import { CloudSyncAdapter } from './cloudSync';

export const workspaceService = new WorkspaceRepository(defaultDb);
export const syncAdapter = new CloudSyncAdapter(defaultDb);
