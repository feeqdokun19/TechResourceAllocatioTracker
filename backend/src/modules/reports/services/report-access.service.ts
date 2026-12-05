import { canUserViewProject } from "../../projects/services/project-access.service.js";

import {
  ReportAuthorizationError,
  ReportNotFoundError,
  type ReportActor,
} from "../policies/report-access.policy.js";

export const authorizeProjectReport = async (
  actor: ReportActor,
  projectId: string,
): Promise<void> => {
  try {
    const canView = await canUserViewProject(actor.id, projectId);

    if (!canView) {
      throw new ReportAuthorizationError(
        "You are not authorized to access reports for this project.",
      );
    }
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "Project not found.") {
      throw new ReportNotFoundError("Project not found.");
    }

    throw error;
  }
};
