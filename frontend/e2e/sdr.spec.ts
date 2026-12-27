import { expect, test, type Page, type Route } from '@playwright/test';

interface MockWorkspaceState {
  accounts: Array<Record<string, unknown>>;
  qualifications: Array<Record<string, unknown>>;
  touchStatus: 'pending_approval' | 'approved' | 'rejected' | 'sent';
  approvalStatus: 'pending' | 'approved' | 'rejected';
  backgroundJobs: Array<Record<string, unknown>>;
  metrics: Record<string, number>;
}

function createInitialState(): MockWorkspaceState {
  return {
    accounts: [
      {
        id: 'acc-1',
        name: 'Helios Cloud Systems',
        domain: 'helioscloud.io',
        industry: 'Cloud Infrastructure',
        employee_count: 340,
        annual_revenue_usd: 48_000_000,
        headquarters: 'Austin, TX',
        tech_stack: ['Salesforce', 'Snowflake'],
        icp_fit_score: 88,
        signal_score: 72,
        research_summary: 'Series B cloud infrastructure leader expanding outbound GTM.',
        status: 'active',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
    qualifications: [
      {
        id: 'qual-1',
        account_id: 'acc-1',
        contact_id: 'cnt-1',
        icp_score: 88,
        intent_tier: 'high',
        grade: 'A',
        bant: {
          budget: 'Series B GTM automation budget allocated',
          authority: 'VP of Revenue Operations',
          need: 'Outbound personalization & CRM hygiene',
          timeline: 'Q2 pilot rollout',
        },
        meddic: {
          metrics: '35% SQL conversion lift',
          economic_buyer: 'Elena Rostova',
          decision_criteria: 'Self-hosted PII redaction & audit trail',
          decision_process: '30-day pilot with RevOps sign-off',
          identify_pain: 'Manual prospect research and stale CRM deals',
          champion: 'Elena Rostova',
        },
        rubric_breakdown: [],
        evidence_citations: [
          {
            signal_id: 'sig-1',
            signal_type: 'funding',
            title: 'Closed $42M Series B',
            source_url: 'https://news.helioscloud.io/series-b',
            excerpt: 'Doubling outbound revenue team across North America.',
            confidence: 0.95,
          },
        ],
        rationale: 'Strong Series B expansion signals aligned with core enterprise ICP.',
        llm_provider: 'mock',
        llm_model: 'deterministic-sdr-v1',
        pii_redacted: false,
        created_by: 'manager@acme-sdr.local',
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    touchStatus: 'pending_approval',
    approvalStatus: 'pending',
    backgroundJobs: [],
    metrics: {
      http_requests_total: 24,
      llm_calls_total: 4,
      touches_sent_total: 0,
      replies_classified_total: 1,
      crm_sync_jobs_total: 1,
      background_jobs_total: 0,
    },
  };
}

async function fulfillJson(route: Route, data: unknown, status = 200) {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(data),
  });
}

async function installMockSdrApi(page: Page) {
  const state = createInitialState();

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();

    if (path === '/api/v1/health') {
      return fulfillJson(route, {
        status: 'ok',
        service: 'ai-sdr',
        app_name: 'AI SDR',
        version: '1.1.0',
        environment: 'test',
        llm_provider: 'mock',
        database: 'ok',
      });
    }

    if (path === '/api/v1/auth/login' && method === 'POST') {
      return fulfillJson(route, {
        access_token: 'e2e.jwt.token',
        token_type: 'bearer',
        expires_in: 3600,
        actor: {
          email: 'manager@acme-sdr.local',
          role: 'sales_manager',
          auth_method: 'bearer_token',
        },
      });
    }

    if (path === '/api/v1/overview') {
      return fulfillJson(route, {
        accounts_total: state.accounts.length,
        suppressed_accounts: 1,
        signals_total: 7,
        contacts_active: 3,
        contacts_suppressed: 1,
        active_suppressions: 1,
        qualifications_total: state.qualifications.length,
        high_intent_leads: state.qualifications.length,
        avg_icp_score: 88.0,
        sequences_total: 1,
        touches_pending_approval: state.touchStatus === 'pending_approval' ? 1 : 0,
        touches_approved: state.touchStatus === 'approved' ? 1 : 0,
        touches_sent: state.touchStatus === 'sent' ? 1 : 0,
        touches_blocked: 0,
        deals_open: 2,
        avg_hygiene_score: 84.5,
        hygiene_issues_open: 2,
        pending_merges: 1,
        pending_approvals: state.approvalStatus === 'pending' ? 1 : 0,
        audit_events_total: 9,
      });
    }

    if (path === '/api/v1/prospecting/accounts' && method === 'GET') {
      return fulfillJson(route, state.accounts);
    }

    if (path === '/api/v1/prospecting/accounts' && method === 'POST') {
      const payload = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      const created = {
        id: `acc-${state.accounts.length + 1}`,
        name: String(payload.name ?? 'New Account'),
        domain: String(payload.domain ?? 'newaccount.io'),
        industry: String(payload.industry ?? 'SaaS'),
        employee_count: Number(payload.employee_count ?? 250),
        annual_revenue_usd: 25_000_000,
        headquarters: 'San Francisco, CA',
        tech_stack: Array.isArray(payload.tech_stack) ? payload.tech_stack : ['Salesforce'],
        icp_fit_score: 86,
        signal_score: 60,
        research_summary: null,
        status: 'active',
        created_at: '2026-12-02T00:00:00Z',
        updated_at: '2026-12-02T00:00:00Z',
      };
      state.accounts = [created, ...state.accounts];
      return fulfillJson(route, created, 201);
    }

    if (path === '/api/v1/prospecting/contacts') {
      return fulfillJson(route, [
        {
          id: 'cnt-1',
          account_id: 'acc-1',
          first_name: 'Elena',
          last_name: 'Rostova',
          email: 'elena.rostova@helioscloud.io',
          title: 'VP of Revenue Operations',
          seniority: 'vp',
          department: 'RevOps',
          phone: '+1-512-555-0142',
          linkedin_url: '',
          do_not_contact: false,
          opt_out_reason: null,
          status: 'active',
          merged_into_id: null,
          crm_external_id: 'sf-9001',
          is_suppressed: false,
          suppression_reason: null,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        },
      ]);
    }

    if (path === '/api/v1/prospecting/suppressions') {
      return fulfillJson(route, [
        {
          id: 'sup-1',
          scope: 'domain',
          value: 'apexrival.io',
          reason: 'Direct competitor exclusion policy',
          source: 'compliance_blocklist',
          active: true,
          created_by: 'manager@acme-sdr.local',
          created_at: '2026-12-01T00:00:00Z',
        },
      ]);
    }

    if (path === '/api/v1/retrieval/documents') {
      return fulfillJson(route, [
        {
          id: 'doc-1',
          account_id: null,
          source_type: 'case_study',
          source_ref_id: null,
          title: 'Series B Cloud Observability Case Study',
          content: '38% SQL lift with Snowflake GTM signals.',
          source_url: 'https://acme-sdr.local/cases/1',
          embedding_dim: 384,
          created_by: 'manager@acme-sdr.local',
          created_at: '2026-12-01T00:00:00Z',
        },
      ]);
    }

    if (path === '/api/v1/retrieval/search' && method === 'POST') {
      return fulfillJson(route, [
        {
          chunk: {
            id: 'doc-1',
            account_id: null,
            source_type: 'case_study',
            source_ref_id: null,
            title: 'Series B Cloud Observability Case Study',
            content: '38% SQL lift with Snowflake GTM signals.',
            source_url: 'https://acme-sdr.local/cases/1',
            embedding_dim: 384,
            created_by: 'manager@acme-sdr.local',
            created_at: '2026-12-01T00:00:00Z',
          },
          score: 0.86,
        },
      ]);
    }

    if (path === '/api/v1/qualification/records') {
      return fulfillJson(route, state.qualifications);
    }

    if (path === '/api/v1/qualification/evaluate' && method === 'POST') {
      const payload = (request.postDataJSON() ?? {}) as Record<string, unknown>;
      const evaluated = {
        id: `qual-${state.qualifications.length + 1}`,
        account_id: String(payload.account_id ?? 'acc-1'),
        contact_id: payload.contact_id ?? null,
        icp_score: 91,
        intent_tier: 'high',
        grade: 'A',
        bant: {
          budget: 'Approved Q2 outbound automation pilot budget',
          authority: 'VP Revenue Operations',
          need: 'Eliminate manual CRM hygiene bottlenecks',
          timeline: 'Q2 launch',
        },
        meddic: {
          metrics: '25% SQL conversion recovery',
          economic_buyer: 'VP Revenue Operations',
          decision_criteria: 'Auditability and deterministic HITL gates',
          decision_process: 'RevOps + Security review',
          identify_pain: 'Manual CRM hygiene drag on pipeline velocity',
          champion: 'RevOps Leadership',
        },
        rubric_breakdown: [],
        evidence_citations: [
          {
            signal_id: 'sig-2',
            signal_type: 'hiring',
            title: 'Hiring Enterprise SDR Team Lead',
            source_url: 'https://careers.example.io/sdr-lead',
            excerpt: 'Scaling outbound pipeline motion.',
            confidence: 0.92,
          },
        ],
        rationale: 'High-conviction Grade A ICP fit backed by discovery notes and hiring signals.',
        llm_provider: 'mock',
        llm_model: 'deterministic-sdr-v1',
        pii_redacted: false,
        created_by: 'manager@acme-sdr.local',
        created_at: '2026-12-02T00:00:00Z',
      };
      state.qualifications = [evaluated, ...state.qualifications];
      return fulfillJson(route, evaluated, 201);
    }

    if (path === '/api/v1/sequences') {
      const seqStatus =
        state.touchStatus === 'sent'
          ? 'completed'
          : state.touchStatus === 'approved'
            ? 'active'
            : 'pending_approval';
      return fulfillJson(route, [
        {
          id: 'seq-1',
          name: 'Helios Q2 Outbound Sequence',
          account_id: 'acc-1',
          contact_id: 'cnt-1',
          channel: 'email',
          goal: 'Schedule 15-minute discovery workflow review',
          status: seqStatus,
          created_by: 'sdr@acme-sdr.local',
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
          touches: [
            {
              id: 'touch-1',
              sequence_id: 'seq-1',
              step_number: 1,
              delay_days: 0,
              channel: 'email',
              subject: 'Quick question on Helios Cloud Systems',
              body: "Hi Elena,\n\nSaw the Series B announcement.\n\nReply 'UNSUBSCRIBE' to opt out.",
              unsubscribe_footer_included: true,
              cited_signal_ids: ['sig-1'],
              grounded_facts: ['FUNDING: Closed $42M Series B'],
              status: state.touchStatus,
              approval_id: 'app-1',
              llm_provider: 'mock',
              llm_model: 'deterministic-sdr-v1',
              pii_redacted: false,
              approved_by:
                state.touchStatus === 'approved' || state.touchStatus === 'sent'
                  ? 'manager@acme-sdr.local'
                  : null,
              approved_at:
                state.touchStatus === 'approved' || state.touchStatus === 'sent'
                  ? '2026-12-02T00:05:00Z'
                  : null,
              scheduled_for: null,
              sent_at: state.touchStatus === 'sent' ? '2026-12-02T00:06:00Z' : null,
              delivery_provider: state.touchStatus === 'sent' ? 'mock' : null,
              provider_message_id: state.touchStatus === 'sent' ? 'mock-msg-9042' : null,
              created_at: '2026-12-01T00:00:00Z',
            },
          ],
        },
      ]);
    }

    if (path === '/api/v1/sequences/touches/touch-1/send' && method === 'POST') {
      state.touchStatus = 'sent';
      state.metrics.touches_sent_total += 1;
      return fulfillJson(route, {
        id: 'touch-1',
        sequence_id: 'seq-1',
        step_number: 1,
        delay_days: 0,
        channel: 'email',
        subject: 'Quick question on Helios Cloud Systems',
        body: "Hi Elena,\n\nSaw the Series B announcement.\n\nReply 'UNSUBSCRIBE' to opt out.",
        unsubscribe_footer_included: true,
        cited_signal_ids: ['sig-1'],
        grounded_facts: ['FUNDING: Closed $42M Series B'],
        status: 'sent',
        approval_id: 'app-1',
        llm_provider: 'mock',
        llm_model: 'deterministic-sdr-v1',
        pii_redacted: false,
        approved_by: 'manager@acme-sdr.local',
        approved_at: '2026-12-02T00:05:00Z',
        scheduled_for: null,
        sent_at: '2026-12-02T00:06:00Z',
        delivery_provider: 'mock',
        provider_message_id: 'mock-msg-9042',
        created_at: '2026-12-01T00:00:00Z',
      });
    }

    if (path === '/api/v1/sequences/replies') {
      return fulfillJson(route, []);
    }

    if (path === '/api/v1/crm/deals') {
      return fulfillJson(route, [
        {
          id: 'deal-1',
          external_id: 'sf-opp-101',
          account_id: 'acc-1',
          primary_contact_id: 'cnt-1',
          name: 'Helios Cloud Pilot',
          stage: 'proposal',
          amount_usd: 64_000,
          close_date: '2026-12-28',
          owner_email: 'manager@acme-sdr.local',
          next_step: 'Deliver security architecture brief.',
          last_activity_at: '2026-12-01T00:00:00Z',
          hygiene_score: 100,
          hygiene_issues: [],
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        },
      ]);
    }

    if (
      path === '/api/v1/crm/hygiene/duplicates' ||
      path === '/api/v1/crm/webhooks' ||
      path === '/api/v1/crm/sync/jobs'
    ) {
      return fulfillJson(route, []);
    }

    if (path === '/api/v1/workers/jobs') {
      return fulfillJson(route, state.backgroundJobs);
    }

    if (path === '/api/v1/workers/jobs/crm_hygiene_sweep/run' && method === 'POST') {
      const job = {
        id: `job-${state.backgroundJobs.length + 1}`,
        job_type: 'crm_hygiene_sweep',
        execution_mode: 'inline',
        status: 'completed',
        celery_task_id: null,
        result_json: { deals_checked: 2, deals_flagged: 0, avg_hygiene_score: 92.5 },
        error_message: null,
        requested_by: 'manager@acme-sdr.local',
        created_at: '2026-12-02T00:00:00Z',
        completed_at: '2026-12-02T00:00:01Z',
      };
      state.backgroundJobs = [job, ...state.backgroundJobs];
      state.metrics.background_jobs_total += 1;
      return fulfillJson(route, job, 201);
    }

    if (path === '/api/v1/metrics') {
      return fulfillJson(route, state.metrics);
    }

    if (path === '/api/v1/audit/approvals') {
      return fulfillJson(route, [
        {
          id: 'app-1',
          entity_type: 'sequence_touch',
          entity_id: 'touch-1',
          action_requested: 'send_outbound_touch',
          summary: 'Step 1 (email) to Elena Rostova at Helios Cloud Systems',
          risk_level: 'medium',
          status: state.approvalStatus,
          requested_by: 'sdr@acme-sdr.local',
          decided_by: state.approvalStatus === 'pending' ? null : 'manager@acme-sdr.local',
          decision_notes:
            state.approvalStatus === 'pending' ? null : 'approved in Sequences workspace',
          created_at: '2026-12-01T00:00:00Z',
          decided_at: state.approvalStatus === 'pending' ? null : '2026-12-02T00:05:00Z',
        },
      ]);
    }

    if (path === '/api/v1/audit/approvals/app-1/decide' && method === 'POST') {
      const payload = (request.postDataJSON() ?? {}) as { decision?: 'approved' | 'rejected' };
      const decision = payload.decision === 'rejected' ? 'rejected' : 'approved';
      state.approvalStatus = decision;
      state.touchStatus = decision;
      return fulfillJson(route, {
        id: 'app-1',
        entity_type: 'sequence_touch',
        entity_id: 'touch-1',
        action_requested: 'send_outbound_touch',
        summary: 'Step 1 (email) to Elena Rostova at Helios Cloud Systems',
        risk_level: 'medium',
        status: decision,
        requested_by: 'sdr@acme-sdr.local',
        decided_by: 'manager@acme-sdr.local',
        decision_notes: `${decision} in Sequences workspace`,
        created_at: '2026-12-01T00:00:00Z',
        decided_at: '2026-12-02T00:05:00Z',
      });
    }

    if (path === '/api/v1/audit/events') {
      return fulfillJson(route, [
        {
          id: 'ev-1',
          sequence_no: 1,
          event_type: 'seed.demo_loaded',
          actor_email: 'manager@acme-sdr.local',
          actor_role: 'sales_manager',
          entity_type: 'workspace',
          entity_id: 'ai-sdr-demo',
          action: 'seeded',
          details_json: {},
          prev_hash: 'GENESIS',
          event_hash: 'abcdef1234567890abcdef1234567890abcdef12',
          created_at: '2026-12-01T00:00:00Z',
        },
      ]);
    }

    if (path === '/api/v1/audit/verify') {
      return fulfillJson(route, {
        valid: true,
        total_events: 9,
        head_hash: 'abcdef1234567890abcdef1234567890abcdef12',
        broken_sequence_no: null,
        message: 'All 9 audit events verified intact.',
      });
    }

    if (path === '/api/v1/audit/pii-preview' && method === 'POST') {
      return fulfillJson(route, {
        redacted_text: 'Reach Elena at [REDACTED_EMAIL] or [REDACTED_PHONE].',
        findings: [
          { category: 'email', count: 1, placeholder: '[REDACTED_EMAIL]' },
          { category: 'phone', count: 1, placeholder: '[REDACTED_PHONE]' },
        ],
        total_redactions: 2,
      });
    }

    return fulfillJson(route, {});
  });
}

