import { AccessControlService } from './access-control-service.js';

const service = new AccessControlService();
const roles = ['owner', 'admin', 'manager', 'editor', 'viewer', 'premium_user'];

function printRolePermissions(role) {
  console.log(`\n[${role}]`);
  console.log(`Permissions: ${service.listPermissions(role).join(', ')}`);
}

function printExample(role, permission) {
  const allowed = service.hasPermission(role, permission);
  console.log(`${role} -> ${permission}: ${allowed ? 'ALLOW' : 'DENY'}`);
}

console.log('DigiMind SEO Suite Access Control Demo');
console.log('====================================');
console.log('Local role-based access model for future team and commercial workflows.');

roles.forEach(printRolePermissions);

console.log('\nAllowed/Denied Examples');
console.log('-----------------------');
printExample('viewer', 'view_project');
printExample('viewer', 'update_project');
printExample('editor', 'update_project');
printExample('manager', 'run_planner_agent');
printExample('premium_user', 'export_reports');
printExample('premium_user', 'manage_team');
printExample('owner', 'manage_billing');

console.log('\nOwner Full Control Confirmation');
console.log('--------------------------------');
console.log(`owner create_project: ${service.hasPermission('owner', 'create_project') ? 'ALLOW' : 'DENY'}`);
console.log(`owner manage_billing: ${service.hasPermission('owner', 'manage_billing') ? 'ALLOW' : 'DENY'}`);
console.log(`owner delete_project: ${service.hasPermission('owner', 'delete_project') ? 'ALLOW' : 'DENY'}`);

console.log('\nPremium User Limited Access Confirmation');
console.log('----------------------------------------');
console.log(`premium_user view_project: ${service.hasPermission('premium_user', 'view_project') ? 'ALLOW' : 'DENY'}`);
console.log(`premium_user export_reports: ${service.hasPermission('premium_user', 'export_reports') ? 'ALLOW' : 'DENY'}`);
console.log(`premium_user manage_team: ${service.hasPermission('premium_user', 'manage_team') ? 'ALLOW' : 'DENY'}`);
