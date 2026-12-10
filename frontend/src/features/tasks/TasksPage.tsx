import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Clock3,
  ListTodo,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react'

import { useAuth } from '../auth/useAuth'
import { getProjects } from '../projects/project.service'
import type { Project } from '../projects/project.types'
import CreateTaskModal from './CreateTaskModal'
import { getTasks } from './task.service'
import type {
  Task,
  TaskPriority,
  TaskStatus,
} from './task.types'

import './TasksPage.css'

const PAGE_SIZE = 10

type StatusFilter = 'ALL' | TaskStatus
type PriorityFilter = 'ALL' | TaskPriority

const EMPTY_TASKS: Task[] = []
const EMPTY_PROJECTS: Project[] = []

const statusLabels: Record<TaskStatus, string> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  BLOCKED: 'Blocked',
  AWAITING_APPROVAL: 'Awaiting approval',
  DONE: 'Done',
}

const priorityLabels: Record<TaskPriority, string> = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
}

const formatDate = (value: string | null) => {
  if (!value) return '—'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function TasksPage() {
  const { user } = useAuth()

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [recentlyCreatedTask, setRecentlyCreatedTask] =
    useState<Task | null>(null)

  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('ALL')
  const [priority, setPriority] = useState<PriorityFilter>('ALL')
  const [projectId, setProjectId] = useState('ALL')
  const [page, setPage] = useState(1)

  const canCreateTask = [
    'SUPER_ADMIN',
    'ADMIN',
    'RESOURCE_MANAGER',
    'MINI_ADMIN',
  ].includes(user?.role ?? '')

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(1)
    }, 350)

    return () => window.clearTimeout(timeout)
  }, [search])

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: getProjects,
  })

  const projects = projectsQuery.data?.projects ?? EMPTY_PROJECTS

  const projectNames = useMemo(
    () => new Map(projects.map((project) => [project._id, project])),
    [projects],
  )

  const taskFilters = useMemo(
    () => ({
      page,
      limit: PAGE_SIZE,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(status !== 'ALL' ? { status } : {}),
      ...(priority !== 'ALL' ? { priority } : {}),
      ...(projectId !== 'ALL' ? { projectId } : {}),
    }),
    [page, debouncedSearch, status, priority, projectId],
  )

  const {
    data,
    isPending,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['tasks', taskFilters],
    queryFn: () => getTasks(taskFilters),
  })

  const tasks = data?.tasks ?? EMPTY_TASKS
  const pagination = data?.pagination

  const todoCount = tasks.filter((task) => task.status === 'TODO').length
  const inProgressCount = tasks.filter(
    (task) => task.status === 'IN_PROGRESS',
  ).length
  const completedCount = tasks.filter(
    (task) => task.status === 'DONE',
  ).length

  const hasFilters =
    Boolean(search.trim()) ||
    status !== 'ALL' ||
    priority !== 'ALL' ||
    projectId !== 'ALL'

  const errorMessage =
    error instanceof Error
      ? error.message
      : 'Unable to retrieve tasks. Please try again.'

  const clearFilters = () => {
    setSearch('')
    setDebouncedSearch('')
    setStatus('ALL')
    setPriority('ALL')
    setProjectId('ALL')
    setPage(1)
  }

  const handleTaskCreated = (task: Task) => {
    setRecentlyCreatedTask(task)
    setIsCreateModalOpen(false)
    setPage(1)
    setSearch('')
    setDebouncedSearch('')
    setStatus('ALL')
    setPriority('ALL')
    setProjectId('ALL')
  }

  return (
    <div className="tasks-page">
      <section className="tasks-heading">
        <div>
          <div className="tasks-eyebrow">
            <ListTodo size={14} />
            WORKSPACE / TASKS
          </div>

          <h1>Tasks</h1>

          <p>
            Organise project work, coordinate assignments and track task
            delivery across your teams.
          </p>
        </div>

        <div className="tasks-heading-actions">
          {canCreateTask && (
            <button
              type="button"
              className="projects-button project-button-primary"
              onClick={() => setIsCreateModalOpen(true)}
            >
              <Plus size={16} />
              Create task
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

      {recentlyCreatedTask && (
        <section className="tasks-success-banner" role="status">
          <CheckCircle2 size={19} />
          <div>
            <strong>Task created successfully</strong>
            <p>
              “{recentlyCreatedTask.title}” has been created successfully.
              The task directory has been refreshed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRecentlyCreatedTask(null)}
            aria-label="Dismiss success message"
          >
            ×
          </button>
        </section>
      )}

      <section className="tasks-summary" aria-label="Task summary">
        <article className="tasks-summary-card">
          <span className="tasks-summary-icon">
            <ClipboardList size={18} />
          </span>
          <div>
            <span>Total matching tasks</span>
            <strong>{isPending ? '—' : pagination?.total ?? 0}</strong>
          </div>
        </article>

        <article className="tasks-summary-card">
          <span className="tasks-summary-icon summary-todo">
            <Clock3 size={18} />
          </span>
          <div>
            <span>To do</span>
            <strong>{isPending ? '—' : todoCount}</strong>
            <small>On this page</small>
          </div>
        </article>

        <article className="tasks-summary-card">
          <span className="tasks-summary-icon summary-progress">
            <RefreshCw size={18} />
          </span>
          <div>
            <span>In progress</span>
            <strong>{isPending ? '—' : inProgressCount}</strong>
            <small>On this page</small>
          </div>
        </article>

        <article className="tasks-summary-card">
          <span className="tasks-summary-icon summary-done">
            <CheckCircle2 size={18} />
          </span>
          <div>
            <span>Completed</span>
            <strong>{isPending ? '—' : completedCount}</strong>
            <small>On this page</small>
          </div>
        </article>
      </section>

      {isError && (
        <section className="projects-error" role="alert">
          <AlertCircle size={19} />
          <div>
            <strong>Tasks could not be loaded</strong>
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

      <section className="tasks-workspace-panel">
        <div className="tasks-panel-heading">
          <div>
            <span className="tasks-panel-eyebrow">TASK WORKSPACE</span>
            <h2>Task directory</h2>
            <p>
              Search and monitor tasks across the projects you are authorised
              to access.
            </p>
          </div>
        </div>

        <div className="tasks-toolbar">
          <label className="tasks-search">
            <Search size={17} />
            <input
              type="search"
              placeholder="Search task title or description..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <div className="tasks-filters">
            <label>
              <span>Project</span>
              <select
                value={projectId}
                onChange={(event) => {
                  setProjectId(event.target.value)
                  setPage(1)
                }}
              >
                <option value="ALL">All projects</option>
                {projects.map((project) => (
                  <option key={project._id} value={project._id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Status</span>
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as StatusFilter)
                  setPage(1)
                }}
              >
                <option value="ALL">All statuses</option>
                <option value="TODO">To do</option>
                <option value="IN_PROGRESS">In progress</option>
                <option value="BLOCKED">Blocked</option>
                <option value="AWAITING_APPROVAL">Awaiting approval</option>
                <option value="DONE">Done</option>
              </select>
            </label>

            <label>
              <span>Priority</span>
              <select
                value={priority}
                onChange={(event) => {
                  setPriority(event.target.value as PriorityFilter)
                  setPage(1)
                }}
              >
                <option value="ALL">All priorities</option>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </label>
          </div>
        </div>

        <div className="tasks-list-heading">
          <div>
            <h3>Task records</h3>
            <p>
              {isPending
                ? 'Retrieving tasks...'
                : `${tasks.length} displayed of ${pagination?.total ?? 0} matching tasks`}
            </p>
          </div>

          {isFetching && !isPending && (
            <span className="tasks-updating">
              <RefreshCw size={12} className="projects-spin" />
              Updating
            </span>
          )}
        </div>

        {isPending ? (
          <div className="tasks-loading" aria-label="Loading tasks">
            {Array.from({ length: 5 }, (_, index) => (
              <div className="tasks-skeleton-row" key={index}>
                <span />
                <span />
                <span />
                <span />
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="tasks-empty-state">
            <AlertCircle size={25} />
            <h3>Task directory unavailable</h3>
            <p>Refresh the page or try again in a moment.</p>
            <button
              type="button"
              className="projects-button projects-button-secondary"
              onClick={() => void refetch()}
            >
              Try again
            </button>
          </div>
        ) : tasks.length === 0 ? (
          <div className="tasks-empty-state">
            <div className="tasks-empty-icon">
              <ClipboardList size={27} />
            </div>

            <h3>
              {hasFilters
                ? 'No matching tasks'
                : 'No tasks available yet'}
            </h3>

            <p>
              {hasFilters
                ? 'Try changing your search or filters to find tasks.'
                : 'Tasks associated with projects you can access will appear here.'}
            </p>

            {hasFilters ? (
              <button
                type="button"
                className="projects-button projects-button-secondary"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            ) : canCreateTask ? (
              <button
                type="button"
                className="projects-button project-button-primary"
                onClick={() => setIsCreateModalOpen(true)}
              >
                <Plus size={15} />
                Create your first task
              </button>
            ) : (
              <div className="tasks-permission-note">
                <ShieldCheck size={16} />
                Contact your project administrator if you need task-creation
                access.
              </div>
            )}
          </div>
        ) : (
          <div className="tasks-table-wrap">
            <table className="tasks-table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Project</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Est. hours</th>
                  <th>Due date</th>
                  <th>Last updated</th>
                </tr>
              </thead>

              <tbody>
                {tasks.map((task) => {
                  const project = projectNames.get(task.projectId)

                  return (
                    <tr key={task._id}>
                      <td>
                        <div className="task-name-cell">
                          <strong>{task.title}</strong>
                          {task.description && (
                            <span title={task.description}>
                              {task.description}
                            </span>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="task-project-cell">
                          <strong>{project?.name ?? 'Project'}</strong>
                          {project?.code && <span>{project.code}</span>}
                        </div>
                      </td>

                      <td>
                        <span
                          className={`task-status-badge task-status-${task.status.toLowerCase()}`}
                        >
                          <span />
                          {statusLabels[task.status]}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`task-priority task-priority-${task.priority.toLowerCase()}`}
                        >
                          {priorityLabels[task.priority]}
                        </span>
                      </td>

                      <td>
                        <span className="task-hours">
                          {task.estimatedHours === null
                            ? '—'
                            : `${task.estimatedHours}h`}
                        </span>
                      </td>

                      <td>
                        <span className="task-date">
                          {formatDate(task.dueDate)}
                        </span>
                      </td>

                      <td>
                        <span className="task-date">
                          {formatDate(task.updatedAt)}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {!isPending && !isError && (pagination?.totalPages ?? 0) > 1 && (
          <div className="tasks-pagination">
            <span>
              Page {pagination?.page ?? page} of {pagination?.totalPages ?? 1}
              {' · '}
              {pagination?.total ?? 0} tasks
            </span>

            <div>
              <button
                type="button"
                className="projects-button projects-button-secondary"
                disabled={page <= 1 || isFetching}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Previous
              </button>

              <button
                type="button"
                className="projects-button projects-button-secondary"
                disabled={
                  page >= (pagination?.totalPages ?? 1) || isFetching
                }
                onClick={() =>
                  setPage((current) =>
                    Math.min(pagination?.totalPages ?? current, current + 1),
                  )
                }
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {isCreateModalOpen && (
        <CreateTaskModal
          onClose={() => setIsCreateModalOpen(false)}
          onCreated={handleTaskCreated}
        />
      )}
    </div>
  )
}

export default TasksPage
