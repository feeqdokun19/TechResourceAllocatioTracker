# Product Requirements Document (PRD)

## 1. Document Information

| Item | Description |
|---|---|
| Product | Tech Resource & Allocation Tracker |
| Abbreviation | TRAT |
| Document | Product Requirements Document |
| Version | 1.0 |
| Status | Initial development specification |
| Date | 22 November 2026 |

## 2. Product Overview

TRAT is a centralised platform for managing technology staff, departments, projects, tasks, resource allocation, workload utilisation, delays, and operational governance.

The product will provide role-based access to relevant information and workflows, ensuring that users can perform only the actions permitted by their responsibilities.

## 3. Product Goals

The product must:

1. Maintain accurate staff and department records.
2. Support structured project and task management.
3. Allow staff to work across multiple concurrent projects.
4. Track resource allocation using hours and allocation percentages.
5. Calculate workload utilisation against available capacity.
6. Record and monitor delays and bottlenecks.
7. Support approval workflows for sensitive operations.
8. Maintain auditable records of administrative and operational actions.
9. Provide useful dashboards and reports for management.

## 4. User Roles and Permissions

The system will implement the following roles:

| Role | Description |
|---|---|
| SUPER_ADMIN | Highest system authority with exclusive privileged governance rights |
| ADMIN | General administrative access within permitted boundaries |
| MINI_ADMIN | Restricted administrative access |
| RESOURCE_MANAGER | Manages resource allocation and workload oversight |
| DEVELOPER | Performs assigned technical work and updates progress |
| STAKEHOLDER | Views permitted project and delivery information |

### 4.1 Role Governance

- Only one SUPER_ADMIN account may exist.
- A maximum of four ADMIN accounts may exist.
- A maximum of three MINI_ADMIN accounts may exist.
- Role limits must be enforced by the backend, not merely by frontend controls.
- Users must not be able to assign themselves higher privileges.
- Delegated permissions must not override exclusive Super Admin governance rights.
- Department membership and professional designation must remain separate from system permissions.
- A department head does not automatically become an application administrator.

### 4.2 Resource Manager Scope

Resource managers may operate under either:

- CENTRAL: organisation-wide resource management scope.
- DEPARTMENTAL: restricted to permitted departmental resources.

Departmental scope must be enforced by backend authorization and data-access rules.

## 5. Functional Requirements

### FR-01: Authentication and Session Management

The system shall:

- Authenticate users using registered email addresses and passwords.
- Store passwords as secure hashes.
- Issue short-lived access tokens and longer-lived refresh tokens.
- Store refresh tokens securely as hashes.
- Rotate refresh tokens when sessions are refreshed.
- Revoke the current refresh session on logout.
- Reject authentication for inactive or disabled accounts.
- Enforce authentication rate limits.
- Protect authenticated endpoints through middleware.

### FR-02: User and Staff Management

The system shall:

- Create and maintain staff records.
- Store names, email addresses, employee identifiers, and designations.
- Associate staff with departments.
- Support reporting relationships.
- Maintain account and employment statuses independently.
- Support controlled role assignment.
- Prevent duplicate email addresses and employee identifiers.
- Restrict administrative operations according to permissions.

Account statuses:

- PENDING
- ACTIVE
- SUSPENDED
- DISABLED

Employment statuses:

- ACTIVE
- INACTIVE
- TERMINATED

### FR-03: Department Management

The system shall:

- Create departments with unique department codes.
- List active departments.
- Update permitted department information.
- Support department activation and deactivation.
- Maintain department-head information separately from application roles.

### FR-04: Project Management

The system shall:

- Create and maintain projects.
- Store project names, descriptions, ownership, dates, and status.
- Associate projects with relevant departments.
- Track project progress and delivery status.
- Restrict project operations according to user permissions.

### FR-05: Task Management

The system shall:

- Create tasks within projects.
- Record task descriptions, priorities, estimated effort, and deadlines.
- Track actual effort and progress.
- Support multiple assignments through the resource allocation module.
- Record task status changes.
- Support completion approval workflows.

Proposed task lifecycle:

`TODO → IN_PROGRESS → BLOCKED → IN_PROGRESS → AWAITING_APPROVAL → DONE`

A task may return to an earlier permitted state when work resumes or completion is rejected.

Developers may request task completion but must not approve their own completion requests.

### FR-06: Resource Allocation

The system shall:

- Allow staff members to be assigned to multiple concurrent projects and tasks.
- Record allocated weekly hours and/or allocation percentages.
- Record assignment start and end dates.
- Track who created, modified, or released an assignment.
- Preserve reassignment history.
- Prevent invalid or conflicting assignments.
- Support reassignment without losing historical records.

Resource assignments shall be maintained independently from task records.

### FR-07: Capacity and Utilisation

The system shall:

- Maintain each staff member's weekly working capacity.
- Calculate allocated hours across active assignments.
- Calculate utilisation against available capacity.
- Identify over-allocation.
- Distinguish employment status from availability status.
- Support out-of-office periods and other availability constraints.

Example:

A developer with a weekly capacity of 40 hours may have:

| Project | Allocated hours |
|---|---:|
| Project A | 20 |
| Project B | 12 |
| Project C | 8 |
| Total | 40 |

Utilisation formula:

`Utilisation (%) = (Allocated Hours / Available Weekly Capacity) × 100`

A zero-capacity period must be handled safely without division by zero.

### FR