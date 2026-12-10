import { useState } from 'react'
import {
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router'
import {
  Activity,
  Award,
  Bell,
  Building2,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronLeft,
  CircleHelp,
  Command,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Network,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
  ListTodo,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import type { UserRole } from '../../types/auth'
import { useAuth } from '../../features/auth/useAuth'
import { useTheme } from '../theme/useTheme'

import './AppShell.css'

interface NavigationItem {
  label: string
  path: string
  icon: LucideIcon
  roles?: readonly UserRole[]
}

interface NavigationGroup {
  label: string
  items: NavigationItem[]
}

const navigation: NavigationGroup[] = [
  {
    label: 'WORKSPACE',
    items: [
      { label: 'Overview', path: '/', icon: LayoutDashboard },
      { label: 'Projects', path: '/projects', icon: FolderKanban },
      { label: 'Tasks', path: '/tasks', icon: ListTodo },
      {
        label: 'Resources',
        path: '/resources',
        icon: Network,
        roles: ['SUPER_ADMIN', 'ADMIN', 'RESOURCE_MANAGER'],
      },
    ],
  },
  {
    label: 'PEOPLE',
    items: [
      {
        label: 'Staff directory',
        path: '/staff',
        icon: Users,
        roles: [
          'SUPER_ADMIN',
          'ADMIN',
          'RESOURCE_MANAGER',
          'MINI_ADMIN',
        ],
      },
      {
        label: 'Accounts',
        path: '/accounts',
        icon: Users,
        roles: ['SUPER_ADMIN', 'ADMIN'],
      },
      { label: 'Departments', path: '/departments', icon: Building2 },
      { label: 'Skills', path: '/skills', icon: Award },
    ],
  },
  {
    label: 'INSIGHTS & GOVERNANCE',
    items: [
      {
        label: 'Reports & analytics',
        path: '/reports',
        icon: ChartNoAxesCombined,
      },
      { label: 'Notifications', path: '/notifications', icon: Bell },
      {
        label: 'Audit logs',
        path: '/audit',
        icon: ShieldCheck,
        roles: ['SUPER_ADMIN', 'ADMIN'],
      },
    ],
  },
]

const roleLabels: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super administrator',
  ADMIN: 'Administrator',
  MINI_ADMIN: 'Mini administrator',
  RESOURCE_MANAGER: 'Resource manager',
  DEVELOPER: 'Developer',
  STAKEHOLDER: 'Stakeholder',
}

const pageTitles: Record<string, string> = {
  '/': 'Overview',
  '/projects': 'Projects',
  '/tasks': 'Tasks',
  '/resources': 'Resource allocation',
  '/staff': 'Staff directory',
  '/accounts': 'Account management',
  '/departments': 'Departments',
  '/skills': 'Skills',
  '/reports': 'Reports & analytics',
  '/notifications': 'Notifications',
  '/audit': 'Audit logs',
  '/settings': 'Settings',
}

function AppShell() {
  const { theme, toggleTheme } = useTheme()
  const { user, logout } = useAuth()

  const location = useLocation()
  const navigate = useNavigate()

  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [openMenu, setOpenMenu] = useState<
    'notifications' | 'profile' | null
  >(null)

  const currentTitle = location.pathname.startsWith('/projects/')
    ? 'Project details'
    : pageTitles[location.pathname] ?? 'Workspace'

  const displayName = user
    ? `${user.firstName} ${user.lastName}`.trim() || user.email
    : 'Workspace user'

  const initials = user
    ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`
        .toUpperCase() || user.email[0]?.toUpperCase() || 'U'
    : 'U'

  const roleLabel = user ? roleLabels[user.role] : 'Signed out'

  const closeMenus = () => {
    setOpenMenu(null)
    setMobileOpen(false)
  }

  const handleLogout = async () => {
    if (isSigningOut) return

    setIsSigningOut(true)
    closeMenus()

    try {
      await logout()
    } catch {
      // The authentication provider clears the local session
      // even if the server logout request cannot be completed.
    } finally {
      navigate('/login', { replace: true })
      setIsSigningOut(false)
    }
  }

  const visibleNavigation = navigation.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => !item.roles || (user && item.roles.includes(user.role)),
    ),
  }))

  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      {mobileOpen && (
        <button
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">
            <Activity size={22} strokeWidth={2.5} />
          </div>

          {!collapsed && (
            <div className="brand-copy">
              <strong>TRAT</strong>
              <span>Resource management</span>
            </div>
          )}

          <button
            className="icon-button sidebar-mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={19} />
          </button>
        </div>

        <div className="workspace-label">
          {!collapsed && <span>MAIN WORKSPACE</span>}
          {collapsed && <span className="workspace-dot" />}
        </div>

        <nav className="sidebar-navigation" aria-label="Main navigation">
          {visibleNavigation.map((group) => (
            group.items.length > 0 && (
              <div className="nav-group" key={group.label}>
                {!collapsed && (
                  <p className="nav-group-label">{group.label}</p>
                )}

                {group.items.map((item) => {
                  const Icon = item.icon

                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.path === '/'}
                      onClick={closeMenus}
                      className={({ isActive }) =>
                        `nav-link ${isActive ? 'active' : ''}`
                      }
                      title={collapsed ? item.label : undefined}
                    >
                      <Icon size={19} strokeWidth={1.8} />
                      {!collapsed && <span>{item.label}</span>}
                    </NavLink>
                  )
                })}
              </div>
            )
          ))}
        </nav>

        <div className="sidebar-bottom">
          <NavLink
            to="/settings"
            onClick={closeMenus}
            className={({ isActive }) =>
              `nav-link ${isActive ? 'active' : ''}`
            }
            title={collapsed ? 'Settings' : undefined}
          >
            <Settings size={19} strokeWidth={1.8} />
            {!collapsed && <span>Settings</span>}
          </NavLink>

          <div className="sidebar-help">
            <div className="help-icon">
              <CircleHelp size={18} />
            </div>

            {!collapsed && (
              <div>
                <strong>Need assistance?</strong>
                <span>Help and support</span>
              </div>
            )}
          </div>

          <button
            className="collapse-button"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <ChevronLeft
              size={18}
              className={collapsed ? 'rotate-chevron' : ''}
            />
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu-button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={21} />
            </button>

            <div className="breadcrumb">
              <span>Workspace</span>
              <span className="breadcrumb-divider">/</span>
              <strong>{currentTitle}</strong>
            </div>
          </div>

          <div className="topbar-actions">
            <label className="global-search">
              <Search size={17} />
              <input
                type="search"
                placeholder="Search workspace..."
                aria-label="Search workspace"
              />
              <kbd>⌘ K</kbd>
            </label>

            <div className="topbar-divider" />

            <button
              className="icon-button theme-button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
            </button>

            <div className="menu-anchor">
              <button
                className={`icon-button notification-button ${openMenu === 'notifications' ? 'selected' : ''}`}
                onClick={() =>
                  setOpenMenu((current) =>
                    current === 'notifications' ? null : 'notifications',
                  )
                }
                aria-label="Notifications"
                aria-expanded={openMenu === 'notifications'}
              >
                <Bell size={19} />
                <span className="notification-dot" />
              </button>

              {openMenu === 'notifications' && (
                <div className="header-popover notification-popover">
                  <div className="popover-heading">
                    <strong>Notifications</strong>
                    <span>Preview</span>
                  </div>
                  <div className="popover-empty">
                    <Bell size={22} />
                    <strong>You're all caught up</strong>
                    <span>Your latest updates will appear here.</span>
                  </div>
                </div>
              )}
            </div>

            <div className="topbar-divider profile-divider" />

            <div className="menu-anchor">
              <button
                className="profile-trigger"
                onClick={() =>
                  setOpenMenu((current) =>
                    current === 'profile' ? null : 'profile',
                  )
                }
                aria-label="Open account menu"
                aria-expanded={openMenu === 'profile'}
              >
                <div className="profile-avatar">{initials}</div>
                <div className="profile-copy">
                  <strong>{displayName}</strong>
                  <span>{roleLabel}</span>
                </div>
                <ChevronDown size={16} />
              </button>

              {openMenu === 'profile' && (
                <div className="header-popover profile-popover">
                  <div className="profile-menu-heading">
                    <strong>{displayName}</strong>
                    <span>{user?.email}</span>
                    <span className="profile-role-label">{roleLabel}</span>
                  </div>

                  <NavLink to="/settings" onClick={closeMenus}>
                    <Settings size={16} />
                    Settings
                  </NavLink>

                  <button
                    type="button"
                    className="profile-menu-action"
                    onClick={() => void handleLogout()}
                    disabled={isSigningOut}
                  >
                    <LogOut size={16} />
                    {isSigningOut ? 'Signing out...' : 'Sign out'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main
          className="page-content"
          onClick={() => openMenu && setOpenMenu(null)}
        >
          <Outlet />
        </main>

        <footer className="app-footer">
          <span>TRAT · Tech Resource Allocation Tracker</span>
          <span>
            <Command size={13} /> Secure workspace
          </span>
        </footer>
      </div>
    </div>
  )
}

export default AppShell
