import { defaultDb } from '../repositories/db';
import { WorkspaceRepository } from '../repositories/workspaceRepository';
import { LocalOnlySyncAdapter } from './syncAdapter';

export const workspaceService = new WorkspaceRepository(defaultDb);
export const syncAdapter = new LocalOnlySyncAdapter();
