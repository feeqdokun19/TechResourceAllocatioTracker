import {
  Activity,
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  Clock3,
  FolderKanban,
  ListTodo,
  Network,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'

import { getProjects } from '../projects/project.service'
import type { Project, ProjectStatus } from '../projects/project.types'

import './DashboardPage.css'

const statusLabels: Record<ProjectStatus, string> = {
  PLANNING: 'Planning',
  ACTIVE: 'Active',
  ON_HOLD: 'On hold',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
}

const statusOrder: ProjectStatus[] = [
  'ACTIVE',
  'PLANNING',
  'ON_HOLD',
  'COMPLETED',
  'CANCELLED',
]

const shortcuts = [
  {
    title: 'Explore projects',
    description: 'Review projects and their progress',
    path: '/projects',
    icon: FolderKanban,
  },
  {
    title: 'Manage tasks',
    description: 'Track assignments and delivery',
    path: '/tasks',
    icon: ListTodo,
  },
  {
    title: 'View staff directory',
    description: 'Find employees and their skills',
    path: '/staff',
    icon: Users,
  },
  {
    title: 'Review reports',
    description: 'Explore utilisation and performance',
    path: '/reports',
    icon: ChartNoAxesCombined,
  },
]

const formatDate = (date: string) =>
  new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(date))

