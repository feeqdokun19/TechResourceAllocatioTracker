import { useMemo, useState } from 'react'
import {
  AlertCircle,
  CalendarDays,
  FolderKanban,
  Plus,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'

import { getProjects } from './project.service'
import { useAuth } from '../auth/useAuth'
import CreateProjectModal from './CreateProjectModal'
import type {
  Project,
  ProjectPriority,
  ProjectStatus,
} from './project.types'

import './ProjectsPage.css'

type StatusFilter = 'ALL' | ProjectStatus
type PriorityFilter = 'ALL' | ProjectPriority
type SortOption = 'UPDATED' | 'NAME' | 'DUE_DATE'

const EMPTY_PROJECTS: Project[] = []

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

const formatDate = (value: string) => {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function ProjectsPage() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('ALL')
  const [priority, setPriority] = useState<PriorityFilter>('ALL')
  const [sort, setSort] = useState<SortOption>('UPDATED')
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const { user } = useAuth()
  const canCreateProject = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN'

  const {
    data,
    isPending,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['projects'],
    queryFn: getProjects,
  })

  const projects = data?.projects ?? EMPTY_PROJECTS

  const filteredProjects = useMemo(() => {
    const query = search.trim().toLowerCase()

    return projects
      .filter((project) => {
        const matchesSearch =
          !query ||
          project.name.toLowerCase().includes(query) ||
          project.code.toLowerCase().includes(query) ||
          (project.description ?? '').toLowerCase().includes(query)

        const matchesStatus =
          status === 'ALL' || project.status === status

        const matchesPriority =
          priority === 'ALL' || project.priority === priority

        return matchesSearch && matchesStatus && matchesPriority
      })
      .sort((a, b) => {
        if (sort === 'NAME') {
          return a.name.localeCompare(b.name)
        }

        if (sort === 'DUE_DATE') {
          return (
            new Date(a.targetEndDate).getTime() -
            new Date(b.targetEndDate).getTime()
          )
        }

        return (
          new Date(b.updatedAt).getTime() -
          new Date(a.updatedAt).getTime()
        )
      })
  }, [projects, search, status, priority, sort])

  const activeCount = projects.filter(
    (project) => project.status === 'ACTIVE',
  ).length

  const planningCount = projects.filter(
    (project) => project.status === 'PLANNING',
  ).length

  const completedCount = projects.filter(
    (project) => project.status === 'COMPLETED',
  ).length

  const errorMessage =
    error instanceof Error
      ? error.message
      : 'Unable to retrieve projects. Please try again.'

  const clearFilters = () => {
    setSearch('')
    setStatus('ALL')
    setPriority('ALL')
    setSort('UPDATED')
  }

  return (
    <div className="projects-page">
      <section className="projects-heading">
        <div>
          <div className="projects-eyebrow">
            <FolderKanban size={14} />
            WORKSPACE / PROJECTS
          </div>

          <h1>Projects</h1>

          <p>
            View and monitor projects across your organisation.
            Your account permissions determine which projects are visible.
          </p>
        </div>

        <div className="projects-heading-actions">
          {canCreateProject && (
            <button
              type="button"
              className="projects-button project-button-primary"
              onClick={() => setIsCreateModalOpen(true)}
            >
              <Plus size={16} />
              Create project
            </button>
          )}

          <button
            type="button"
            className="projects-button projects-button-secondary"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw
              size={15}
              className={isFetching ? 'projects-spin' : ''}
            />
            Refresh
          </button>
        </div>
      </section>

      <section className="projects-summary" aria-label="Project summary">
        <article className="projects-summary-card">
          <span className="projects-summary-icon">
            <FolderKanban size={18} />
          </span>
          <div>
            <span>Total projects</span>
            <strong>{isPending ? '—' : data?.count ?? 0}</strong>
          </div>
        </article>

        <article className="projects-summary-card">
          <span className="projects-summary-icon summary-active">
            <span className="summary-dot" />
          </span>
          <div>
            <span>Active</span>
            <strong>{isPending ? '—' : activeCount}</strong>
          </div>
        </article>

        <article className="projects-summary-card">
          <span className="projects-summary-icon summary-planning">
            <CalendarDays size={18} />
          </span>
          <div>
            <span>Planning</span>
            <strong>{isPending ? '—' : planningCount}</strong>
          </div>
        </article>

        <article className="projects-summary-card">
          <span className="projects-summary-icon summary-completed">
            <span className="summary-check">✓</span>
          </span>
          <div>
            <span>Completed</span>
            <strong>{isPending ? '—' : completedCount}</strong>
          </div>
        </article>
      </section>

      {isError && (
        <section className="projects-error" role="alert">
          <AlertCircle size={19} />
          <div>
            <strong>Projects could not be loaded</strong>
            <p>{errorMessage}</p>
          </div>
          <button
            type="button"
            className="projects-button projects-button-secondary"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </section>
      )}

      <section className="projects-list-panel">
        <div className="projects-list-heading">
          <div>
            <h2>Project directory</h2>
            <p>
              {isPending
                ? 'Retrieving projects...'
                : `${filteredProjects.length} of ${data?.count ?? 0} projects`}
            </p>
          </div>
        </div>

        <div className="projects-toolbar">
          <label className="projects-search">
            <Search size={17} />
            <input
              type="search"
              placeholder="Search by project name or code..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <div className="projects-filters">
            <label>
              <span>Status</span>
              <select
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as StatusFilter)
                }
              >
                <option value="ALL">All statuses</option>
                <option value="PLANNING">Planning</option>
                <option value="ACTIVE">Active</option>
                <option value="ON_HOLD">On hold</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </label>

            <label>
              <span>Priority</span>
              <select
                value={priority}
                onChange={(event) =>
                  setPriority(event.target.value as PriorityFilter)
                }
              >
                <option value="ALL">All priorities</option>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </label>

            <label>
              <span>Sort by</span>
              <select
                value={sort}
                onChange={(event) =>
                  setSort(event.target.value as SortOption)
                }
              >
                <option value="UPDATED">Recently updated</option>
                <option value="NAME">Project name</option>
                <option value="DUE_DATE">Target end date</option>
              </select>
            </label>
          </div>
        </div>

        {isPending ? (
          <div className="projects-loading" aria-label="Loading projects">
            {Array.from({ length: 5 }, (_, index) => (
              <div className="projects-skeleton-row" key={index}>
                <span />
                <span />
                <span />
                <span />
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="projects-empty">
            <AlertCircle size={25} />
            <h3>Project directory unavailable</h3>
            <p>Refresh the page or try again in a moment.</p>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="projects-empty">
            <span className="projects-empty-icon">
              <FolderKanban size={25} />
            </span>
            <h3>
              {projects.length === 0
                ? 'No projects available'
                : 'No matching projects'}
            </h3>
            <p>
              {projects.length === 0
                ? 'Projects you are authorised to view will appear here.'
                : 'Try changing your search or filters to find a project.'}
            </p>
            {projects.length > 0 && (
              <button
                type="button"
                className="projects-button projects-button-secondary"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="projects-table-wrap">
            <table className="projects-table">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Progress</th>
                  <th>Team</th>
                  <th>Target end</th>
                </tr>
              </thead>

              <tbody>
                {filteredProjects.map((project: Project) => (
                  <tr key={project._id}>
                    <td>
                      <div className="project-name-cell">
                        <span className="project-avatar">
                          <FolderKanban size={17} />
                        </span>
                        <div>
                          <Link
                            className="project-name-link"
                            to={`/projects/${project._id}`}
                          >
                            {project.name}
                          </Link>
                          <span>{project.code}</span>
                        </div>
                      </div>
                    </td>

                    <td>
                      <span
                        className={`project-status-badge status-${project.status.toLowerCase()}`}
                      >
                        <span />
                        {statusLabels[project.status]}
                      </span>
                    </td>

                    <td>
                      <span
                        className={`project-priority priority-${project.priority.toLowerCase()}`}
                      >
                        {priorityLabels[project.priority]}
                      </span>
                    </td>

                    <td>
                      <div className="project-progress-cell">
                        <div className="project-progress-track">
                          <span
                            style={{
                              width: `${Math.min(100, Math.max(0, project.progress))}%`,
                            }}
                          />
                        </div>
                        <strong>{project.progress}%</strong>
                      </div>
                    </td>

                    <td>
                      <span className="project-team-count">
                        <Users size={15} />
                        {project.projectMembers.length}
                      </span>
                    </td>

                    <td>
                      <span className="project-date">
                        {formatDate(project.targetEndDate)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isCreateModalOpen && canCreateProject && (
        <CreateProjectModal
          onClose={() => setIsCreateModalOpen(false)}
        />
      )}
    </div>
  )
}

export default ProjectsPage
