import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CalendarCheck2,
  CalendarDays,
  Clock3,
  Flag,
  FolderKanban,
  RefreshCw,
  UserRound,
  Users,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'

import { getProjectById } from './project.service'
import type {
  ProjectDetails,
  ProjectPriority,
  ProjectStatus,
} from './project.types'

import './ProjectDetailsPage.css'

const statusLabels: Record<ProjectStatus, string> = {
  PLANNING: 'Planning',
  ACTIVE: 'Active',
  ON_HOLD: 'On hold',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
}

const priorityLabels: Record<ProjectPriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
}

function formatDate(value?: string | null): string {
  if (!value) return 'Not recorded'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return 'Not recorded'

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function personName(
  person: ProjectDetails['ownerId'],
): string {
  if (!person) return 'Not assigned'

  return `${person.firstName} ${person.lastName}`.trim()
}

function ProjectDetailsPage() {
  const { projectId } = useParams()
  const navigate = useNavigate()

  const {
    data: project,
    isPending,
    isError,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => getProjectById(projectId!),
    enabled: Boolean(projectId),
  })

  if (!projectId) {
    return (
      <div className="project-details-state">
        <AlertCircle size={28} />
        <h2>Invalid project address</h2>
        <p>The project identifier is missing from this address.</p>
        <button
          type="button"
          className="project-details-button"
          onClick={() => navigate('/projects')}
        >
          <ArrowLeft size={16} />
          Back to projects
        </button>
      </div>
    )
  }

  if (isPending) {
    return (
      <div className="project-details-loading">
        <div className="project-details-skeleton project-details-skeleton-title" />
        <div className="project-details-skeleton project-details-skeleton-card" />
        <div className="project-details-skeleton project-details-skeleton-card" />
      </div>
    )
  }

  if (isError || !project) {
    return (
      <div className="project-details-state">
        <span className="project-details-state-icon">
          <AlertCircle size={26} />
        </span>
        <h2>Project details unavailable</h2>
        <p>
          We could not retrieve this project. It may not exist, or your
          account may not have permission to view it.
        </p>
        <div className="project-details-state-actions">
          <button
            type="button"
            className="project-details-button project-details-button-primary"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw
              size={15}
              className={isFetching ? 'project-details-spin' : ''}
            />
            Try again
          </button>
          <button
            type="button"
            className="project-details-button"
            onClick={() => navigate('/projects')}
          >
            <ArrowLeft size={15} />
            Back to projects
          </button>
        </div>
      </div>
    )
  }

  const progress = Math.min(100, Math.max(0, project.progress))

  return (
    <main className="project-details-page">
      <button
        type="button"
        className="project-details-back"
        onClick={() => navigate('/projects')}
      >
        <ArrowLeft size={16} />
        Back to projects
      </button>

      <section className="project-details-heading">
        <div className="project-details-heading-main">
          <span className="project-details-eyebrow">
            <FolderKanban size={14} />
            PROJECT OVERVIEW
          </span>
          <h1>{project.name}</h1>
          <p className="project-details-code">{project.code}</p>
          {project.description && (
            <p className="project-details-description">
              {project.description}
            </p>
          )}
        </div>

        <div className="project-details-heading-badges">
          <span
            className={`project-details-status status-${project.status.toLowerCase()}`}
          >
            <span />
            {statusLabels[project.status]}
          </span>
          <span
            className={`project-details-priority priority-${project.priority.toLowerCase()}`}
          >
            <Flag size={13} />
            {priorityLabels[project.priority]} priority
          </span>
        </div>
      </section>

      <section className="project-details-progress-card">
        <div className="project-details-progress-heading">
          <div>
            <span className="project-details-section-label">
              PROJECT PROGRESS
            </span>
            <h2>Overall completion</h2>
          </div>
          <strong>{progress}%</strong>
        </div>
        <div
          className="project-details-progress-track"
          role="progressbar"
          aria-label="Project completion"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style={{ width: `${progress}%` }} />
        </div>
        <p>
          {progress === 100
            ? 'This project has reached full completion.'
            : `${progress}% of the project progress has been recorded.`}
        </p>
      </section>

      <div className="project-details-grid">
        <section className="project-details-panel">
          <div className="project-details-panel-heading">
            <span className="project-details-panel-icon">
              <CalendarDays size={17} />
            </span>
            <div>
              <h2>Project timeline</h2>
              <p>Key project dates</p>
            </div>
          </div>

          <div className="project-details-information-list">
            <div className="project-details-information-row">
              <span>Start date</span>
              <strong>{formatDate(project.startDate)}</strong>
            </div>
            <div className="project-details-information-row">
              <span>Target end date</span>
              <strong>{formatDate(project.targetEndDate)}</strong>
            </div>
            <div className="project-details-information-row">
              <span>Actual completion</span>
              <strong>{formatDate(project.actualEndDate)}</strong>
            </div>
            <div className="project-details-information-row">
              <span>Last updated</span>
              <strong>{formatDate(project.updatedAt)}</strong>
            </div>
          </div>
        </section>

        <section className="project-details-panel">
          <div className="project-details-panel-heading">
            <span className="project-details-panel-icon">
              <Building2 size={17} />
            </span>
            <div>
              <h2>Ownership</h2>
              <p>Department and project leadership</p>
            </div>
          </div>

          <div className="project-details-person">
            <span className="project-details-person-icon">
              <Building2 size={17} />
            </span>
            <div>
              <span>Department</span>
              <strong>
                {project.departmentId
                  ? `${project.departmentId.name} (${project.departmentId.code})`
                  : 'Not assigned'}
              </strong>
            </div>
          </div>

          <div className="project-details-person">
            <span className="project-details-person-icon">
              <UserRound size={17} />
            </span>
            <div>
              <span>Project owner</span>
              <strong>{personName(project.ownerId)}</strong>
              {project.ownerId && (
                <small>
                  {project.ownerId.employeeId} · {project.ownerId.role}
                </small>
              )}
            </div>
          </div>

          <div className="project-details-person">
            <span className="project-details-person-icon">
              <Clock3 size={17} />
            </span>
            <div>
              <span>Created by</span>
              <strong>{personName(project.createdBy)}</strong>
              {project.createdBy && (
                <small>{project.createdBy.employeeId}</small>
              )}
            </div>
          </div>
        </section>

        <section className="project-details-panel project-details-team-panel">
          <div className="project-details-panel-heading">
            <span className="project-details-panel-icon">
              <Users size={17} />
            </span>
            <div>
              <h2>Project team</h2>
              <p>
                {project.projectMembers.length}{' '}
                {project.projectMembers.length === 1 ? 'member' : 'members'}{' '}
                assigned
              </p>
            </div>
          </div>

          {project.projectMembers.length === 0 ? (
            <div className="project-details-team-empty">
              <Users size={22} />
              <p>No team members have been added to this project yet.</p>
            </div>
          ) : (
            <div className="project-details-team-list">
              {project.projectMembers.map((member, index) => (
                <div
                  className="project-details-team-member"
                  key={`${member.userId?.employeeId ?? 'member'}-${index}`}
                >
                  <span className="project-details-member-avatar">
                    {member.userId
                      ? `${member.userId.firstName[0] ?? ''}${member.userId.lastName[0] ?? ''}`.toUpperCase()
                      : '?'}
                  </span>
                  <div className="project-details-member-info">
                    <strong>
                      {member.userId
                        ? personName(member.userId)
                        : 'Unavailable user'}
                    </strong>
                    <span>
                      {member.userId
                        ? `${member.userId.employeeId} · ${member.userId.role}`
                        : 'Member record'}
                    </span>
                    <small>
                      Added {formatDate(member.addedAt)}
                      {member.addedBy
                        ? ` by ${member.addedBy.firstName} ${member.addedBy.lastName}`
                        : ''}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="project-details-panel project-details-record-panel">
          <div className="project-details-panel-heading">
            <span className="project-details-panel-icon">
              <CalendarCheck2 size={17} />
            </span>
            <div>
              <h2>Project record</h2>
              <p>Record information</p>
            </div>
          </div>
          <div className="project-details-information-list">
            <div className="project-details-information-row">
              <span>Created</span>
              <strong>{formatDate(project.createdAt)}</strong>
            </div>
            <div className="project-details-information-row">
              <span>Project ID</span>
              <strong className="project-details-id">{project._id}</strong>
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}

export default ProjectDetailsPage
