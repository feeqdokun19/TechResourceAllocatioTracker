import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import {
  AlertCircle,
  BriefcaseBusiness,
  Building2,
  Clock3,
  RefreshCw,
  Search,
  Users,
  UserRound,
} from 'lucide-react'

import type { ApiErrorResponse } from '../../types/api'
import { useAuth } from '../auth/useAuth'
import { getDepartments } from '../departments/department.service'
import type { Department } from '../departments/department.types'
import { getStaffDirectory } from './staff.service'
import type {
  StaffAvailabilityStatus,
  StaffEmploymentStatus,
  StaffRole,
} from './staff.types'

import './StaffPage.css'

const PAGE_SIZE = 20

type SelectFilter<T extends string> = 'ALL' | T

const EMPTY_DEPARTMENTS: Department[] = []

const roleLabels: Record<StaffRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  MINI_ADMIN: 'Mini Admin',
  RESOURCE_MANAGER: 'Resource Manager',
  DEVELOPER: 'Developer',
  STAKEHOLDER: 'Stakeholder',
}

const availabilityLabels: Record<StaffAvailabilityStatus, string> = {
  FREE: 'Available',
  PARTIALLY_ALLOCATED: 'Partially allocated',
  FULLY_ALLOCATED: 'Fully allocated',
  OVERALLOCATED: 'Overallocated',
  OOO: 'Out of office',
}

const employmentLabels: Record<StaffEmploymentStatus, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  TERMINATED: 'Terminated',
}

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    return (
      error.response?.data?.message ??
      'The staff directory could not be loaded.'
    )
  }

  return 'The staff directory could not be loaded. Please try again.'
}

