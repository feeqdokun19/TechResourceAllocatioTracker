import { useEffect, useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { AlertCircle, LoaderCircle, X } from 'lucide-react'
import axios from 'axios'

import type { ApiErrorResponse } from '../../types/api'
import {
  createProject,
  getDepartments,
  getResourceManagers,
} from './project.service'
import type { CreateProjectInput } from './project.types'

interface CreateProjectModalProps {
  onClose: () => void
}

const projectFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, 'Project name must contain at least 3 characters.')
      .max(150, 'Project name cannot exceed 150 characters.'),
    code: z
      .string()
      .trim()
      .min(2, 'Project code must contain at least 2 characters.')
      .max(30, 'Project code cannot exceed 30 characters.')
      .regex(
        /^[A-Za-z0-9_-]+$/,
        'Use only letters, numbers, hyphens and underscores.',
      ),
    description: z
      .string()
      .max(2000, 'Description cannot exceed 2000 characters.'),
    departmentId: z.string().min(1, 'Select a department.'),
    ownerId: z.string().min(1, 'Select a project owner.'),
    startDate: z.string().min(1, 'Select a start date.'),
    targetEndDate: z.string().min(1, 'Select a target end date.'),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  })
  .refine(
    (values) => values.targetEndDate >= values.startDate,
    {
      message: 'Target end date cannot be earlier than the start date.',
      path: ['targetEndDate'],
    },
  )

type ProjectFormValues = z.infer<typeof projectFormSchema>

function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    return (
      error.response?.data?.message ??
      'The project could not be created. Please try again.'
    )
  }

  return 'The project could not be created. Please try again.'
}

