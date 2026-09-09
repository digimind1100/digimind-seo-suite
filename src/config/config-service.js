import { projectConfig } from './project.config.js';
import { agentsConfig } from './agents.config.js';
import { scoringConfig } from './scoring.config.js';
import { accessControlConfig } from './access-control.config.js';
import { discoveryConfig } from './discovery.config.js';
import { jobsConfig } from './jobs.config.js';

const CONFIG_SECTIONS = {
  project: projectConfig,
  agents: agentsConfig,
  scoring: scoringConfig,
  accessControl: accessControlConfig,
  discovery: discoveryConfig,
  jobs: jobsConfig
};

const REQUIRED_SECTIONS = ['project', 'agents', 'scoring', 'accessControl', 'discovery', 'jobs'];

export class ConfigService {
  constructor({ configs = CONFIG_SECTIONS } = {}) {
    this.configs = configs;
  }

  loadAllConfig() {
    return Object.fromEntries(
      Object.entries(this.configs).map(([key, value]) => [key, value])
    );
  }

  getConfig(key) {
    if (typeof key !== 'string' || key.trim() === '') {
      return {
        success: false,
        error: {
          code: 'INVALID_CONFIG_KEY',
          message: 'Config key must be a non-empty string.'
        }
      };
    }

    const normalizedKey = key.trim();
    const config = this.configs[normalizedKey];

    if (!config) {
      return {
        success: false,
        error: {
          code: 'CONFIG_NOT_FOUND',
          message: `Config section not found: ${normalizedKey}`
        }
      };
    }

    return {
      success: true,
      value: config
    };
  }

  validateRequiredConfig(sections = REQUIRED_SECTIONS) {
    const missing = sections.filter((section) => !this.configs[section]);

    if (missing.length > 0) {
      return {
        success: false,
        error: {
          code: 'MISSING_CONFIG_SECTIONS',
          message: `Missing required config sections: ${missing.join(', ')}`
        }
      };
    }

    return {
      success: true,
      sections
    };
  }
}