function StaffPage() {
  const queryClient = useQueryClient()
  const { user } = useAuth()

  const canFilterDepartments =
    user?.role === 'SUPER_ADMIN' ||
    user?.role === 'ADMIN' ||
    (user?.role === 'RESOURCE_MANAGER' &&
      user.managerScope === 'CENTRAL')

  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [departmentId, setDepartmentId] = useState('ALL')
  const [role, setRole] = useState<SelectFilter<StaffRole>>('ALL')
  const [availability, setAvailability] =
    useState<SelectFilter<StaffAvailabilityStatus>>('ALL')
  const [employment, setEmployment] =
    useState<StaffEmploymentStatus>('ACTIVE')
  const [page, setPage] = useState(1)

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedSearch(search.trim())
      setPage(1)
    }, 350)

    return () => window.clearTimeout(timeout)
  }, [search])

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: getDepartments,
    enabled: canFilterDepartments,
  })

  const departments =
    departmentsQuery.data?.departments ?? EMPTY_DEPARTMENTS

  const filters = useMemo(
    () => ({
      page,
      limit: PAGE_SIZE,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(canFilterDepartments && departmentId !== 'ALL'
        ? { departmentId }
        : {}),
      ...(role !== 'ALL' ? { role } : {}),
      ...(availability !== 'ALL' ? { availabilityStatus: availability } : {}),
      employmentStatus: employment,
    }),
    [
      page,
      debouncedSearch,
      canFilterDepartments,
      departmentId,
      role,
      availability,
      employment,
    ],
  )

  const staffQuery = useQuery({
    queryKey: ['staff-directory', filters],
    queryFn: () => getStaffDirectory(filters),
  })

  const employees = staffQuery.data?.employees ?? []
  const pagination = staffQuery.data?.pagination

  const refreshDirectory = async () => {
    await queryClient.invalidateQueries({
      queryKey: ['staff-directory'],
    })

    if (canFilterDepartments) {
      await queryClient.invalidateQueries({
        queryKey: ['departments'],
      })
    }
  }

  function resetFilters() {
    setSearch('')
    setDebouncedSearch('')
    setDepartmentId('ALL')
    setRole('ALL')
    setAvailability('ALL')
    setEmployment('ACTIVE')
    setPage(1)
  }

  const hasFilters =
    search.trim() !== '' ||
    departmentId !== 'ALL' ||
    role !== 'ALL' ||
    availability !== 'ALL' ||
    employment !== 'ACTIVE'

  return (
    <section className="staff-page">
      <header className="staff-heading">
        <div>
          <div className="staff-eyebrow">
            <Users size={13} />
            PEOPLE MANAGEMENT
          </div>
          <h1>Staff Directory</h1>
          <p>
            View employees, departmental assignments, roles and resource
            availability across the organisation.
          </p>
        </div>

        <div className="staff-heading-actions">
          <button
            type="button"
            className="staff-button staff-button-secondary"
            onClick={() => void refreshDirectory()}
            disabled={staffQuery.isFetching}
          >
            <RefreshCw
              size={14}
              className={staffQuery.isFetching ? 'staff-spinning' : ''}
            />
            Refresh
          </button>
        </div>
      </header>

      <div className="staff-summary">
        <div className="staff-summary-card">
          <div className="staff-summary-icon">
            <Users size={18} />
          </div>
          <div>
            <span>Matching employees</span>
            <strong>
              {pagination ? pagination.total : staffQuery.isLoading ? '—' : 0}
            </strong>
          </div>
        </div>

        <div className="staff-summary-card">
          <div className="staff-summary-icon staff-summary-green">
            <UserRound size={18} />
          </div>
          <div>
            <span>Employees on this page</span>
            <strong>{employees.length}</strong>
          </div>
        </div>

        <div className="staff-summary-card">
          <div className="staff-summary-icon staff-summary-muted">
            <BriefcaseBusiness size={18} />
          </div>
          <div>
            <span>Current page</span>
            <strong>
              {pagination
                ? `${pagination.page} of ${Math.max(pagination.totalPages, 1)}`
                : '—'}
            </strong>
          </div>
        </div>
      </div>

      {staffQuery.isError && (
        <div className="staff-error" role="alert">
          <AlertCircle size={19} />
          <div>
            <strong>Unable to load staff directory</strong>
            <p>{getErrorMessage(staffQuery.error)}</p>
          </div>
          <button
            type="button"
            className="staff-button staff-button-secondary"
            onClick={() => void staffQuery.refetch()}
          >
            Try again
          </button>
        </div>
      )}

      <section className="staff-list-panel">
        <div className="staff-list-heading">
          <div>
            <h2>Employees</h2>
            <p>Search and filter the employee directory.</p>
          </div>
          <span className="staff-result-count">
            {pagination
              ? `${pagination.total} result${pagination.total === 1 ? '' : 's'}`
              : 'Loading results'}
          </span>
        </div>

        <div className="staff-toolbar">
          <label className="staff-search">
            <Search size={15} />
            <input
              type="search"
              placeholder="Search name, employee ID or designation..."
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
            />
          </label>

          <div className="staff-filters">
            {canFilterDepartments && (
              <select
                aria-label="Filter by department"
                value={departmentId}
                onChange={(event) => {
                  setDepartmentId(event.target.value)
                  setPage(1)
                }}
              >
                <option value="ALL">All departments</option>
                {departments.map((department) => (
                  <option key={department._id} value={department._id}>
                    {department.name}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filter by role"
              value={role}
              onChange={(event) => {
                setRole(event.target.value as SelectFilter<StaffRole>)
                setPage(1)
              }}
            >
              <option value="ALL">All roles</option>
              {Object.entries(roleLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by availability"
              value={availability}
              onChange={(event) => {
                setAvailability(
                  event.target.value as SelectFilter<StaffAvailabilityStatus>,
                )
                setPage(1)
              }}
            >
              <option value="ALL">All availability</option>
              {Object.entries(availabilityLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by employment status"
              value={employment}
              onChange={(event) => {
                setEmployment(event.target.value as StaffEmploymentStatus)
                setPage(1)
              }}
            >
              {Object.entries(employmentLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label} employees
                </option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                className="staff-clear-button"
                onClick={resetFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {staffQuery.isLoading ? (
          <div className="staff-loading">
            <RefreshCw size={20} className="staff-spinning" />
            <span>Loading employees...</span>
          </div>
        ) : staffQuery.isError ? null : employees.length === 0 ? (
          <div className="staff-empty">
            <div className="staff-empty-icon">
              <Users size={23} />
            </div>
            <strong>No employees found</strong>
            <p>
              {hasFilters
                ? 'Try changing your search or filters.'
                : 'There are no employees available in this directory.'}
            </p>
            {hasFilters && (
              <button
                type="button"
                className="staff-button staff-button-secondary"
                onClick={resetFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="staff-table-wrap">
              <table className="staff-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Role</th>
                    <th>Department</th>
                    <th>Availability</th>
                    <th>Weekly capacity</th>
                    <th>Employment</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((employee) => (
                    <tr key={employee._id}>
                      <td>
                        <div className="staff-employee-cell">
                          <div className="staff-avatar">
                            {employee.firstName.charAt(0)}
                            {employee.lastName.charAt(0)}
                          </div>
                          <div>
                            <strong>
                              {employee.firstName} {employee.lastName}
                            </strong>
                            <span>
                              {employee.employeeId ?? 'No employee ID'}
                              {employee.designation
                                ? ` · ${employee.designation}`
                                : ''}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="staff-role">
                          {roleLabels[employee.role]}
                        </span>
                      </td>
                      <td>
                        <div className="staff-department-cell">
                          <Building2 size={13} />
                          {employee.department?.name ?? 'Unassigned'}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`staff-status staff-availability-${employee.availabilityStatus.toLowerCase().replaceAll('_', '-')}`}
                        >
                          <span />
                          {availabilityLabels[employee.availabilityStatus]}
                        </span>
                      </td>
                      <td>
                        <div className="staff-capacity">
                          <Clock3 size={13} />
                          {employee.weeklyCapacityHours} hrs
                        </div>
                      </td>
                      <td>
                        <span
                          className={`staff-status staff-employment-${employee.employmentStatus.toLowerCase()}`}
                        >
                          <span />
                          {employmentLabels[employee.employmentStatus]}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="staff-pagination">
              <span>
                Showing {employees.length} of {pagination?.total ?? 0}{' '}
                employees
              </span>

              <div>
                <button
                  type="button"
                  className="staff-button staff-button-secondary"
                  disabled={!pagination?.hasPreviousPage}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Previous
                </button>

                <span>
                  Page {pagination?.page ?? page} of{' '}
                  {Math.max(pagination?.totalPages ?? 1, 1)}
                </span>

                <button
                  type="button"
                  className="staff-button staff-button-secondary"
                  disabled={!pagination?.hasNextPage}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </section>
  )
}

export default StaffPage
