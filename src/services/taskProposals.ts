import { dashpieAuth } from './supabaseAuth';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export type TaskProposalStatus =
  | 'pending'
  | 'applied'
  | 'rejected'
  | 'expired'
  | 'conflict'
  | 'failed';

export interface TaskProposal {
  id: string;
  operation: 'task.create' | 'task.update';
  entity_id: string | null;
  result_entity_id: string | null;
  base_version: number;
  payload_json: Record<string, unknown>;
  oauth_client_id: string;
  status: TaskProposalStatus;
  expires_at: string;
  created_at: string;
  decided_at: string | null;
  applied_at: string | null;
}

export interface TaskProposalDecision {
  proposal_id: string;
  status: TaskProposalStatus;
  entity_id?: string | null;
  error_code?: string | null;
  duplicate: boolean;
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error('Supabase belum dikonfigurasi.');
  }

  const session = await dashpieAuth.restoreSession();
  if (!session?.access_token) {
    throw new Error('Sesi owner Dashpie tidak ditemukan. Silakan masuk kembali.');
  }

  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });

  const payload = await response.json().catch(() => ({})) as {
    message?: string;
    details?: string;
    hint?: string;
  };

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error('Sesi ini tidak memiliki hak untuk meninjau proposal MCP.');
    }
    throw new Error(payload.message ?? `Permintaan proposal gagal (${response.status}).`);
  }

  return payload as T;
}

export async function listTaskProposals(): Promise<TaskProposal[]> {
  const result = await rpc<{ proposals?: TaskProposal[] }>(
    'dashpie_list_task_proposals',
    { p_limit: 50 },
  );

  if (!Array.isArray(result.proposals)) {
    throw new Error('Respons daftar proposal tidak valid.');
  }

  return result.proposals;
}

export async function decideTaskProposal(
  proposalId: string,
  decision: 'approve' | 'reject',
  deviceId: string,
): Promise<TaskProposalDecision> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(proposalId)) {
    throw new Error('ID proposal tidak valid.');
  }

  if (typeof deviceId !== 'string' || deviceId.trim().length < 8 || deviceId.trim().length > 128) {
    throw new Error('Perangkat Dashpie yang aktif tidak valid. Silakan sinkronkan ulang perangkat ini.');
  }

  return rpc<TaskProposalDecision>('dashpie_decide_task_proposal', {
    p_proposal_id: proposalId,
    p_decision: decision,
    p_device_id: deviceId.trim(),
  });
}
