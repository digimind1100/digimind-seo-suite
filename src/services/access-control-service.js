const ROLE_PERMISSIONS = {
  owner: [
    'create_project',
    'view_project',
    'update_project',
    'delete_project',
    'run_planner_agent',
    'run_discovery_engine',
    'import_prospects',
    'score_prospects',
    'approve_outreach',
    'seo_operations.run',
    'seo_operations.read',
    'manage_team',
    'manage_billing',
    'export_reports'
  ],
  admin: [
    'create_project',
    'view_project',
    'update_project',
    'delete_project',
    'run_planner_agent',
    'run_discovery_engine',
    'import_prospects',
    'score_prospects',
    'approve_outreach',
    'seo_operations.run',
    'seo_operations.read',
    'manage_team',
    'export_reports'
  ],
  manager: [
    'view_project',
    'update_project',
    'run_planner_agent',
    'run_discovery_engine',
    'import_prospects',
    'score_prospects',
    'approve_outreach',
    'seo_operations.run',
    'seo_operations.read',
    'export_reports'
  ],
  editor: [
    'view_project',
    'update_project',
    'import_prospects',
    'score_prospects',
    'seo_operations.run',
    'seo_operations.read',
    'export_reports'
  ],
  viewer: [
    'view_project',
    'seo_operations.read'
  ],
  premium_user: [
    'view_project',
    'run_planner_agent',
    'run_discovery_engine',
    'import_prospects',
    'score_prospects',
    'seo_operations.run',
    'seo_operations.read',
    'export_reports'
  ]
};

export class AccessControlService {
  constructor({ roles = ROLE_PERMISSIONS } = {}) {
    this.roles = roles;
  }

  hasPermission(role, permission) {
    if (typeof role !== 'string' || role.trim() === '') {
      return false;
    }

    const normalizedRole = role.trim().toLowerCase();
    if (permission === 'run_workflow' && ['owner', 'admin'].includes(normalizedRole)) {
      return true;
    }
    if (['view_ai_insights', 'view_ai_usage'].includes(permission) && ['owner', 'admin', 'manager', 'editor', 'viewer', 'premium_user'].includes(normalizedRole)) {
      return true;
    }
    if (['run_ai_analysis', 'review_ai_insights'].includes(permission) && ['owner', 'admin', 'manager', 'editor', 'premium_user'].includes(normalizedRole)) {
      return true;
    }
    if (permission === 'manage_ai_policy' && ['owner', 'admin'].includes(normalizedRole)) {
      return true;
    }
    const permissions = this.roles[normalizedRole] || [];
    return permissions.includes(permission);
  }

  requirePermission(role, permission) {
    if (!this.hasPermission(role, permission)) {
      throw new Error(`Role ${role} does not have permission: ${permission}`);
    }

    return true;
  }

  listPermissions(role) {
    if (typeof role !== 'string' || role.trim() === '') {
      return [];
    }

    const normalizedRole = role.trim().toLowerCase();
    return [...(this.roles[normalizedRole] || [])].sort((left, right) => left.localeCompare(right));
  }
}
