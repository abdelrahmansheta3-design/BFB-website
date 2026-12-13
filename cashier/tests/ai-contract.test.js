import { describe, it, expect } from 'vitest';
import { nextStatus, validateEvent, sign, verify, agentStatus, agentStats, CONTRACT_VERSION } from '../supabase/functions/_shared/ai-contract.js';

describe('status transitions', () => {
  it('normal path', () => {
    expect(nextStatus('queued', 'job.dispatched')).toEqual({ ok: true, status: 'dispatched' });
    expect(nextStatus('dispatched', 'job.started').status).toBe('running');
    expect(nextStatus('running', 'job.progress').status).toBe('running');
    expect(nextStatus('running', 'job.completed').status).toBe('succeeded');
  });
  it('terminal states are final', () => {
    expect(nextStatus('succeeded', 'job.started').ok).toBe(false);
    expect(nextStatus('cancelled', 'job.completed').ok).toBe(false);
  });
  it('unknown event', () => expect(nextStatus('queued', 'job.exploded').error).toBe('unknown_event_type'));
});

describe('event validation', () => {
  const base = { contract: CONTRACT_VERSION, event_id: 'evt-12345678', type: 'job.progress' };
  it('accepts a minimal valid event', () => expect(validateEvent(base)).toEqual([]));
  it('requires the contract version and an idempotency key', () => {
    expect(validateEvent({ ...base, contract: 'v0' }).join()).toMatch(/contract/);
    expect(validateEvent({ ...base, event_id: 'x' }).join()).toMatch(/event_id/);
  });
  it('sources must be real http(s) links', () => {
    expect(validateEvent({ ...base, sources: [{ url: 'javascript:alert(1)' }] }).join()).toMatch(/sources/);
    expect(validateEvent({ ...base, sources: [{ url: 'https://gulfnews.com/x' }] })).toEqual([]);
  });
  it('approval requests must carry the exact content', () => {
    expect(validateEvent({ ...base, type: 'approval.requested', approval: { action: 'send_sales_email' } }).join()).toMatch(/content/);
  });
  it('failures must carry an error code', () => {
    expect(validateEvent({ ...base, type: 'job.failed' }).join()).toMatch(/error.code/);
  });
  it('cost must be a non-negative number or null', () => {
    expect(validateEvent({ ...base, usage: { cost_usd: -1 } }).join()).toMatch(/cost_usd/);
    expect(validateEvent({ ...base, usage: { cost_usd: null } })).toEqual([]);
  });
});

describe('HMAC signatures', () => {
  const secret = 'test-secret'; const body = '{"a":1}'; const now = 1_800_000_000;
  it('round-trips', async () => {
    const s = await sign(secret, String(now), body);
    expect(await verify(secret, String(now), body, s, now)).toEqual({ ok: true });
  });
  it('rejects tampered bodies, wrong secrets, old timestamps and a missing secret', async () => {
    const s = await sign(secret, String(now), body);
    expect((await verify(secret, String(now), '{"a":2}', s, now)).ok).toBe(false);
    expect((await verify('other', String(now), body, s, now)).ok).toBe(false);
    expect((await verify(secret, String(now - 301), body, await sign(secret, String(now - 301), body), now)).error).toBe('stale_or_missing_timestamp');
    expect((await verify('', String(now), body, s, now)).error).toBe('secret_not_configured');
  });
});

describe('agent status comes only from records', () => {
  const a = { id: 'x', workflow_url: 'https://n8n/x', enabled: true, paused: false };
  const now = Date.parse('2026-12-13T12:00:00Z');
  it('not configured / offline / paused', () => {
    expect(agentStatus({ ...a, workflow_url: null })).toBe('not_configured');
    expect(agentStatus({ ...a, enabled: false })).toBe('offline');
    expect(agentStatus({ ...a, paused: true })).toBe('paused');
  });
  it('working, awaiting approval, scheduled, error, idle', () => {
    expect(agentStatus(a, [{ agent_id: 'x', status: 'running' }])).toBe('working');
    expect(agentStatus(a, [], [{ agent_id: 'x', status: 'pending' }])).toBe('awaiting_approval');
    expect(agentStatus(a, [{ agent_id: 'x', status: 'queued' }])).toBe('scheduled');
    expect(agentStatus(a, [{ agent_id: 'x', status: 'failed', finished_at: '2026-12-13T11:00:00Z' }], [], now)).toBe('error');
    expect(agentStatus(a, [{ agent_id: 'x', status: 'failed', finished_at: '2026-12-10T11:00:00Z' }], [], now)).toBe('idle');
    expect(agentStatus(a, [])).toBe('idle');
  });
  it('stats keep unknown cost as null', () => {
    const s = agentStats([{ agent_id: 'x', status: 'succeeded', created_at: '2026-12-13T08:00:00Z', cost_actual_usd: null, cost_estimated_usd: null }], 'x', new Date('2026-12-13T12:00:00Z'));
    expect(s.completed_today).toBe(1); expect(s.cost_today_usd).toBeNull(); expect(s.success_rate).toBe(1);
  });
});

describe('records and sub-tasks (v1.1, additive)', async () => {
  const { validateEvent, validateSubtask } = await import('../supabase/functions/_shared/ai-contract.js');
  const base = { contract: 'bfb.ai.v1', event_id: 'evt-12345678', type: 'job.progress' };
  it('accepts events with valid records and old events without them', () => {
    expect(validateEvent(base)).toEqual([]);
    expect(validateEvent({ ...base, records: [{ kind: 'lead', key: 'a@b.ae', data: { email: 'a@b.ae' }, sources: [{ url: 'https://x.ae' }] }] })).toEqual([]);
  });
  it('rejects bad records', () => {
    expect(validateEvent({ ...base, records: {} }).join()).toMatch(/records: array/);
    expect(validateEvent({ ...base, records: [{ kind: 'Lead!' }] }).join()).toMatch(/kind/);
    expect(validateEvent({ ...base, records: [{ kind: 'lead', data: [] }] }).join()).toMatch(/data: object/);
    expect(validateEvent({ ...base, records: [{ kind: 'lead', sources: [{ url: 'javascript:x' }] }] }).join()).toMatch(/sources/);
    expect(validateEvent({ ...base, records: Array.from({ length: 201 }, () => ({ kind: 'note' })) }).join()).toMatch(/200/);
  });
  it('validates sub-task requests', () => {
    expect(validateSubtask({ contract: 'bfb.ai.v1', agent_id: 'lead_generation', message: 'find 5' })).toEqual([]);
    expect(validateSubtask({ contract: 'bfb.ai.v1', agent_id: 'DROP', message: '' }).length).toBe(2);
  });
});
