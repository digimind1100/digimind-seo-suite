# DigiMind SEO Suite Architecture

## 1. Architecture Purpose

This document defines the technical structure of DigiMind SEO Suite. It provides a clear reference for how the current system is organized and how future layers can be introduced without breaking the foundation.

## 2. High-Level Architecture

User → SEO Orchestrator → Agents → Services → Repositories → Storage

## 3. Core Layers

### SEO Orchestrator
The orchestrator is the central coordinator. It receives input, creates or provides a shared context, and routes execution to the appropriate agent.

### Agents
Agents contain specialized workflow logic. Each agent follows a consistent interface and focuses on one domain of responsibility, such as backlink planning or discovery planning.

### Services
Services contain business rules and reusable logic. They help agents perform structured work without depending on storage details.

### Repositories
Repositories handle persistence concerns only. They expose simple operations such as create, list, find, and update.

### Storage
The current storage layer uses local CSV files. This keeps the system simple and deterministic while remaining easy to replace later with a database.

### Documentation
Documentation provides context for the architecture, milestones, and development decisions. It is part of the maintainability layer of the platform.

## 4. Current Implemented Components

The current implementation includes:

- Agent Framework
- Backlink Agent
- SEO Orchestrator
- Prospect Repository
- Prospect Service
- CSV Storage
- Seed Importer
- Prospect Scoring Service
- Opportunity Discovery Engine foundation

## 5. Design Principles

The architecture follows these principles:

- Architecture before implementation
- Separation of concerns
- Single responsibility
- Services should not depend on UI
- Agents should not directly access repositories
- Repositories should only handle persistence
- CSV can be replaced by database later

## 6. Data Flow

Input → Orchestrator → Agent → Context Services → Service Layer → Repository → CSV Storage

This flow keeps responsibilities clear and makes future extension easier.

## 7. Human Approval Points

Human approval remains important for any action that affects the outside world. The current architecture assumes review is required for:

- Outreach emails
- Browser automation submissions
- Guest post publication
- Directory submissions
- Any external action

## 8. Future Architecture

The next architecture layers are expected to include:

- Configuration System
- Memory Engine
- Search Providers
- Browser Automation
- AI Intelligence Layer
- Workflow Engine
- Dashboard

These layers will be introduced gradually and should fit into the existing modular structure.

## 9. Architecture Freeze Rule

After each milestone, the architecture should be reviewed and frozen before implementation continues. This helps preserve consistency and reduces rework as the system grows.

## 10. Current Status

v0.1 Foundation is complete.
v0.2 Opportunity Discovery Engine is in progress.
# DigiMind SEO Suite Architecture

## 1. Architecture Purpose

This document defines the technical structure of DigiMind SEO Suite. Its purpose is to give the team a clear view of how the platform is organized today and how it should evolve over time.

## 2. High-Level Architecture

The current system follows this flow:

User → SEO Orchestrator → Agents → Services → Repositories → Storage

This keeps the platform modular and allows future capabilities to be added without breaking the existing design.

## 3. Core Layers

### SEO Orchestrator
The orchestrator coordinates agent execution and provides a shared context object for services. It acts as the central entry point for workflows.

### Agents
Agents represent independent SEO capabilities such as backlink planning or future keyword and content workflows. Each agent follows a consistent interface and focuses on one domain of responsibility.

### Services
Services contain business rules and workflow logic. They allow agents to reuse shared capabilities such as prospect validation, prospect scoring, or future keyword and outreach operations.

### Repositories
Repositories handle persistence concerns. They are responsible for storage operations only and do not contain business logic.

### Storage
The current storage layer uses local CSV files. This keeps the system simple and deterministic while remaining easy to replace with a database later.

### Documentation
Documentation provides architectural context, milestone history, and implementation guidance. It helps preserve clarity across development sessions.

## 4. Current Implemented Components

The current implementation includes:

- Agent Framework
- Backlink Agent
- SEO Orchestrator
- Prospect Repository
- Prospect Service
- CSV Storage
- Seed Importer
- Prospect Scoring Service
- Opportunity Discovery Engine foundation

## 5. Design Principles

The architecture is guided by the following principles:

- Architecture before implementation
- Separation of concerns
- Single responsibility
- Services should not depend on UI
- Agents should not directly access repositories
- Repositories should only handle persistence
- CSV can be replaced by database later

## 6. Data Flow

The current data flow is:

Input → Orchestrator → Agent → Context Services → Service Layer → Repository → CSV Storage

This flow keeps responsibilities clear and makes the system easier to extend.

## 7. Human Approval Points

Human approval is required for any action that could affect reputation or external systems. Current approval points include:

- Outreach emails
- Browser automation submissions
- Guest post publication
- Directory submissions
- Any external action

## 8. Future Architecture

The next architectural layers planned for the platform are:

- Configuration System
- Memory Engine
- Search Providers
- Browser Automation
- AI Intelligence Layer
- Workflow Engine
- Dashboard

These layers will be added incrementally as the platform grows.

## 9. Architecture Freeze Rule

After each milestone, the architecture should be reviewed and frozen before implementation continues. This prevents unnecessary drift and keeps the system consistent as new features are added.

## 10. Current Status

The current status is:

- v0.1 Foundation is complete
- v0.2 Opportunity Discovery Engine is in progress
