import { MilestonePlannerService } from './milestone-planner-service.js';

const lifecycleStatus = [
  { stage: 'Business Goals', status: 'Foundation Ready' },
  { stage: 'Planning', status: 'Foundation Ready' },
  { stage: 'Discovery', status: 'Partial' },
  { stage: 'Qualification', status: 'Partial' },
  { stage: 'Execution', status: 'Not Started' },
  { stage: 'Human Approval', status: 'Foundation Ready' },
  { stage: 'Monitoring', status: 'Not Started' },
  { stage: 'Reporting', status: 'Foundation Ready' },
  { stage: 'Optimization', status: 'Not Started' },
  { stage: 'Continuous Learning', status: 'Not Started' }
];

const planner = new MilestonePlannerService();
console.log(JSON.stringify(planner.planMilestones(lifecycleStatus), null, 2));