test.describe('AI SDR End-to-End Operations', () => {
  test('renders overview dashboard KPIs, pending HITL summary, and JWT sign-in', async ({
    page,
  }) => {
    await installMockSdrApi(page);
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'AI SDR', exact: true })).toBeVisible();
    await expect(page.getByText('API Healthy (mock)')).toBeVisible();
    await expect(page.getByText('Target Accounts & Signals')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Lead Qualification' })).toBeVisible();
    await expect(page.getByText('Outbound Approval Gate')).toBeVisible();
    await expect(page.getByText('CRM Hygiene Score')).toBeVisible();
    await expect(
      page.getByText('Step 1 (email) to Elena Rostova at Helios Cloud Systems'),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('dialog', { name: 'Sign In with JWT' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign In Now' }).click();
    await expect(page.getByText('JWT: manager@acme-sdr.local')).toBeVisible();
  });

  test('supports prospecting account creation, semantic search, and ICP lead qualification', async ({
    page,
  }) => {
    await installMockSdrApi(page);
    await page.goto('/');

    await page.getByRole('button', { name: 'Prospecting' }).click();
    await expect(page.getByRole('heading', { name: 'Helios Cloud Systems' })).toBeVisible();

    await page.getByPlaceholder('Company Name').fill('Northstar AI');
    await page.getByPlaceholder('Domain (e.g. acme.io)').fill('northstar.ai');
    await page.getByRole('button', { name: 'Create Account' }).click();

    await expect(page.getByRole('status')).toContainText('Created target account Northstar AI.');
    await expect(page.getByRole('heading', { name: 'Northstar AI' })).toBeVisible();

    await page.getByPlaceholder(/Semantic query/i).fill('Snowflake SQL lift');
    await page.getByRole('button', { name: 'Search Evidence' }).click();
    await expect(page.getByText(/86% match/i)).toBeVisible();

    await page.getByRole('button', { name: 'Qualification' }).click();
    await expect(page.getByText('Run Rubric ICP & BANT/MEDDIC Qualification')).toBeVisible();
    await page.getByRole('button', { name: 'Evaluate Lead' }).click();

    await expect(page.getByRole('status')).toContainText(
      'Evaluated lead: ICP 91/100 (Grade A, high intent).',
    );
    await expect(page.getByText('Qualification Scorecards (2)')).toBeVisible();
    await expect(page.getByText('Hiring Enterprise SDR Team Lead')).toBeVisible();
  });

  test('enforces manager-gated sequence HITL approval before outbound dispatch', async ({
    page,
  }) => {
    await installMockSdrApi(page);
    await page.goto('/');

    await page.getByRole('button', { name: 'Sequences & Approvals' }).click();
    await expect(page.getByText('Quick question on Helios Cloud Systems')).toBeVisible();

    // Switch to SDR role: manager approval controls must be hidden
    await page.getByLabel('Actor Role').selectOption('sdr');
    await expect(page.getByRole('button', { name: /^Approve$/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Send Touch/ })).toHaveCount(0);

    // Switch back to Sales Manager: approve touch, then dispatch it
    await page.getByLabel('Actor Role').selectOption('sales_manager');
    await page.getByRole('button', { name: /^Approve$/ }).click();
    await expect(page.getByRole('status')).toContainText('Touch approved.');

    const sendButton = page.getByRole('button', { name: 'Send Touch' });
    await expect(sendButton).toBeVisible();
    await sendButton.click();

    await expect(page.getByRole('status')).toContainText('Sent touch via mock (mock-msg-9042).');
    await expect(page.getByText(/Dispatched via mock .* mock-msg-9042/)).toBeVisible();
  });

  test('verifies SHA-256 audit chain integrity, PII scrubbing, and worker sweep execution', async ({
    page,
  }) => {
    await installMockSdrApi(page);
    await page.goto('/');

    await page.getByRole('button', { name: 'Audit & Guardrails' }).click();
    await expect(page.getByText('Immutable SHA-256 Audit Trail (1)')).toBeVisible();

    await page.getByRole('button', { name: 'Verify Hash Chain' }).click();
    await expect(page.getByRole('status')).toContainText('All 9 audit events verified intact.');
    await expect(
      page.getByText('All 9 audit events verified intact. (head: abcdef1234567890...)'),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Test Cloud PII Scrubbing' }).click();
    await expect(page.getByText('Scrubbed Output (2 redaction(s)):')).toBeVisible();
    await expect(
      page.getByText('Reach Elena at [REDACTED_EMAIL] or [REDACTED_PHONE].'),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Run CRM Hygiene Sweep' }).click();
    await expect(page.getByRole('status')).toContainText(
      'Worker crm_hygiene_sweep (inline): completed',
    );
    await expect(page.getByText('crm_hygiene_sweep [inline]')).toBeVisible();
  });
});
