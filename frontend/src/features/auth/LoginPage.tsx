import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate  } from 'react-router'
import { Activity, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react'
import axios from 'axios'

import { useAuth } from './useAuth'
import type { ApiErrorResponse } from '../../types/api'

import './LoginPage.css'

function getLoginError(error: unknown): string {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    return (
      error.response?.data?.message ??
      'Unable to sign in. Please check your connection and try again.'
    )
  }

  return 'Something went wrong. Please try again.'
}

export default function LoginPage() {
  const navigate = useNavigate()
  const { user, isLoading, login } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')

  if (isLoading) {
    return (
      <div className="auth-loading">
        <div className="auth-spinner" />
        <p>Checking your session...</p>
      </div>
    )
  }

  if (user) {
    return (
      <Navigate
        to={user.mustChangePassword ? '/change-password' : '/'}
        replace
      />
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    try {
      const authenticatedUser = await login({
        email: email.trim(),
        password,
      })

      navigate(
        authenticatedUser.mustChangePassword
          ? '/change-password'
          : '/',
        { replace: true },
      )
    } catch (loginError) {
      setError(getLoginError(loginError))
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
          <span className="login-eyebrow">WELCOME BACK</span>
          <h1>Sign in to your workspace</h1>
          <p>
            Enter your account details to access your projects,
            resources and team workspace.
          </p>
        </div>

        <form className="login-form" onSubmit={handleSubmit}>
          {error && (
            <div className="login-error" role="alert">
              {error}
            </div>
          )}

          <label htmlFor="login-email">Email address</label>
          <div className="login-input-wrap">
            <Mail size={18} />
            <input
              id="login-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
              autoComplete="username"
              required
              maxLength={254}
              disabled={isSubmitting}
            />
          </div>

          <label htmlFor="login-password">Password</label>
          <div className="login-input-wrap">
            <LockKeyhole size={18} />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
              maxLength={128}
              disabled={isSubmitting}
            />
            <button
              className="password-toggle"
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              disabled={isSubmitting}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          <div className="login-forgot-link">
  <Link to="/forgot-password">Forgot password?</Link>
</div>

          <button
            className="login-submit"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <div className="login-security">
          <LockKeyhole size={15} />
          <span>Your session is protected with secure authentication.</span>
        </div>
      </section>

      <footer className="login-footer">
        TRAT · Tech Resource Allocation Tracker
      </footer>
    </main>
  )
}
