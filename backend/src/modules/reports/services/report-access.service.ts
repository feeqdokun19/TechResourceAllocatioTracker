import { canUserViewProject } from "../../projects/services/project-access.service.js";

import {
  ReportAuthorizationError,
  type ReportActor,
} from "../policies/report-access.policy.js";

export const authorizeProjectReport = async (
  actor: ReportActor,
  projectId: string,
): Promise<void> => {
  const canView = await canUserViewProject(actor.id, projectId);

  if (!canView) {
    throw new ReportAuthorizationError(
      "You are not authorized to access reports for this project.",
    );
  }
};
