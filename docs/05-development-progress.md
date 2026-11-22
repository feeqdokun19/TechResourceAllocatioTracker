# Tech Resource & Allocation Tracker (TRAT)
## Development Progress

Last Updated: 22 November 2026

---

## 1. Project Overview

The Tech Resource & Allocation Tracker (TRAT) is a centralised platform for managing technology workforce resources, project assignments, task execution, staff utilisation, delays, governance and audit activities.

The project is being developed as a modular application with a React/TypeScript frontend and a Node.js/Express/TypeScript backend, using MongoDB for data persistence.

## 2. Development Environment and Foundation

### Completed

- [x] Created the project repository and directory structure.
- [x] Initialised the backend Node.js project.
- [x] Configured TypeScript with strict type checking.
- [x] Configured Express 5.
- [x] Installed and configured backend dependencies.
- [x] Configured environment variables and `.env.example`.
- [x] Configured MongoDB connection using Mongoose.
- [x] Configured MongoDB replica set (`rs0`) for transaction support.
- [x] Created the dedicated `tech_resource_tracker` database.
- [x] Implemented the API health-check endpoint.
- [x] Configured CORS, Helmet, JSON parsing and cookie parsing.
- [x] Verified the API health endpoint using Postman.

### API Configuration

- Base URL: `http://localhost:5050`
- API prefix: `/api/v1`
- Health endpoint: `GET /api/v1/health`
- Database: `tech_resource_tracker`
- MongoDB replica set: `rs0`

## 3. User Management Foundation

### Completed

- [x] Created the User Mongoose model.
- [x] Defined application roles:
  - SUPER_ADMIN
  - ADMIN
  - MINI_ADMIN
  - RESOURCE_MANAGER
  - DEVELOPER
  - STAKEHOLDER
- [x] Defined account status values.
- [x] Defined employment status values.
- [x] Defined resource availability status values.
- [x] Added department and reporting-manager references.
- [x] Added manager scope for resource managers.
- [x] Added weekly capacity configuration.
- [x] Configured password hashes to be excluded from normal query results.
- [x] Created user input validation using Zod.
- [x] Implemented the initial user creation service.
- [x] Implemented the initial user controller and route.

Note: The initial user creation route is not mounted as a public endpoint. Appropriate authentication and authorisation must be enforced before exposing user administration functionality.

## 4. Authentication and Session Management

Status: Core implementation and initial Postman verification completed.

### Implemented

- [x] Login request validation using Zod.
- [x] Password hashing and verification using bcrypt.
- [x] Access-token generation using JWT.
- [x] Refresh-token generation using a separate JWT secret.
- [x] Access-token and refresh-token verification.
- [x] Token type, issuer and audience validation.
- [x] Configurable access-token and refresh-token expiry.
- [x] Refresh-token persistence using MongoDB.
- [x] SHA-256 hashing of stored refresh tokens.
- [x] HTTP-only refresh-token cookie.
- [x] Refresh-token rotation.
- [x] Detection of refresh-token replay.
- [x] Refresh-token revocation during logout.
- [x] Authenticated user middleware.
- [x] Current authenticated user endpoint.
- [x] Account and employment status checks during authentication.
- [x] Login and refresh rate limiting.
- [x] Request-origin validation for authentication endpoints.
- [x] Development-only test-user bootstrap endpoint protected by a secret.

### Authentication API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/auth/login` | Authenticate a user |
| POST | `/api/v1/auth/refresh` | Rotate refresh token and issue a new access token |
| POST | `/api/v1/auth/logout` | Revoke the current refresh token |
| GET | `/api/v1/auth/me` | Retrieve the authenticated user |

### Postman Verification

| Test | Result |
|---|---|
| API health check | PASS |
| User login | PASS |
| Access-token authentication | PASS |
| Retrieve authenticated user (`/me`) | PASS |
| Refresh-token rotation | PASS |
| Logout | PASS |
| Refresh request after logout | PASS - rejected without refresh cookie |
| MongoDB refresh-token revocation inspection | PASS |

### Refresh-Token Database Verification

The test account's refresh-token records were inspected directly in MongoDB.

Observed results:

- The latest refresh token had a non-null `revokedAt` timestamp after logout.
- Its predecessor had been revoked during token rotation.
- One older refresh-token record remained active from an earlier login session.

The current logout implementation revokes the refresh token for the current session. It does not revoke every session belonging to the user.

A separate logout-from-all-devices feature may be implemented later if required.

