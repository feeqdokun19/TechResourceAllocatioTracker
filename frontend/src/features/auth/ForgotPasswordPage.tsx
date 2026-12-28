import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Activity, ArrowLeft, Mail } from 'lucide-react'
import axios from 'axios'

import type { ApiErrorResponse } from '../../types/api'
import { requestPasswordReset } from './auth.service'

import './LoginPage.css'

function getError(error: unknown): string {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    return error.response?.data?.message ??
      'Unable to process your request. Please try again.'
  }

  return 'Something went wrong. Please try again.'
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSuccess('')
    setIsSubmitting(true)

    try {
      await requestPasswordReset(email)
      setSuccess(
        'If an account exists for that email address, a password reset link will be sent.',
      )
    } catch (requestError) {
      setError(getError(requestError))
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
          <h1>Forgot your password?</h1>
          <p>
            Enter the email address associated with your account.
            If the account is eligible, we'll send you a password
            reset link.
          </p>
        </div>

        <form className="login-form" onSubmit={handleSubmit}>
          {error && (
            <div className="login-error" role="alert">
              {error}
            </div>
          )}

          {success && (
            <div className="auth-success" role="status">
              {success}
            </div>
          )}

          <label htmlFor="recovery-email">Email address</label>
          <div className="login-input-wrap">
            <Mail size={18} />
            <input
              id="recovery-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
              autoComplete="email"
              maxLength={254}
              required
              disabled={isSubmitting}
            />
          </div>

          <button
            className="login-submit"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Submitting...' : 'Send reset link'}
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