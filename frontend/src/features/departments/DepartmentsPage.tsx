import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import {
  AlertCircle,
  Building2,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserRound,
  UserRoundX,
  X,
} from 'lucide-react'

import type { ApiErrorResponse } from '../../types/api'
import { useAuth } from '../auth/useAuth'
import {
  appointDepartmentHead,
  createDepartment,
  getDepartments,
  getStaffDirectory,
  removeDepartmentHead,
  updateDepartment,
} from './department.service'
import type {
  CreateDepartmentInput,
  Department,
  StaffDirectoryEmployee,
  UpdateDepartmentInput,
} from './department.types'

import './DepartmentsPage.css'

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    return error.response?.data?.message ?? 'The request could not be completed.'
  }

  return 'The request could not be completed. Please try again.'
}

function formatName(employee: StaffDirectoryEmployee): string {
  return `${employee.firstName} ${employee.lastName}`
}

const EMPTY_DEPARTMENTS: Department[] = []

function DepartmentsPage() {
  const queryClient = useQueryClient()
  const { user } = useAuth()

  const isSuperAdmin = user?.role === 'SUPER_ADMIN'
  const canManageDepartments =
    user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN'

  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingDepartment, setEditingDepartment] =
    useState<Department | null>(null)
  const [formError, setFormError] = useState('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE')
  const [headDepartment, setHeadDepartment] = useState<Department | null>(null)
  const [selectedHeadId, setSelectedHeadId] = useState('')

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: getDepartments,
  })

  const staffQuery = useQuery({
    queryKey: ['departments', 'head-candidates'],
    queryFn: () =>
      getStaffDirectory({
        page: 1,
        limit: 100,
        employmentStatus: 'ACTIVE',
      }),
    enabled: isSuperAdmin,
  })

  const candidates = useMemo(
    () =>
      (staffQuery.data?.employees ?? []).filter(
        (employee) =>
          employee.department &&
          (employee.role === 'ADMIN' || employee.role === 'RESOURCE_MANAGER'),
      ),
    [staffQuery.data],
  )

  const departments = departmentsQuery.data?.departments ?? EMPTY_DEPARTMENTS

  const filteredDepartments = useMemo(() => {
    const query = search.trim().toLowerCase()

    if (!query) return departments

    return departments.filter(
      (department) =>
        department.name.toLowerCase().includes(query) ||
        department.code.toLowerCase().includes(query) ||
        (department.description ?? '').toLowerCase().includes(query),
    )
  }, [departments, search])

  const refreshDepartments = async () => {
    await queryClient.invalidateQueries({ queryKey: ['departments'] })
  }

  const createMutation = useMutation({
    mutationFn: createDepartment,
    onSuccess: async () => {
      await refreshDepartments()
      closeForm()
    },
    onError: (error) => setFormError(getErrorMessage(error)),
  })

  const updateMutation = useMutation({
    mutationFn: ({
      departmentId,
      input,
    }: {
      departmentId: string
      input: UpdateDepartmentInput
    }) => updateDepartment(departmentId, input),
    onSuccess: async () => {
      await refreshDepartments()
      closeForm()
    },
    onError: (error) => setFormError(getErrorMessage(error)),
  })

  const appointMutation = useMutation({
    mutationFn: ({
      departmentId,
      userId,
    }: {
      departmentId: string
      userId: string
    }) => appointDepartmentHead(departmentId, userId),
    onSuccess: async () => {
      await refreshDepartments()
      closeHeadDialog()
    },
  })

  const removeHeadMutation = useMutation({
    mutationFn: removeDepartmentHead,
    onSuccess: refreshDepartments,
  })

  const isSaving = createMutation.isPending || updateMutation.isPending

  function closeForm() {
    setShowForm(false)
    setEditingDepartment(null)
    setName('')
    setCode('')
    setDescription('')
    setStatus('ACTIVE')
    setFormError('')
    createMutation.reset()
    updateMutation.reset()
  }

  function openCreateForm() {
    setEditingDepartment(null)
    setName('')
    setCode('')
    setDescription('')
    setStatus('ACTIVE')
    setFormError('')
    setShowForm(true)
  }

  function openEditForm(department: Department) {
    setEditingDepartment(department)
    setName(department.name)
    setCode(department.code)
    setDescription(department.description ?? '')
    setStatus(department.status)
    setFormError('')
    setShowForm(true)
  }

  function closeHeadDialog() {
    setHeadDepartment(null)
    setSelectedHeadId('')
    appointMutation.reset()
  }

  function submitDepartment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')

    const input: CreateDepartmentInput = {
      name: name.trim(),
      code: code.trim().toUpperCase(),
      description: description.trim(),
    }

    if (editingDepartment) {
      updateMutation.mutate({
        departmentId: editingDepartment._id,
        input: { ...input, status },
      })
    } else {
      createMutation.mutate(input)
    }
  }

  function openHeadDialog(department: Department) {
    setHeadDepartment(department)
    setSelectedHeadId('')
  }

  function submitHead(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!headDepartment || !selectedHeadId) return

    appointMutation.mutate({
      departmentId: headDepartment._id,
      userId: selectedHeadId,
    })
  }

  function getHeadName(department: Department): string {
    if (!department.headOfDepartmentId) return 'Not assigned'

    const employee = staffQuery.data?.employees.find(
      (candidate) => candidate._id === department.headOfDepartmentId,
    )

    return employee ? formatName(employee) : 'Head assigned'
  }

  const activeCount = departments.filter(
    (department) => department.status === 'ACTIVE',
  ).length

  const assignedCount = departments.filter(
    (department) => Boolean(department.headOfDepartmentId),
  ).length

  return (
    <main className="departments-page">
      <header className="departments-heading">
        <div>
          <span className="departments-eyebrow">
            <Building2 size={14} />
            ORGANISATION / DEPARTMENTS
          </span>
          <h1>Departments</h1>
          <p>
            Organise your workforce into departments and manage departmental
            leadership.
          </p>
        </div>

        <div className="departments-heading-actions">
          {canManageDepartments && (
            <button
              type="button"
              className="departments-button departments-button-primary"
              onClick={openCreateForm}
            >
              <Plus size={16} />
              Add department
            </button>
          )}

          <button
            type="button"
            className="departments-button departments-button-secondary"
            onClick={() => void departmentsQuery.refetch()}
            disabled={departmentsQuery.isFetching}
          >
            <RefreshCw
              size={15}
              className={departmentsQuery.isFetching ? 'departments-spin' : ''}
            />
            Refresh
          </button>
        </div>
      </header>

      <section className="departments-summary">
        <article className="departments-summary-card">
          <span className="departments-summary-icon">
            <Building2 size={19} />
          </span>
          <div>
            <span>Active departments</span>
            <strong>{departmentsQuery.isPending ? '—' : activeCount}</strong>
          </div>
        </article>

        <article className="departments-summary-card">
          <span className="departments-summary-icon departments-summary-green">
            <ShieldCheck size={19} />
          </span>
          <div>
            <span>With department heads</span>
            <strong>{departmentsQuery.isPending ? '—' : assignedCount}</strong>
          </div>
        </article>

        <article className="departments-summary-card">
          <span className="departments-summary-icon departments-summary-muted">
            <UserRound size={19} />
          </span>
          <div>
            <span>Without department heads</span>
            <strong>
              {departmentsQuery.isPending ? '—' : departments.length - assignedCount}
            </strong>
          </div>
        </article>
      </section>

      {departmentsQuery.isError && (
        <div className="departments-error" role="alert">
          <AlertCircle size={18} />
          <div>
            <strong>Departments could not be loaded</strong>
            <p>{getErrorMessage(departmentsQuery.error)}</p>
          </div>
          <button
            type="button"
            className="departments-button departments-button-secondary"
            onClick={() => void departmentsQuery.refetch()}
          >
            Try again
          </button>
        </div>
      )}

      {appointMutation.isError && (
        <div className="departments-error" role="alert">
          <AlertCircle size={18} />
          <p>{getErrorMessage(appointMutation.error)}</p>
        </div>
      )}

      {removeHeadMutation.isError && (
        <div className="departments-error" role="alert">
          <AlertCircle size={18} />
          <p>{getErrorMessage(removeHeadMutation.error)}</p>
        </div>
      )}

      <section className="departments-list-panel">
        <div className="departments-list-heading">
          <div>
            <h2>Department directory</h2>
            <p>View departments and their assigned leadership.</p>
          </div>
          <span className="departments-result-count">
            {departmentsQuery.isPending
              ? 'Loading'
              : `${filteredDepartments.length} department${filteredDepartments.length === 1 ? '' : 's'}`}
          </span>
        </div>

        <div className="departments-toolbar">
          <label className="departments-search">
            <Search size={16} />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search department name or code..."
              aria-label="Search departments"
            />
          </label>
        </div>

        {departmentsQuery.isPending ? (
          <div className="departments-empty">
            <RefreshCw size={22} className="departments-spin" />
            <p>Loading departments...</p>
          </div>
        ) : !departmentsQuery.isError && filteredDepartments.length === 0 ? (
          <div className="departments-empty">
            <Building2 size={25} />
            <strong>
              {search.trim() ? 'No matching departments' : 'No departments yet'}
            </strong>
            <p>
              {search.trim()
                ? 'Try another search term.'
                : 'Create a department to organise your workforce.'}
            </p>
            {!search.trim() && canManageDepartments && (
              <button
                type="button"
                className="departments-button departments-button-primary"
                onClick={openCreateForm}
              >
                <Plus size={15} />
                Add first department
              </button>
            )}
          </div>
        ) : (
          <div className="departments-table-wrap">
            <table className="departments-table">
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Code</th>
                  <th>Department head</th>
                  <th>Status</th>
                  {(canManageDepartments || isSuperAdmin) && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredDepartments.map((department) => (
                  <tr key={department._id}>
                    <td>
                      <div className="departments-name-cell">
                        <span className="departments-row-icon">
                          <Building2 size={16} />
                        </span>
                        <div>
                          <strong>{department.name}</strong>
                          <span>{department.description || 'No description'}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="departments-code">{department.code}</span>
                    </td>
                    <td>
                      <div className="departments-head-cell">
                        <UserRound size={15} />
                        {getHeadName(department)}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`departments-status ${department.status === 'ACTIVE' ? 'is-active' : 'is-inactive'}`}
                      >
                        <span />
                        {department.status}
                      </span>
                    </td>
                    {(canManageDepartments || isSuperAdmin) && (
                      <td>
                        <div className="departments-row-actions">
                          {canManageDepartments && (
                            <button
                              type="button"
                              className="departments-icon-button"
                              title="Edit department"
                              aria-label={`Edit ${department.name}`}
                              onClick={() => openEditForm(department)}
                            >
                              <Edit3 size={15} />
                            </button>
                          )}
                          {isSuperAdmin && (
                            <>
                              <button
                                type="button"
                                className="departments-icon-button"
                                title="Appoint department head"
                                aria-label={`Appoint head for ${department.name}`}
                                onClick={() => openHeadDialog(department)}
                              >
                                <UserRound size={15} />
                              </button>
                              {department.headOfDepartmentId && (
                                <button
                                  type="button"
                                  className="departments-icon-button departments-icon-danger"
                                  title="Remove department head"
                                  aria-label={`Remove head from ${department.name}`}
                                  disabled={removeHeadMutation.isPending}
                                  onClick={() => {
                                    if (
                                      window.confirm(
                                        `Remove the current head of ${department.name}?`,
                                      )
                                    ) {
                                      removeHeadMutation.mutate(department._id)
                                    }
                                  }}
                                >
                                  <UserRoundX size={15} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showForm && (
        <div className="departments-modal-backdrop">
          <section
            className="departments-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="department-form-title"
          >
            <div className="departments-modal-heading">
              <div>
                <span className="departments-eyebrow">DEPARTMENT DETAILS</span>
                <h2 id="department-form-title">
                  {editingDepartment ? 'Edit department' : 'Create department'}
                </h2>
              </div>
              <button
                type="button"
                className="departments-icon-button"
                onClick={closeForm}
                disabled={isSaving}
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={submitDepartment}>
              <label className="departments-field">
                <span>Department name</span>
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Engineering"
                />
              </label>

              <label className="departments-field">
                <span>Department code</span>
                <input
                  required
                  minLength={2}
                  maxLength={15}
                  pattern="[A-Za-z0-9_-]+"
                  value={code}
                  onChange={(event) => setCode(event.target.value.toUpperCase())}
                  placeholder="e.g. ENG"
                />
                <small>Letters, numbers, underscores and hyphens only.</small>
              </label>

              <label className="departments-field">
                <span>Description</span>
                <textarea
                  maxLength={500}
                  rows={3}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Briefly describe this department..."
                />
              </label>

              {editingDepartment && (
                <label className="departments-field">
                  <span>Status</span>
                  <select
                    value={status}
                    onChange={(event) =>
                      setStatus(event.target.value as 'ACTIVE' | 'INACTIVE')
                    }
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </label>
              )}

              {formError && (
                <div className="departments-form-error" role="alert">
                  <AlertCircle size={15} />
                  {formError}
                </div>
              )}

              <div className="departments-modal-actions">
                <button
                  type="button"
                  className="departments-button departments-button-secondary"
                  onClick={closeForm}
                  disabled={isSaving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="departments-button departments-button-primary"
                  disabled={isSaving}
                >
                  {isSaving ? 'Saving...' : editingDepartment ? 'Save changes' : 'Create department'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {headDepartment && (
        <div className="departments-modal-backdrop">
          <section
            className="departments-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="department-head-title"
          >
            <div className="departments-modal-heading">
              <div>
                <span className="departments-eyebrow">DEPARTMENT LEADERSHIP</span>
                <h2 id="department-head-title">Appoint department head</h2>
                <p>{headDepartment.name}</p>
              </div>
              <button
                type="button"
                className="departments-icon-button"
                onClick={closeHeadDialog}
                disabled={appointMutation.isPending}
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </div>

            {staffQuery.isPending ? (
              <div className="departments-empty">
                <RefreshCw size={20} className="departments-spin" />
                <p>Loading eligible staff...</p>
              </div>
            ) : staffQuery.isError ? (
              <div className="departments-form-error" role="alert">
                <AlertCircle size={15} />
                {getErrorMessage(staffQuery.error)}
              </div>
            ) : (
              <form onSubmit={submitHead}>
                <label className="departments-field">
                  <span>Eligible staff member</span>
                  <select
                    required
                    value={selectedHeadId}
                    onChange={(event) => setSelectedHeadId(event.target.value)}
                  >
                    <option value="">Select a staff member</option>
                    {candidates
                      .filter(
                        (employee) =>
                          employee.department?._id === headDepartment._id,
                      )
                      .map((employee) => (
                        <option key={employee._id} value={employee._id}>
                          {formatName(employee)} — {employee.role.replaceAll('_', ' ')}
                        </option>
                      ))}
                  </select>
                </label>

                <p className="departments-helper">
                  Only active Administrators and Resource Managers assigned to
                  this department are eligible.
                </p>

                {candidates.filter(
                  (employee) =>
                    employee.department?._id === headDepartment._id,
                ).length === 0 && (
                  <div className="departments-form-error">
                    No eligible staff members were found in this department.
                  </div>
                )}

                {appointMutation.isError && (
                  <div className="departments-form-error" role="alert">
                    <AlertCircle size={15} />
                    {getErrorMessage(appointMutation.error)}
                  </div>
                )}

                <div className="departments-modal-actions">
                  <button
                    type="button"
                    className="departments-button departments-button-secondary"
                    onClick={closeHeadDialog}
                    disabled={appointMutation.isPending}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="departments-button departments-button-primary"
                    disabled={
                      appointMutation.isPending ||
                      !selectedHeadId ||
                      candidates.filter(
                        (employee) =>
                          employee.department?._id === headDepartment._id,
                      ).length === 0
                    }
                  >
                    {appointMutation.isPending ? 'Appointing...' : 'Appoint head'}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </main>
  )
}

export default DepartmentsPage
