# SEO Operations Lifecycle

## 1. Purpose

The SEO Operations Lifecycle keeps DigiMind SEO Suite aligned with business outcomes and prevents feature work from drifting into isolated experiments. It provides a shared framework for every project, workflow, agent, and service so the platform remains disciplined, commercial, and multi-project by design.

## 2. Core Principle

No feature can be added unless it belongs to a stage of the SEO Operations Lifecycle.

## 3. Lifecycle Overview

DigiMind SEO Suite is a commercial AI-powered SEO operating system for multiple organizations and multiple projects. Every workflow must follow this lifecycle from initial goals through continuous learning.

- Business Goals
- Planning
- Discovery
- Qualification
- Strategy
- Execution
- Human Approval
- Monitoring
- Reporting
- Optimization
- Continuous Learning

## 4. Stage Details

### Business Goals

- Purpose: Define the commercial and SEO objectives for the project.
- Inputs: Business context, target market, expected outcomes, and success metrics.
- Outputs: Project goals, priority keywords, target geography, and measurable success criteria.
- Responsible Agents: PlannerAgent, ProjectService.
- Services Used: ProjectService, SeoGoalsService.
- Human Approval Required: No.

## 11. Operational Orchestration Traversal

Planning
↓
Discovery
↓
Qualification
↓
Strategy
↓
Execution
↓
Approval
↓
Monitoring
↓
Recovery
↓
Reporting
↓
Optimization

OperationalOrchestratorService coordinates this traversal, records the OperationalRun, pauses resumably at approval, and delegates recovery evaluation without automatic retry.

### Planning

- Purpose: Convert business goals into an initial SEO operating plan.
- Inputs: Project profile, SEO goals, target audience, and market context.
- Outputs: Planning summary, monthly targets, weekly roadmap, and recommended next actions.
- Responsible Agents: PlannerAgent.
- Services Used: SeoGoalsService, ProjectService.
- Human Approval Required: No.

### Discovery

- Purpose: Identify relevant opportunities, content targets, and link prospects.
- Inputs: Project goals, target keywords, industry context, and competitor signals.
- Outputs: Discovery categories, search query templates, and opportunity directions.
- Responsible Agents: OpportunityDiscoveryEngine.
- Services Used: Discovery engine and project context data.
- Human Approval Required: No.

### Qualification

- Purpose: Evaluate discovered opportunities for relevance, value, and risk before any prospect is saved.
- Inputs: Discovery output, project context, qualification rules, and duplicate checks.
- Outputs: Qualified, review, and rejected opportunity decisions with risk notes and reasons.
- Responsible Agents: QualificationService.
- Services Used: QualificationService, ProspectService, ProspectScoringService.
- Human Approval Required: No.

### Strategy / Execution Preparation

- Purpose: Turn qualified prospects into actionable work items that are ready for the existing task and approval pipeline.
- Inputs: Qualified prospects, prospect scores, project context, and task rules.
- Outputs: Task recommendations, deduplicated actions, and approval-ready task records.
- Responsible Agents: ProspectTaskGenerationService.
- Services Used: ProspectTaskGenerationService, TaskService, ApprovalService, WorkerRegistry.
- Human Approval Required: Yes, for sensitive outreach and directory/guest-post actions.

### Strategy

- Purpose: Turn qualified opportunities into an actionable execution strategy.
- Inputs: Planned targets, discovery findings, scoring results, and project goals.
- Outputs: Recommended execution plan, content strategy, outreach strategy, and next-best actions.
- Responsible Agents: PlannerAgent, workflow orchestration layer.
- Services Used: ReportingService, workflow engine, project and goal services.
- Human Approval Required: No.

### Execution

- Purpose: Perform approved SEO actions in a controlled and deterministic way.
- Inputs: Approved strategy, project context, and actionable tasks.
- Outputs: Completed tasks, generated artifacts, and execution records.
- Responsible Agents: WorkflowEngine, TaskExecutionService, task-specific agents and services.
- Services Used: TaskExecutionService, WorkerRegistry, WorkflowEngine, task and approval services.
- Human Approval Required: Yes, for risky or external actions.

Execution follows the approval gate: a task is loaded, mapped to the correct worker, checked against the approval decision, and only then dispatched. Pending or rejected approval states remain blocked; approved sensitive tasks proceed to the correct local worker.

### Monitoring