function CreateProjectModal({ onClose }: CreateProjectModalProps) {
  const queryClient = useQueryClient()

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: getDepartments,
  })

  const managersQuery = useQuery({
    queryKey: ['staff-directory', 'RESOURCE_MANAGER'],
    queryFn: getResourceManagers,
  })

  const {
    register,
    handleSubmit,
    control,
    setValue,
    reset,
    formState: { errors },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: {
      name: '',
      code: '',
      description: '',
      departmentId: '',
      ownerId: '',
      startDate: '',
      targetEndDate: '',
      priority: 'MEDIUM',
    },
  })

  const selectedDepartmentId = useWatch({
    control,
    name: 'departmentId',
  })

  useEffect(() => {
    setValue('ownerId', '')
  }, [selectedDepartmentId, setValue])

  const eligibleManagers = useMemo(() => {
    const managers = managersQuery.data ?? []

    if (!selectedDepartmentId) return []

    return managers.filter(
      (manager) =>
        manager.department === null ||
        manager.department._id === selectedDepartmentId,
    )
  }, [managersQuery.data, selectedDepartmentId])

  const mutation = useMutation({
    mutationFn: (input: CreateProjectInput) => createProject(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects'] })
      reset()
      onClose()
    },
  })

  const onSubmit = (values: ProjectFormValues) => {
    const payload: CreateProjectInput = {
      name: values.name.trim(),
      code: values.code.trim().toUpperCase(),
      description: values.description.trim() || undefined,
      departmentId: values.departmentId,
      ownerId: values.ownerId,
      startDate: values.startDate,
      targetEndDate: values.targetEndDate,
      priority: values.priority,
    }

    mutation.mutate(payload)
  }

  const departments = departmentsQuery.data ?? []

  return (
    <div
      className="project-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !mutation.isPending) {
          onClose()
        }
      }}
    >
      <section
        className="project-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-project-title"
      >
        <header className="project-modal-header">
          <div>
            <span className="project-modal-eyebrow">PROJECT MANAGEMENT</span>
            <h2 id="create-project-title">Create project</h2>
            <p>Set up a new project and assign its department and owner.</p>
          </div>

          <button
            type="button"
            className="project-modal-close"
            aria-label="Close create project form"
            onClick={onClose}
            disabled={mutation.isPending}
          >
            <X size={19} />
          </button>
        </header>

        <form
          className="project-form"
          onSubmit={(event) => void handleSubmit(onSubmit)(event)}
          noValidate
        >
          {mutation.isError && (
            <div className="project-form-alert" role="alert">
              <AlertCircle size={17} />
              <span>{getApiErrorMessage(mutation.error)}</span>
            </div>
          )}

          <div className="project-form-grid">
            <label className="project-form-field">
              <span>Project name *</span>
              <input
                {...register('name')}
                placeholder="e.g. Enterprise Resource Platform"
                maxLength={150}
              />
              {errors.name && (
                <small>{errors.name.message}</small>
              )}
            </label>

            <label className="project-form-field">
              <span>Project code *</span>
              <input
                {...register('code')}
                placeholder="e.g. ERP-2027"
                maxLength={30}
                onChange={(event) => {
                  event.target.value = event.target.value.toUpperCase()
                  register('code').onChange(event)
                }}
              />
              {errors.code && (
                <small>{errors.code.message}</small>
              )}
            </label>

            <label className="project-form-field">
              <span>Department *</span>
              <select
                {...register('departmentId')}
                disabled={departmentsQuery.isPending}
              >
                <option value="">
                  {departmentsQuery.isPending
                    ? 'Loading departments...'
                    : 'Select department'}
                </option>
                {departments.map((department) => (
                  <option key={department._id} value={department._id}>
                    {department.name} ({department.code})
                  </option>
                ))}
              </select>
              {errors.departmentId && (
                <small>{errors.departmentId.message}</small>
              )}
              {departmentsQuery.isError && (
                <small>Could not load departments. Close and reopen the form to retry.</small>
              )}
              {!departmentsQuery.isPending &&
                !departmentsQuery.isError &&
                departments.length === 0 && (
                  <small>No active departments are available.</small>
                )}
            </label>

            <label className="project-form-field">
              <span>Project owner *</span>
              <select
                {...register('ownerId')}
                disabled={
                  !selectedDepartmentId ||
                  managersQuery.isPending ||
                  managersQuery.isError
                }
              >
                <option value="">
                  {!selectedDepartmentId
                    ? 'Select a department first'
                    : managersQuery.isPending
                      ? 'Loading Resource Managers...'
                      : 'Select project owner'}
                </option>
                {eligibleManagers.map((manager) => (
                  <option key={manager._id} value={manager._id}>
                    {manager.firstName} {manager.lastName} —{' '}
                    {manager.department
                      ? manager.department.name
                      : 'Central'}
                  </option>
                ))}
              </select>
              {errors.ownerId && (
                <small>{errors.ownerId.message}</small>
              )}
              {managersQuery.isError && (
                <small>Could not load Resource Managers. Close and reopen the form to retry.</small>
              )}
              {selectedDepartmentId &&
                !managersQuery.isPending &&
                !managersQuery.isError &&
                eligibleManagers.length === 0 && (
                  <small>No eligible Resource Managers were found for this department.</small>
                )}
            </label>

            <label className="project-form-field">
              <span>Start date *</span>
              <input type="date" {...register('startDate')} />
              {errors.startDate && (
                <small>{errors.startDate.message}</small>
              )}
            </label>

            <label className="project-form-field">
              <span>Target end date *</span>
              <input type="date" {...register('targetEndDate')} />
              {errors.targetEndDate && (
                <small>{errors.targetEndDate.message}</small>
              )}
            </label>

            <label className="project-form-field">
              <span>Priority *</span>
              <select {...register('priority')}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </label>

            <label className="project-form-field project-form-description">
              <span>Description</span>
              <textarea
                {...register('description')}
                rows={4}
                maxLength={2000}
                placeholder="Describe the purpose, scope and expected outcome of this project..."
              />
              {errors.description && (
                <small>{errors.description.message}</small>
              )}
            </label>
          </div>

          <div className="project-form-note">
            New projects are created with Planning status and 0% progress.
          </div>

          <footer className="project-form-actions">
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
                departmentsQuery.isPending ||
                managersQuery.isPending ||
                departments.length === 0
              }
            >
              {mutation.isPending ? (
                <>
                  <LoaderCircle size={15} className="projects-spin" />
                  Creating...
                </>
              ) : (
                'Create project'
              )}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}

export default CreateProjectModal
