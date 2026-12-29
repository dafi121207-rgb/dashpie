import Dexie, { type Table } from 'dexie';
export type Project = {id:string; name:string; description:string; status:string; priority:string; dueDate:string; updatedAt:number; archived?:boolean};
export type Task = {id:string; title:string; status:'Todo'|'Doing'|'Done'; priority:string; projectId?:string; dueDate:string; updatedAt:number};
export type Note = {id:string; title:string; body:string; updatedAt:number};
export type Widget = {id:string; type:string; title:string; visible:boolean; order:number; size:'small'|'wide'};
class DashpieDB extends Dexie { projects!:Table<Project,string>; tasks!:Table<Task,string>; notes!:Table<Note,string>; widgets!:Table<Widget,string>; constructor(){super('dashpie-local');this.version(1).stores({projects:'id, status, priority, updatedAt',tasks:'id, status, projectId, dueDate, updatedAt',notes:'id, updatedAt',widgets:'id, order'});} }
export const db=new DashpieDB();
export const uid=()=>crypto.randomUUID();
