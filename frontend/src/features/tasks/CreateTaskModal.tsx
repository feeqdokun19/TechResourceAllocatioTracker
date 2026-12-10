import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { AlertCircle, LoaderCircle, X } from 'lucide-react'
import axios from 'axios'

import type { ApiErrorResponse } from '../../types/api'
import { getProjects } from '../projects/project.service'
import type { Project } from '../projects/project.types'
import { createTask } from './task.service'
import type { CreateTaskInput, Task } from './task.types'

interface CreateTaskModalProps {
  onClose: () => void
  onCreated: (task: Task) => void
}

const taskFormSchema = z.object({
  projectId: z.string().min(1, 'Select a project.'),
  title: z
    .string()
    .trim()
    .min(3, 'Task title must contain at least 3 characters.')
    .max(150, 'Task title cannot exceed 150 characters.'),
  description: z
    .string()
    .max(2000, 'Description cannot exceed 2000 characters.'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  estimatedHours: z.string().refine(
    (value) =>
      value === '' ||
      (Number.isFinite(Number(value)) &&
        Number(value) >= 0 &&
        Number(value) <= 10000),
    'Enter a value between 0 and 10,000 hours.',
  ),
  dueDate: z.string(),
})

type TaskFormValues = z.infer<typeof taskFormSchema>

function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    return (
      error.response?.data?.message ??
      'The task could not be created. Please try again.'
    )
  }

  return 'The task could not be created. Please try again.'
}

function CreateTaskModal({
  onClose,
  onCreated,
}: CreateTaskModalProps) {
  const queryClient = useQueryClient()

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: getProjects,
  })

  const eligibleProjects = useMemo(
    () =>
      (projectsQuery.data?.projects ?? []).filter(
        (project: Project) =>
          project.status === 'PLANNING' ||
          project.status === 'ACTIVE',
      ),
    [projectsQuery.data],
  )

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: {
      projectId: '',
      title: '',
      description: '',
      priority: 'MEDIUM',
      estimatedHours: '',
      dueDate: '',
    },
  })

  const mutation = useMutation({
    mutationFn: (input: CreateTaskInput) => createTask(input),
    onSuccess: async (task) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      ])
      reset()
      onCreated(task)
    },
  })

  const onSubmit = (values: TaskFormValues) => {
    const payload: CreateTaskInput = {
      projectId: values.projectId,
      title: values.title.trim(),
      description: values.description.trim() || undefined,
      priority: values.priority,
      estimatedHours:
        values.estimatedHours === ''
          ? undefined
          : Number(values.estimatedHours),
      dueDate: values.dueDate || undefined,
    }

    mutation.mutate(payload)
  }

  return (
    <div
      className="task-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !mutation.isPending) {
          onClose()
        }
      }}
    >
      <section
        className="task-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-task-title"
      >
        <header className="task-modal-header">
          <div>
            <span className="task-modal-eyebrow">TASK MANAGEMENT</span>
            <h2 id="create-task-title">Create task</h2>
            <p>Define the work required and associate it with a project.</p>
          </div>

          <button
            type="button"
            className="task-modal-close"
            aria-label="Close create task form"
            onClick={onClose}
            disabled={mutation.isPending}
          >
            <X size={19} />
          </button>
        </header>

        <form
          className="task-form"
          onSubmit={(event) => void handleSubmit(onSubmit)(event)}
          noValidate
        >
          {mutation.isError && (
            <div className="task-form-alert" role="alert">
              <AlertCircle size={17} />
              <span>{getApiErrorMessage(mutation.error)}</span>
            </div>
          )}

          <div className="task-form-grid">
            <label className="task-form-field task-form-full">
              <span>Project *</span>
              <select
                {...register('projectId')}
                disabled={projectsQuery.isPending || projectsQuery.isError}
              >
                <option value="">
                  {projectsQuery.isPending
                    ? 'Loading projects...'
                    : 'Select a project'}
                </option>
                {eligibleProjects.map((project) => (
                  <option key={project._id} value={project._id}>
                    {project.name} ({project.code}) —{' '}
                    {project.status === 'PLANNING' ? 'Planning' : 'Active'}
                  </option>
                ))}
              </select>
              {errors.projectId && <small>{errors.projectId.message}</small>}
              {projectsQuery.isError && (
                <small>
                  Could not load projects. Close and reopen this form to retry.
                </small>
              )}
              {!projectsQuery.isPending &&
                !projectsQuery.isError &&
                eligibleProjects.length === 0 && (
                  <small>
                    No Planning or Active projects are available to you.
                  </small>
                )}
            </label>

            <label className="task-form-field task-form-full">
              <span>Task title *</span>
              <input
                {...register('title')}
                placeholder="e.g. Implement user authentication"
                maxLength={150}
              />
              {errors.title && <small>{errors.title.message}</small>}
            </label>

            <label className="task-form-field">
              <span>Priority *</span>
              <select {...register('priority')}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
              {errors.priority && <small>{errors.priority.message}</small>}
            </label>

            <label className="task-form-field">
              <span>Estimated hours</span>
              <input
                type="number"
                min="0"
                max="10000"
                step="0.5"
                placeholder="e.g. 8"
                {...register('estimatedHours')}
              />
              {errors.estimatedHours && (
                <small>{errors.estimatedHours.message}</small>
              )}
            </label>

            <label className="task-form-field task-form-full">
              <span>Due date</span>
              <input type="date" {...register('dueDate')} />
              {errors.dueDate && <small>{errors.dueDate.message}</small>}
            </label>

            <label className="task-form-field task-form-full">
              <span>Description</span>
              <textarea
                {...register('description')}
                rows={4}
                maxLength={2000}
                placeholder="Describe the expected work, requirements and deliverables..."
              />
              {errors.description && (
                <small>{errors.description.message}</small>
              )}
            </label>
          </div>

          <div className="task-form-note">
            New tasks start with Todo status. Developer assignments are managed
            separately.
          </div>

          <footer className="task-form-actions">
            <button
              type="button"
              className="projects-button projects-button-secondary"
              onClick={onClose}
              disabled={mutation.isPending}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="projects-button project-button-primary"
              disabled={
                mutation.isPending ||
                projectsQuery.isPending ||
                projectsQuery.isError ||
                eligibleProjects.length === 0
              }
            >
              {mutation.isPending ? (
                <>
                  <LoaderCircle size={15} className="projects-spin" />
                  Creating...
                </>
              ) : (
                'Create task'
              )}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}

export default CreateTaskModal