- Purpose: Preserve an auditable execution trail and interpret operational health.
- Inputs: Execution records, approved and blocked attempts, retry metadata, and task outcomes.
- Outputs: Execution history, health states, retryable issues, and operational summaries.
- Responsible Services: ExecutionTrackingService, ExecutionMonitoringService, ReportingService.
- Human Approval Required: No.

Monitoring consumes the append-only execution audit trail to determine whether a task is healthy, waiting, failed, or attention-needed without replacing the underlying task or approval state.

### Recovery

- Purpose: Evaluate whether a failed or blocked execution can be retried under a controlled policy.
- Inputs: Execution history, task state, latest approval state, retry policy, and recovery context.
- Outputs: Recovery decision, next retry metadata, approval requirements, and manual retry execution instructions.
- Responsible Services: RetryPolicyService, RecoveryService, TaskExecutionService.
- Human Approval Required: Yes, for owner-controlled manual retry and sensitive approval re-entry.

Recovery is deliberately controlled and auditable. It may classify a task as retry_worker, wait_for_approval, request_new_approval, manual_intervention, or not_recoverable without creating an automatic retry loop.

### Reporting

- Purpose: Communicate execution health and operational status in a structured format.
- Inputs: Monitoring summaries, execution history, and project health states.
- Outputs: Reporting summaries and health snapshots for operational use.
- Responsible Services: ReportingService, ExecutionMonitoringService.
- Human Approval Required: No.

### Human Approval

- Purpose: Protect high-impact or external actions from running automatically without owner or admin control.
- Inputs: Proposed action, required permission, risk context, and requester role.
- Outputs: Approved, rejected, cancelled, or pending decision for the action.
- Responsible Agents: ApprovalService.
- Services Used: ApprovalService, AccessControlService.
- Human Approval Required: Yes.

### Monitoring

- Purpose: Track execution progress and identify issues early.
- Inputs: Workflow output, completed tasks, and project state.
- Outputs: Status updates, warnings, blockers, and execution health signals.
- Responsible Agents: WorkflowEngine, reporting and monitoring services.
- Services Used: ReportingService, workflow context, project services.
- Human Approval Required: No.

### Reporting

- Purpose: Communicate progress, outcomes, and next steps clearly.
- Inputs: Project metrics, workflow results, and execution summaries.
- Outputs: Structured reports, summaries, and status snapshots.
- Responsible Agents: ReportingService, workflow layer.
- Services Used: ReportingService, project and goal services.
- Human Approval Required: No.

### Optimization

- Purpose: Improve the SEO approach based on observed results and feedback.
- Inputs: Reports, monitoring data, and performance signals.
- Outputs: Updated plan, revised priorities, and improved targets.
- Responsible Agents: PlannerAgent, workflow orchestration layer.
- Services Used: SeoGoalsService, ReportingService, ProjectService.
- Human Approval Required: No.

### Continuous Learning

- Purpose: Preserve lessons learned and refine the system over time.
- Inputs: Workflow outcomes, approvals, reports, and observed patterns.
- Outputs: Updated playbooks, reusable workflow patterns, and better decision rules.
- Responsible Agents: Workflow and reporting layers, human operators.
- Services Used: ReportingService, workflow context, documentation and project history.
- Human Approval Required: No.

## 5. Feature Validation Rule

Every new feature must answer these questions:

- Which lifecycle stage does this belong to?
- Which project problem does it solve?
- Who uses its output?
- Does it support commercial multi-project SaaS?
- Does it require human approval?

## 6. Agent Validation Rule

Every new agent must answer these questions:

- Why does this agent exist?
- When is it called?
- What does it produce?
- Who uses its output?

## 7. Platform Boundaries

DigiMind SEO Suite is not:

- A spam backlink tool
- A black-hat automation system
- Tied to one website
- Designed to bypass human approval

## 8. Current Lifecycle Status

The current system already has foundations for:

- Project Model
- SEO Planner Agent
- Opportunity Discovery Engine
- Prospect Scoring
- Workflow Engine
- Reporting Engine
- Human Approval Foundation

## 9. Next Architectural Focus

Future implementation should align workflows and agents with this lifecycle before adding browser automation, AI APIs, outreach, or dashboards.

## 10. Lifecycle Rule

Every workflow inside DigiMind SEO Suite must follow this lifecycle from goals definition through learning and refinement. This ensures that all automation remains structured, auditable, and aligned with project objectives.

Lifecycle operations execute inside an Organization + Project + Actor Context. TenantContextService resolves the organization membership and verifies that the project belongs to that organization before AccessControlService evaluates the requested permission. Scoped repositories then limit returned data; repository filtering does not replace authorization.