function DashboardPage() {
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

  const projects = data?.projects ?? []
  const totalProjects = data?.count ?? 0

  const countByStatus = (status: ProjectStatus) =>
    projects.filter((project) => project.status === status).length

  const activeProjects = countByStatus('ACTIVE')
  const completedProjects = countByStatus('COMPLETED')

  const averageProgress =
    projects.length > 0
      ? Math.round(
          projects.reduce(
            (total, project) => total + project.progress,
            0,
          ) / projects.length,
        )
      : 0

  const metrics = [
    {
      label: 'Total projects',
      value: totalProjects,
      description: 'Projects visible to your account',
      icon: FolderKanban,
    },
    {
      label: 'Active projects',
      value: activeProjects,
      description: 'Currently in progress',
      icon: Activity,
    },
    {
      label: 'Completed projects',
      value: completedProjects,
      description: 'Successfully completed',
      icon: ShieldCheck,
    },
    {
      label: 'Average progress',
      value: `${averageProgress}%`,
      description: 'Across visible projects',
      icon: ChartNoAxesCombined,
    },
  ]

  const recentProjects = [...projects]
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() -
        new Date(a.createdAt).getTime(),
    )
    .slice(0, 5)

  const errorMessage =
    error instanceof Error
      ? error.message
      : 'Unable to retrieve project information.'

  return (
    <div className="dashboard-page">
      <section className="welcome-section">
        <div>
          <div className="eyebrow">
            <span className="status-indicator" />
            YOUR ORGANISATION AT A GLANCE
          </div>

          <h1>Workspace overview</h1>

          <p>
            Monitor your projects, people, tasks and resource allocation
            from one central workspace.
          </p>
        </div>

        <div className="welcome-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw
              size={15}
              className={isFetching ? 'spin-icon' : ''}
            />
            Refresh
          </button>

          <Link to="/projects" className="button button-primary">
            <Plus size={16} />
            Explore projects
          </Link>
        </div>
      </section>

      {isError && (
        <section className="dashboard-error" role="alert">
          <AlertCircle size={19} />

          <div>
            <strong>Project information unavailable</strong>
            <p>{errorMessage}</p>
          </div>

          <button
            type="button"
            className="button button-secondary"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </section>
      )}

      <section className="metrics-grid" aria-label="Workspace metrics">
        {metrics.map((metric) => {
          const Icon = metric.icon

          return (
            <article className="metric-card" key={metric.label}>
              <div className="metric-card-top">
                <div className="metric-icon">
                  <Icon size={18} />
                </div>

                <span className="metric-period">
                  {isPending ? 'LOADING' : 'LIVE DATA'}
                </span>
              </div>

              <div className="metric-value">
                {isPending ? '—' : metric.value}
              </div>

              <h2>{metric.label}</h2>
              <p>{metric.description}</p>
            </article>
          )
        })}
      </section>

      <section className="dashboard-grid">
        <article className="dashboard-panel">
          <div className="panel-heading">
            <div>
              <h2>Project overview</h2>
              <p>Distribution of projects by current status</p>
            </div>

            <Link to="/projects" className="panel-action">
              View projects <ArrowUpRight size={14} />
            </Link>
          </div>

          {isPending ? (
            <div className="dashboard-empty-state">
              <Activity size={24} />
              <p>Loading project information...</p>
            </div>
          ) : isError ? (
            <div className="dashboard-empty-state">
              <AlertCircle size={24} />
              <h3>Unable to load project overview</h3>
              <p>Please refresh to try again.</p>
            </div>
          ) : totalProjects === 0 ? (
            <div className="dashboard-empty-state">
              <div className="empty-state-icon">
                <FolderKanban size={23} />
              </div>
              <h3>No projects available</h3>
              <p>
                Projects you are authorised to view will appear here.
              </p>
            </div>
          ) : (
            <div className="project-status-list">
              {statusOrder.map((status) => {
                const count = countByStatus(status)
                const percentage = (count / totalProjects) * 100

                return (
                  <div className="project-status-row" key={status}>
                    <div className="project-status-label">
                      <span className={`status-dot status-${status.toLowerCase()}`} />
                      <span>{statusLabels[status]}</span>
                    </div>

                    <div className="project-status-track">
                      <div
                        className={`project-status-fill status-fill-${status.toLowerCase()}`}
                        style={{ width: `${percentage}%` }}
                      />
                    </div>

                    <strong>{count}</strong>
                  </div>
                )
              })}
            </div>
          )}
        </article>

        <article className="dashboard-panel">
          <div className="panel-heading">
            <div>
              <h2>Quick access</h2>
              <p>Go directly to a workspace module</p>
            </div>
          </div>

          <div className="shortcut-list">
            {shortcuts.map((shortcut) => {
              const Icon = shortcut.icon

              return (
                <Link
                  to={shortcut.path}
                  className="shortcut-item"
                  key={shortcut.title}
                >
                  <div className="shortcut-icon">
                    <Icon size={17} />
                  </div>

                  <div className="shortcut-copy">
                    <strong>{shortcut.title}</strong>
                    <span>{shortcut.description}</span>
                  </div>

                  <ArrowRight className="shortcut-arrow" size={16} />
                </Link>
              )
            })}
          </div>
        </article>
      </section>

      <section className="dashboard-panel">
        <div className="panel-heading">
          <div>
            <h2>Recent projects</h2>
            <p>Your latest accessible projects</p>
          </div>

          <Link to="/projects" className="panel-action">
            All projects <ArrowUpRight size={14} />
          </Link>
        </div>

        {isPending ? (
          <div className="dashboard-empty-state">
            <p>Loading recent projects...</p>
          </div>
        ) : !isError && recentProjects.length === 0 ? (
          <div className="dashboard-empty-state">
            <div className="empty-state-icon">
              <FolderKanban size={23} />
            </div>
            <h3>No recent projects</h3>
            <p>New projects will appear here when available.</p>
          </div>
        ) : !isError ? (
          <div className="recent-project-list">
            {recentProjects.map((project: Project) => (
              <div className="recent-project-item" key={project._id}>
                <div className="recent-project-main">
                  <div className="recent-project-icon">
                    <FolderKanban size={17} />
                  </div>

                  <div className="recent-project-copy">
                    <strong>{project.name}</strong>
                    <span>
                      {project.code} · Created {formatDate(project.createdAt)}
                    </span>
                  </div>
                </div>

                <div className="recent-project-progress">
                  <div className="recent-project-progress-label">
                    <span>{statusLabels[project.status]}</span>
                    <strong>{project.progress}%</strong>
                  </div>

                  <div className="project-progress-track">
                    <div
                      className="project-progress-fill"
                      style={{ width: `${project.progress}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <section className="dashboard-grid">
        <article className="dashboard-panel">
          <div className="panel-heading">
            <div>
              <h2>Recent task activity</h2>
              <p>Keep track of work moving through your teams</p>
            </div>

            <Link to="/tasks" className="panel-action">
              View tasks <ArrowUpRight size={14} />
            </Link>
          </div>

          <div className="dashboard-empty-state">
            <div className="empty-state-icon">
              <Clock3 size={22} />
            </div>

            <h3>Task activity is not connected yet</h3>
            <p>
              The current backend does not expose a general task-list
              endpoint. We will connect task activity using the
              appropriate available reports.
            </p>
          </div>
        </article>

        <article className="dashboard-panel">
          <div className="panel-heading">
            <div>
              <h2>Governance & oversight</h2>
              <p>Visibility into organisational controls</p>
            </div>
          </div>

          <div className="dashboard-empty-state">
            <div className="empty-state-icon">
              <ShieldCheck size={22} />
            </div>

            <h3>Governance centre</h3>
            <p>
              Permissions, approval activity and audit information
              will be displayed here according to your account's access.
            </p>

            <Link to="/audit" className="button button-secondary">
              Explore audit logs <ArrowRight size={14} />
            </Link>
          </div>
        </article>
      </section>

      <section className="integration-notice">
        <div className="integration-notice-icon">
          <Network size={18} />
        </div>

        <div>
          <strong>Live project data connected</strong>
          <p>
            Project information is retrieved from your authenticated
            workspace. Other dashboard modules will be connected in
            subsequent implementation steps.
          </p>
        </div>
      </section>
    </div>
  )
}

export default DashboardPage