## 5. Department Management

Status: Core CRUD implementation and initial Postman verification completed.

### Department Model

Implemented the Department Mongoose model with:

- Department name.
- Unique department code.
- Department description.
- Optional Head of Department reference.
- Department status: ACTIVE or INACTIVE.
- Automatic creation and update timestamps.

### Implemented Functionality

- [x] Department Mongoose model.
- [x] Department creation validator using Zod.
- [x] Department update validator using strict Zod validation.
- [x] Department creation service.
- [x] Department retrieval service for active departments.
- [x] Department update service.
- [x] Department creation controller.
- [x] Department retrieval controller.
- [x] Department update controller.
- [x] Department API routes.
- [x] Authentication enforcement.
- [x] Role-based authorisation for department creation and updates.
- [x] Duplicate department-code protection.
- [x] Department ID validation.
- [x] Protected-field validation.

### Department API Endpoints

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/api/v1/departments` | Authenticated users |
| POST | `/api/v1/departments` | SUPER_ADMIN, ADMIN |
| PATCH | `/api/v1/departments/:departmentId` | SUPER_ADMIN, ADMIN |

### Postman Verification

| Test | Result |
|---|---|
| Create department as Super Admin | PASS |
| Reject unauthenticated creation | PASS |
| Reject Developer creation | PASS |
| Reject duplicate department code | PASS |
| Retrieve active departments | PASS |
| Reject unauthenticated retrieval | PASS |
| Update department as Super Admin | PASS |
| Verify updated department in MongoDB-backed retrieval | PASS |
| Reject empty update body | PASS |
| Reject Developer update | PASS |
| Reject malformed department ID | PASS |
| Reject protected `headOfDepartmentId` update | PASS |

### Initial Department Record

The first department created and verified was:

- Name: Engineering
- Code: ENG
- Status: ACTIVE

The description was successfully updated and verified through the department retrieval endpoint.

### Security Notes

- Department creation and updates require authentication and an authorised administrative role.
- Developer accounts cannot create or modify departments.
- The update validator uses strict object validation to reject unrecognised fields.
- Department leadership assignment is excluded from the ordinary department update endpoint and should have a dedicated controlled workflow.

## 6. Security Measures Implemented

- Passwords are stored as bcrypt hashes.
- Access and refresh tokens use separate secrets.
- Refresh tokens are stored as SHA-256 hashes rather than raw tokens.
- Refresh tokens are delivered using HTTP-only cookies.
- Cookie security settings account for the production environment.
- Authentication endpoints use rate limiting.
- Authentication requests validate their origin.
- Authenticated requests verify the current account status.
- Password hashes are excluded from normal user responses.
- Development bootstrap functionality is mounted only in development mode and requires a dedicated secret.

## 7. Current Development Status

The backend foundation, authentication and core Department Management functionality have been implemented and verified.

### Completed Milestones

- [x] Project foundation and backend configuration.
- [x] MongoDB integration and replica-set configuration.
- [x] User model and role definitions.
- [x] Authentication and session management.
- [x] Super Admin bootstrap and privileged-account protection.
- [x] Department Management — create, retrieve and update operations.
- [x] Department request validation and role-based access control.

### Current Development Focus

The next milestone is protected user administration and staff management, followed by project and task management.

## 8. Outstanding Work

- [x] Implement and test department management.
- [ ] Implement protected user administration endpoints.
- [ ] Implement role-based authorisation middleware and policies.
- [ ] Enforce application role limits and privileged-account governance.
- [ ] Implement project management.
- [ ] Implement task management and task lifecycle controls.
- [ ] Implement resource assignment and reassignment history.
- [ ] Implement resource utilisation and availability calculations.
- [ ] Implement delay and bottleneck tracking.
- [ ] Implement dashboards and reporting.
- [ ] Implement approval workflows and deletion governance.
- [ ] Implement audit logs and notifications.
- [ ] Complete automated tests and integration tests.
- [ ] Build the frontend.
- [ ] Containerise and deploy the application.
- [ ] Complete technical documentation.

---

## 9. Development Principles

The following principles guide implementation:

1. Security and authorisation must be enforced on the backend.
2. Users must not be able to grant themselves privileges.
3. Resource allocation history must be preserved.
4. Developers may work across multiple concurrent projects.
5. Task completion and approval responsibilities must remain separate.
6. Administrative actions must be auditable.
7. Database transactions must protect operations that require atomic updates.
8. Each development milestone must be verified before moving to the next.