- Purpose: Define the commercial and SEO objectives for the project.
- Inputs: Business context, target market, expected outcomes, and success metrics.
- Outputs: Project goals, priority keywords, target geography, and measurable success criteria.
- Responsible Agents: PlannerAgent, ProjectService.
- Services Used: ProjectService, SeoGoalsService.
- Human Approval Required: No.

## 2. Planning

- Purpose: Convert business goals into an initial SEO operating plan.
- Inputs: Project profile, SEO goals, target audience, and market context.
- Outputs: Planning summary, monthly targets, weekly roadmap, and recommended next actions.
- Responsible Agents: PlannerAgent.
- Services Used: SeoGoalsService, ProjectService.
- Human Approval Required: No.

## 3. Discovery

- Purpose: Identify relevant opportunities, content targets, and link prospects.
- Inputs: Project goals, target keywords, industry context, and competitor signals.
- Outputs: Discovery categories, search query templates, and opportunity directions.
- Responsible Agents: OpportunityDiscoveryEngine.
- Services Used: Discovery engine and project context data.
- Human Approval Required: No.

## 4. Qualification

- Purpose: Evaluate discovered opportunities for relevance, value, and risk.
- Inputs: Discovery output, prospect data, and scoring logic.
- Outputs: Ranked prospects, risk notes, and prioritization signals.
- Responsible Agents: Prospect scoring and evaluation services.
- Services Used: ProspectScoringService.
- Human Approval Required: No.

## 5. Strategy

- Purpose: Turn qualified opportunities into an actionable execution strategy.
- Inputs: Planned targets, discovery findings, scoring results, and project goals.
- Outputs: Recommended execution plan, content strategy, outreach strategy, and next-best actions.
- Responsible Agents: PlannerAgent, workflow orchestration layer.
- Services Used: ReportingService, workflow engine, project and goal services.
- Human Approval Required: No.

## 6. Execution

- Purpose: Perform approved SEO actions in a controlled and deterministic way.
- Inputs: Approved strategy, project context, and actionable tasks.
- Outputs: Completed tasks, generated artifacts, and execution records.
- Responsible Agents: WorkflowEngine, task-specific agents and services.
- Services Used: WorkflowEngine, orchestration services, project services.
- Human Approval Required: Yes, for risky or external actions.

## 7. Human Approval

- Purpose: Protect high-impact or external actions from running automatically without owner or admin control.
- Inputs: Proposed action, required permission, risk context, and requester role.
- Outputs: Approved, rejected, cancelled, or pending decision for the action.
- Responsible Agents: ApprovalService.
- Services Used: ApprovalService, AccessControlService.
- Human Approval Required: Yes.

## 8. Monitoring

- Purpose: Track execution progress and identify issues early.
- Inputs: Workflow output, completed tasks, and project state.
- Outputs: Status updates, warnings, blockers, and execution health signals.
- Responsible Agents: WorkflowEngine, reporting and monitoring services.
- Services Used: ReportingService, workflow context, project services.
- Human Approval Required: No.

## 9. Reporting

- Purpose: Communicate progress, outcomes, and next steps clearly.
- Inputs: Project metrics, workflow results, and execution summaries.
- Outputs: Structured reports, summaries, and status snapshots.
- Responsible Agents: ReportingService, workflow layer.
- Services Used: ReportingService, project and goal services.
- Human Approval Required: No.

## 10. Optimization

- Purpose: Improve the SEO approach based on observed results and feedback.
- Inputs: Reports, monitoring data, and performance signals.
- Outputs: Updated plan, revised priorities, and improved targets.
- Responsible Agents: PlannerAgent, workflow orchestration layer.
- Services Used: SeoGoalsService, ReportingService, ProjectService.
- Human Approval Required: No.

## 11. Continuous Learning

- Purpose: Preserve lessons learned and refine the system over time.
- Inputs: Workflow outcomes, approvals, reports, and observed patterns.
- Outputs: Updated playbooks, reusable workflow patterns, and better decision rules.
- Responsible Agents: Workflow and reporting layers, human operators.
- Services Used: ReportingService, workflow context, documentation and project history.
- Human Approval Required: No.

## Lifecycle Rule

Every workflow inside DigiMind SEO Suite must follow this lifecycle from goals definition through learning and refinement. This ensures that all automation remains structured, auditable, and aligned with project objectives.
