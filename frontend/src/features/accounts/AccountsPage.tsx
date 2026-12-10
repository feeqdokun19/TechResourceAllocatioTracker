import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Copy,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react'

import {
  getManagedAccounts,
  resetManagedAccountPassword,
} from './account.service'
import axios from 'axios'

import type { ApiErrorResponse } from '../../types/api'
import { useAuth } from '../auth/useAuth'
import type {
  AccountRole,
  AccountStatus,
  EmploymentStatus,
} from './account.types'

import './AccountsPage.css'

const roleOptions: { value: AccountRole; label: string }[] = [
  { value: 'SUPER_ADMIN', label: 'Super administrator' },
  { value: 'ADMIN', label: 'Administrator' },
  { value: 'MINI_ADMIN', label: 'Mini administrator' },
  { value: 'RESOURCE_MANAGER', label: 'Resource manager' },
  { value: 'DEVELOPER', label: 'Developer' },
  { value: 'STAKEHOLDER', label: 'Stakeholder' },
]

const accountStatusOptions: AccountStatus[] = [
  'PENDING',
  'ACTIVE',
  'SUSPENDED',
  'DISABLED',
]

const employmentStatusOptions: EmploymentStatus[] = [
  'ACTIVE',
  'INACTIVE',
  'TERMINATED',
]

function getResetErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    return (
      error.response?.data?.message ??
      'The password could not be reset. Please try again.'
    )
  }

  return 'The password could not be reset. Please try again.'
}

const formatLabel = (value: string) =>
  value
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ')

