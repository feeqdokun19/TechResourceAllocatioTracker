import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Activity, Eye, EyeOff, LockKeyhole } from 'lucide-react'
import axios from 'axios'

import api from '../../lib/api'
import { useAuth } from './useAuth'
import type { ApiErrorResponse } from '../../types/api'

import './ChangePasswordPage.css'

function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    return (
      error.response?.data?.message ??
      'Unable to change your password. Please try again.'
    )
  }

  return 'Something went wrong. Please try again.'
}

export default function ChangePasswordPage() {
  const navigate = useNavigate()
  const { completePasswordChange } = useAuth()

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    if (newPassword.length < 12) {
      setError('Your new password must contain at least 12 characters.')
      return
    }

    if (newPassword.length > 128) {
      setError('Your new password cannot exceed 128 characters.')
      return
    }

    if (newPassword !== confirmPassword) {
      setError('The new password and confirmation do not match.')
      return
    }

    if (newPassword === currentPassword) {
      setError('Your new password must be different from your temporary password.')
      return
    }

    setIsSubmitting(true)

    try {
      await api.post('/auth/change-password', {
        currentPassword,
        newPassword,
      })

      completePasswordChange()
      navigate('/login', {
        replace: true,
        state: { passwordChanged: true },
      })
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="change-password-page">
      <section className="change-password-card">
        <div className="change-password-brand">
          <div className="change-password-brand-mark">
            <Activity size={25} strokeWidth={2.5} />
          </div>
          <div>
            <strong>TRAT</strong>
            <span>Tech Resource Allocation Tracker</span>
          </div>
        </div>

        <div className="change-password-heading">
          <span className="change-password-eyebrow">ACCOUNT SECURITY</span>
          <h1>Set a new password</h1>
          <p>
            Your administrator issued a temporary password. Change it now
            before continuing to your workspace.
          </p>
        </div>

        <form className="change-password-form" onSubmit={handleSubmit}>
          {error && (
            <div className="login-error" role="alert">
              {error}
            </div>
          )}

          <label htmlFor="current-password">Temporary password</label>
          <div className="login-input-wrap">
            <LockKeyhole size={18} />
            <input
              id="current-password"
              type={showPasswords ? 'text' : 'password'}
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              required
              maxLength={128}
              disabled={isSubmitting}
            />
            <button
              className="password-toggle"
              type="button"
              onClick={() => setShowPasswords((value) => !value)}
              aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
              disabled={isSubmitting}
            >
              {showPasswords ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          <label htmlFor="new-password">New password</label>
          <div className="login-input-wrap">
            <LockKeyhole size={18} />
            <input
              id="new-password"
              type={showPasswords ? 'text' : 'password'}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
              disabled={isSubmitting}
            />
          </div>

          <label htmlFor="confirm-password">Confirm new password</label>
          <div className="login-input-wrap">
            <LockKeyhole size={18} />
            <input
              id="confirm-password"
              type={showPasswords ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
              disabled={isSubmitting}
            />
          </div>

          <p className="change-password-hint">
            Use at least 12 characters. Choose a password you have not used
            before.
          </p>

          <button
            className="login-submit"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Updating password...' : 'Change password'}
          </button>
        </form>

        <div className="login-security">
          <LockKeyhole size={15} />
          <span>You must change this password before accessing TRAT.</span>
        </div>
      </section>

      <footer className="login-footer">
        TRAT · Tech Resource Allocation Tracker
      </footer>
    </main>
  )
}
