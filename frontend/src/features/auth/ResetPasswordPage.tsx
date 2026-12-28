import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import {
  Activity,
  ArrowLeft,
  Eye,
  EyeOff,
  LockKeyhole,
} from 'lucide-react'
import axios from 'axios'

import type { ApiErrorResponse } from '../../types/api'
import { resetPassword } from './auth.service'

import './LoginPage.css'

function getError(error: unknown): string {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    return error.response?.data?.message ??
      'Unable to reset your password. Please try again.'
  }

  return 'Something went wrong. Please try again.'
}

export default function ResetPasswordPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const token = searchParams.get('token') ?? ''

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    if (!token) {
      setError('This password reset link is invalid or incomplete.')
      return
    }

    if (password !== confirmPassword) {
      setError('Your passwords do not match.')
      return
    }

    setIsSubmitting(true)

    try {
      await resetPassword({
        token,
        newPassword: password,
        confirmPassword,
      })

      navigate('/login', {
        replace: true,
        state: {
          message: 'Password reset successfully. Please sign in with your new password.',
        },
      })
    } catch (resetError) {
      setError(getError(resetError))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-brand">
          <div className="login-brand-mark">
            <Activity size={25} strokeWidth={2.5} />
          </div>
          <div>
            <strong>TRAT</strong>
            <span>Tech Resource Allocation Tracker</span>
          </div>
        </div>

        <div className="login-heading">
          <span className="login-eyebrow">ACCOUNT RECOVERY</span>
          <h1>Reset your password</h1>
          <p>
            Create a new password for your TRAT account.
            Your password must contain at least 12 characters.
          </p>
        </div>

        <form className="login-form" onSubmit={handleSubmit}>
          {error && (
            <div className="login-error" role="alert">
              {error}
            </div>
          )}

          <label htmlFor="new-password">New password</label>
          <div className="login-input-wrap">
            <LockKeyhole size={18} />
            <input
              id="new-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter new password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
              disabled={isSubmitting}
            />
            <button
              className="password-toggle"
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          <label htmlFor="confirm-password">Confirm new password</label>
          <div className="login-input-wrap">
            <LockKeyhole size={18} />
            <input
              id="confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Confirm new password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
              disabled={isSubmitting}
            />
            <button
              className="password-toggle"
              type="button"
              onClick={() => setShowConfirmPassword((value) => !value)}
              aria-label={
                showConfirmPassword ? 'Hide password' : 'Show password'
              }
            >
              {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          <button
            className="login-submit"
            type="submit"
            disabled={isSubmitting || !token}
          >
            {isSubmitting ? 'Resetting password...' : 'Reset password'}
          </button>
        </form>

        <div className="auth-back-link">
          <Link to="/login">
            <ArrowLeft size={15} />
            Back to sign in
          </Link>
        </div>
      </section>

      <footer className="login-footer">
        TRAT · Tech Resource Allocation Tracker
      </footer>
    </main>
  )
}