const formatDate = (value: string | null) => {
  if (!value) return 'Never'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function AccountsPage() {
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [accountStatus, setAccountStatus] = useState('')
  const [employmentStatus, setEmploymentStatus] = useState('')
  const [page, setPage] = useState(1)
  const [selectedAccount, setSelectedAccount] = useState<
    import('./account.types').ManagedAccount | null
  >(null)
  const [copyMessage, setCopyMessage] = useState('')

  const queryClient = useQueryClient()
  const { user } = useAuth()

  const resetMutation = useMutation({
    mutationFn: (userId: string) => resetManagedAccountPassword(userId),
    gcTime: 0,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['accounts'] })
    },
  })

  const closeResetDialog = () => {
    if (resetMutation.isPending) return

    setSelectedAccount(null)
    setCopyMessage('')
    resetMutation.reset()
  }

  const handleCopyTemporaryPassword = async () => {
    const temporaryPassword = resetMutation.data?.temporaryPassword

    if (!temporaryPassword) return

    try {
      await navigator.clipboard.writeText(temporaryPassword)
      setCopyMessage('Temporary password copied to clipboard.')
    } catch {
      setCopyMessage(
        'Copy was unavailable. Select and copy the password manually.',
      )
    }
  }

  const accountsQuery = useQuery({
    queryKey: [
      'accounts',
      page,
      search,
      role,
      accountStatus,
      employmentStatus,
    ],
    queryFn: () =>
      getManagedAccounts({
        page,
        limit: 20,
        search: search.trim() || undefined,
        role: (role || undefined) as AccountRole | undefined,
        accountStatus: (accountStatus || undefined) as
          | AccountStatus
          | undefined,
        employmentStatus: (employmentStatus || undefined) as
          | EmploymentStatus
          | undefined,
      }),
  })

  const accounts = accountsQuery.data?.accounts ?? []
  const pagination = accountsQuery.data?.pagination

  const updateSearch = (value: string) => {
    setSearch(value)
    setPage(1)
  }

  const updateRole = (value: string) => {
    setRole(value)
    setPage(1)
  }

  const updateAccountStatus = (value: string) => {
    setAccountStatus(value)
    setPage(1)
  }

  const updateEmploymentStatus = (value: string) => {
    setEmploymentStatus(value)
    setPage(1)
  }

  const clearFilters = () => {
    setSearch('')
    setRole('')
    setAccountStatus('')
    setEmploymentStatus('')
    setPage(1)
  }

  const hasFilters =
    search.trim() !== '' ||
    role !== '' ||
    accountStatus !== '' ||
    employmentStatus !== ''

  return (
    <section className="accounts-page">
      <div className="accounts-heading">
        <div>
          <span className="accounts-eyebrow">
            <ShieldCheck size={13} />
            USER ADMINISTRATION
          </span>
          <h1>Account management</h1>
          <p>
            View and manage user accounts, access roles and account status
            across the workspace.
          </p>
        </div>

        <button
          type="button"
          className="accounts-button accounts-button-secondary"
          onClick={() => void accountsQuery.refetch()}
          disabled={accountsQuery.isFetching}
        >
          <RefreshCw
            size={14}
            className={accountsQuery.isFetching ? 'accounts-spin' : ''}
          />
          Refresh
        </button>
      </div>

      <div className="accounts-summary">
        <div className="accounts-summary-card">
          <div className="accounts-summary-icon">
            <Users size={19} />
          </div>
          <div>
            <span>Total matching accounts</span>
            <strong>{pagination?.total ?? '—'}</strong>
          </div>
        </div>

        <div className="accounts-summary-card">
          <div className="accounts-summary-icon accounts-summary-active">
            <ShieldCheck size={19} />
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

      <div className="accounts-list-panel">
        <div className="accounts-list-heading">
          <div>
            <h2>User accounts</h2>
            <p>Search and filter registered workspace accounts.</p>
          </div>

          <span className="accounts-result-count">
            {pagination
              ? `${pagination.total} result${pagination.total === 1 ? '' : 's'}`
              : 'Loading results'}
          </span>
        </div>

        <div className="accounts-toolbar">
          <label className="accounts-search">
            <Search size={16} />
            <input
              type="search"
              value={search}
              onChange={(event) => updateSearch(event.target.value)}
              placeholder="Search name, email or employee ID..."
              aria-label="Search accounts"
            />
          </label>

          <div className="accounts-filters">
            <select
              value={role}
              onChange={(event) => updateRole(event.target.value)}
              aria-label="Filter by role"
            >
              <option value="">All roles</option>
              {roleOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <select
              value={accountStatus}
              onChange={(event) =>
                updateAccountStatus(event.target.value)
              }
              aria-label="Filter by account status"
            >
              <option value="">All account statuses</option>
              {accountStatusOptions.map((status) => (
                <option key={status} value={status}>
                  {formatLabel(status)}
                </option>
              ))}
            </select>

            <select
              value={employmentStatus}
              onChange={(event) =>
                updateEmploymentStatus(event.target.value)
              }
              aria-label="Filter by employment status"
            >
              <option value="">All employment statuses</option>
              {employmentStatusOptions.map((status) => (
                <option key={status} value={status}>
                  {formatLabel(status)}
                </option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                className="accounts-clear-button"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {accountsQuery.isError && (
          <div className="accounts-error" role="alert">
            <AlertCircle size={18} />
            <div>
              <strong>Unable to load accounts</strong>
              <p>
                {accountsQuery.error instanceof Error
                  ? accountsQuery.error.message
                  : 'An unexpected error occurred. Please try again.'}
              </p>
            </div>
            <button
              type="button"
              className="accounts-button accounts-button-secondary"
              onClick={() => void accountsQuery.refetch()}
            >
              Try again
            </button>
          </div>
        )}

        {accountsQuery.isPending ? (
          <div className="accounts-loading" aria-label="Loading accounts">
            {Array.from({ length: 6 }).map((_, index) => (
              <div className="accounts-skeleton-row" key={index}>
                <span />
                <span />
                <span />
                <span />
              </div>
            ))}
          </div>
        ) : !accountsQuery.isError && accounts.length === 0 ? (
          <div className="accounts-empty">
            <div className="accounts-empty-icon">
              <Users size={23} />
            </div>
            <h3>No accounts found</h3>
            <p>
              {hasFilters
                ? 'No accounts match your current search or filters. Try adjusting them.'
                : 'There are currently no user accounts to display.'}
            </p>
            {hasFilters && (
              <button
                type="button"
                className="accounts-button accounts-button-secondary"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          !accountsQuery.isError && (
            <>
              <div className="accounts-table-wrapper">
                <table className="accounts-table">
                  <thead>
                    <tr>
                      <th>USER</th>
                      <th>ROLE</th>
                      <th>DEPARTMENT</th>
                      <th>ACCOUNT STATUS</th>
                      <th>EMPLOYMENT</th>
                      <th>LAST LOGIN</th>
                      <th>ACTIONS</th>
                    </tr>
                  </thead>

                  <tbody>
                    {accounts.map((account) => (
                      <tr key={account.id}>
                        <td>
                          <div className="accounts-user-cell">
                            <div className="accounts-avatar">
                              {account.firstName.charAt(0)}
                              {account.lastName.charAt(0)}
                            </div>
                            <div className="accounts-user-details">
                              <strong>
                                {account.firstName} {account.lastName}
                              </strong>
                              <span>{account.email}</span>
                              {account.employeeId && (
                                <small>{account.employeeId}</small>
                              )}
                              {account.mustChangePassword && (
                                <small className="accounts-password-warning">
                                  Password change required
                                </small>
                              )}
                            </div>
                          </div>
                        </td>

                        <td>
                          <span className="accounts-role">
                            {formatLabel(account.role)}
                          </span>
                        </td>

                        <td>
                          <div className="accounts-department">
                            <Building2 size={13} />
                            <span>
                              {account.department?.name ?? 'Unassigned'}
                            </span>
                          </div>
                        </td>

                        <td>
                          <span
                            className={`accounts-status status-${account.accountStatus.toLowerCase()}`}
                          >
                            <span />
                            {formatLabel(account.accountStatus)}
                          </span>
                        </td>

                        <td>
                          <span className="accounts-employment">
                            {formatLabel(account.employmentStatus)}
                          </span>
                        </td>

                        <td>
                          <span className="accounts-date">
                            {formatDate(account.lastLoginAt)}
                          </span>
                        </td>
                        <td>
                          {!user || user.id === account.id ? (
                            <span className="accounts-action-muted">
                              Current account
                            </span>
                          ) : user.role === 'ADMIN' &&
                            account.role === 'SUPER_ADMIN' ? (
                            <span className="accounts-action-muted">
                              Restricted
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="accounts-reset-button"
                              onClick={() => {
                                resetMutation.reset()
                                setCopyMessage('')
                                setSelectedAccount(account)
                              }}
                            >
                              <KeyRound size={13} />
                              Reset password
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="accounts-pagination">
                <span>
                  Showing {accounts.length} of {pagination?.total ?? 0} accounts
                </span>

                <div>
                  <button
                    type="button"
                    aria-label="Previous page"
                    disabled={!pagination?.hasPreviousPage}
                    onClick={() => setPage((current) => current - 1)}
                  >
                    <ChevronLeft size={16} />
                    Previous
                  </button>

                  <span>
                    Page {pagination?.page ?? page} of{' '}
                    {Math.max(pagination?.totalPages ?? 1, 1)}
                  </span>

                  <button
                    type="button"
                    aria-label="Next page"
                    disabled={!pagination?.hasNextPage}
                    onClick={() => setPage((current) => current + 1)}
                  >
                    Next
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            </>
          )
        )}
      </div>
      {selectedAccount && (
        <div
          className="accounts-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !resetMutation.isPending
            ) {
              closeResetDialog()
            }
          }}
        >
          <section
            className="accounts-reset-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="accounts-reset-title"
          >
            <header className="accounts-reset-modal-header">
              <div className="accounts-reset-modal-icon">
                {resetMutation.isSuccess ? (
                  <CheckCircle2 size={21} />
                ) : (
                  <KeyRound size={21} />
                )}
              </div>

              <button
                type="button"
                className="accounts-reset-close"
                aria-label="Close password reset dialog"
                onClick={closeResetDialog}
                disabled={resetMutation.isPending}
              >
                <X size={18} />
              </button>
            </header>

            {resetMutation.isSuccess && resetMutation.data ? (
              <>
                <h2 id="accounts-reset-title">Password reset successful</h2>
                <p className="accounts-reset-description">
                  A temporary password has been generated for{' '}
                  <strong>
                    {resetMutation.data.user.firstName}{' '}
                    {resetMutation.data.user.lastName}
                  </strong>
                  . Copy it and share it securely with the account owner.
                </p>

                <div className="accounts-temporary-password">
                  <label htmlFor="temporary-account-password">
                    TEMPORARY PASSWORD
                  </label>
                  <input
                    id="temporary-account-password"
                    type="text"
                    readOnly
                    value={resetMutation.data.temporaryPassword}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <button
                    type="button"
                    className="accounts-button accounts-button-secondary"
                    onClick={() => void handleCopyTemporaryPassword()}
                  >
                    <Copy size={14} />
                    Copy password
                  </button>
                </div>

                {copyMessage && (
                  <p className="accounts-copy-message" role="status">
                    {copyMessage}
                  </p>
                )}

                <div className="accounts-reset-notice">
                  <AlertCircle size={16} />
                  <p>
                    The user will be required to change this password the next
                    time they sign in. This password will not be shown again
                    after you close this dialog.
                  </p>
                </div>

                <div className="accounts-reset-modal-actions">
                  <button
                    type="button"
                    className="accounts-button accounts-button-primary"
                    onClick={closeResetDialog}
                  >
                    Done
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 id="accounts-reset-title">Reset account password?</h2>
                <p className="accounts-reset-description">
                  You are about to reset the password for:
                </p>

                <div className="accounts-reset-target">
                  <strong>
                    {selectedAccount.firstName} {selectedAccount.lastName}
                  </strong>
                  <span>{selectedAccount.email}</span>
                  <small>{formatLabel(selectedAccount.role)}</small>
                </div>

                <div className="accounts-reset-notice">
                  <AlertCircle size={16} />
                  <p>
                    Their existing password and active sessions will be
                    invalidated. A temporary password will be generated, and
                    they must change it at their next sign-in.
                  </p>
                </div>

                {resetMutation.isError && (
                  <div className="accounts-error" role="alert">
                    <AlertCircle size={16} />
                    <p>{getResetErrorMessage(resetMutation.error)}</p>
                  </div>
                )}

                <div className="accounts-reset-modal-actions">
                  <button
                    type="button"
                    className="accounts-button accounts-button-secondary"
                    onClick={closeResetDialog}
                    disabled={resetMutation.isPending}
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    className="accounts-button accounts-button-primary"
                    onClick={() => resetMutation.mutate(selectedAccount.id)}
                    disabled={resetMutation.isPending}
                  >
                    <KeyRound size={14} />
                    {resetMutation.isPending
                      ? 'Resetting...'
                      : 'Confirm password reset'}
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </section>
  )
}

export default AccountsPage
