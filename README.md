# DigiMind SEO Suite

DigiMind SEO Suite is a modular Node.js platform for building AI-driven SEO workflows at scale. The long-term vision is to evolve it into a commercial AI-powered SEO Operating System for managing SEO across many companies and many projects.

## Vision

DigiMind SEO Suite is being designed as a commercial AI-powered SEO Operating System capable of managing SEO for multiple companies and multiple projects from a unified platform. Rather than functioning as a single-purpose backlink tool, it is intended to become a strategic operating layer for modern SEO teams.

## Product Philosophy

The platform is guided by these principles:

- Architecture before implementation
- AI assists, humans decide
- Every website is a Project
- Every Project follows its own SEO strategy
- Modular AI agents
- Human approval for external actions

## Roadmap

- v0.1 Foundation
- v0.2 Discovery
- v0.3 Configuration
- v0.4 Memory
- v0.5 Search Providers
- v0.6 Browser Automation
- v0.7 AI Intelligence
- v0.8 Workflow Engine
- v0.9 Dashboard
- v1.0 Commercial Platform

## Long-term Goal

The long-term goal is to build a multi-project commercial SaaS platform where users can manage SEO for many businesses from a single dashboard, coordinate specialized agents, and maintain clear oversight over strategy, execution, and reporting.

## Commercial Vision

DigiMind SEO Suite is envisioned as a professional SaaS product for agencies, in-house teams, and marketing operators who need a scalable system for planning, organizing, and executing SEO work across many projects with human-guided automation.

## Project Structure

- `src/agents/` contains independent agent modules
- `src/shared/` contains reusable utilities and services
- `src/config/` holds environment and platform configuration
- `src/data/` contains storage abstractions and repository implementations
- `src/services/` contains domain-level service orchestration and business rules
- `src/orchestrator/` contains the agent coordination layer and service-aware execution
- `src/importers/` contains local CSV import workflows for prospect data
- `src/discovery/` contains the deterministic opportunity discovery planning layer
- `data/` is reserved for input and output datasets
- `logs/` is reserved for operational logging
- `docs/` contains architecture and planning notes

## Getting Started

1. Install Node.js 18 or newer.
2. Run `npm start` to launch the entry point.
3. Explore the available demo scripts for the current architecture layers.

This repository currently contains the foundation for the platform and the initial planning modules.

