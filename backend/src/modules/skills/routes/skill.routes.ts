import { Router } from 'express';

import { authenticate } from '../../../middleware/auth.middleware.js';

import {
  createSkillController,
  listSkillsController,
  getSkillController,
  updateSkillController,
} from '../controllers/skill.controller.js';

import {
  addEmployeeSkillController,
  listEmployeeSkillsController,
  updateEmployeeSkillController,
  removeEmployeeSkillController,
  verifyEmployeeSkillController,
} from '../controllers/employee-skill.controller.js';

const router = Router();

router.use(authenticate);

// Employee skill routes
router.post(
  '/employees/:userId/skills/:skillId',
  addEmployeeSkillController,
);

router.get(
  '/employees/:userId/skills',
  listEmployeeSkillsController,
);

router.patch(
  '/employees/:userId/skills/:employeeSkillId',
  updateEmployeeSkillController,
);

router.delete(
  '/employees/:userId/skills/:employeeSkillId',
  removeEmployeeSkillController,
);

router.patch(
  '/employees/:userId/skills/:employeeSkillId/verify',
  verifyEmployeeSkillController,
);

// Skill catalogue routes
router.post('/', createSkillController);
router.get('/', listSkillsController);
router.get('/:skillId', getSkillController);
router.patch('/:skillId', updateSkillController);

export default router;