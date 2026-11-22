# System Architecture Document

## 1. Document Information

| Item | Description |
|---|---|
| Project | Tech Resource & Allocation Tracker |
| Abbreviation | TRAT |
| Document | System Architecture |
| Version | 1.0 |
| Status | Initial architecture specification |
| Date | 22 November 2026 |

## 2. Architecture Overview

TRAT is designed as a modular monolithic application with a separately developed frontend and backend.

The backend exposes REST APIs, enforces business rules and access control, and manages persistent data through MongoDB.

The frontend will consume the backend APIs and provide role-appropriate interfaces for staff, resource managers, administrators, and stakeholders.

The initial architecture prioritises maintainability, security, data integrity, and incremental development.

## 3. High-Level Architecture

```mermaid
flowchart TD
    U[System Users]
    F[React and TypeScript Frontend]
    API[Express REST API]
    AUTH[Authentication and Authorization]
    MOD[Business Modules]
    DB[(MongoDB)]
    LOG[Audit and Application Logs]

    U --> F
    F --> API
    API --> AUTH
    AUTH --> MOD
    MOD --> DB
    MOD --> LOG
```

### 3.1 Architectural Layers

| Layer | Responsibility |
|---|---|
| Presentation | User interfaces and client-side navigation |
| API | HTTP routes, request handling, and response formatting |
| Middleware | Authentication, authorization, security, and request validation support |
| Controllers | Coordinate incoming requests and application services |
| Services | Implement business rules and application operations |
| Models | Define MongoDB document structures and indexes |
| Database | Persist application records and relationships |

## 4. Technology Stack

### 4.1 Frontend

Planned frontend technologies:

- React
- TypeScript
- Tailwind CSS
- React Router
- TanStack Query
- TanStack Form
- TanStack Table
- Recharts
- Lucide React

### 4.2 Backend

Implemented backend technologies:

- Node.js
- Express 5
- TypeScript
- Mongoose
- MongoDB
- JSON Web Tokens
- bcryptjs
- Zod
- Helmet
- CORS
- cookie-parser
- express-rate-limit
- Pino and pino-http

### 4.3 Development and Testing

- Git and GitHub for version control.
- Postman for API testing.
- TypeScript compiler for type checking and production builds.
- Vitest and Supertest planned for automated testing.
- Docker and Docker Compose for containerisation.

## 5. Backend Architecture

The backend follows a feature-oriented modular structure.

Each business module is responsible for its own models, validators, services, controllers, and routes where applicable.

### 5.1 Backend Directory Structure

```text
backend/
├── scripts/
│   └── test-database.ts
├── src/
│   ├── config/
│   │   └── database.ts
│   ├── middleware/
│   │   ├── auth-rate-limit.ts
│   │   ├── auth.middleware.ts
│   │   ├── authorize.ts
│   │   └── validate-origin.ts
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── controllers/
│   │   │   ├── errors/
│   │   │   ├── models/
│   │   │   ├── routes/
│   │   │   ├── services/
│   │   │   └── validators/
│   │   ├── departments/
│   │   │   ├── controllers/
│   │   │   ├── models/
│   │   │   ├── routes/
│   │   │   ├── services/
│   │   │   └── validators/
│   │   ├── dev/
│   │   │   ├── controllers/
│   │   │   ├── routes/
│   │   │   └── services/
│   │   └── users/
│   │       ├── controllers/
│   │       ├── models/
│   │       ├── routes/
│   │       ├── services/
│   │       └── validators/
│   └── server.ts
├── .env.example
├── package.json
└── tsconfig.json
```

## 6. Module Responsibilities

### 6.1 Authentication Module

Responsible for:

- User login.
- Access-token generation and verification.
- Refresh-token generation, rotation, and revocation.
- Authenticated-user retrieval.
- Session security.
- Authentication-specific validation and errors.

### 6.2 User Module

Responsible for:

- User data models.
- User input validation.
- User creation and profile management.
- Account and employment information.
- Department and reporting relationships.
- Role and account administration.

Protected user-administration workflows will be introduced in a subsequent development milestone.

### 6.3 Department Module

Responsible for:

- Department creation.
- Department listing.
- Department updates.
- Department codes and status management.
- Department-related validation.

### 6.4 Development Module

Contains development-only bootstrap functionality.

It is mounted only when `NODE_ENV=development` and must never be exposed in production.

## 7. API Design

The backend uses versioned REST endpoints.

Base URL:

```text
/api/v1
```

Local development base URL:

```text
http://localhost:5050/api/v1
```

### 7.1 Implemented API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/auth/login` | Authenticate user |
| POST | `/auth/refresh` | Refresh and rotate tokens |
| POST | `/auth/logout` | Revoke current session |
| GET | `/auth/me` | Retrieve authenticated user |
| GET | `/departments` | List active departments |
| POST | `/departments` | Create department |
| PATCH | `/departments/:departmentId` | Update department |

### 7.2 API Conventions

- Use appropriate HTTP methods and status codes.
- Validate request bodies and parameters.
- Return consistent JSON response structures.
- Enforce authorization in backend middleware.
- Keep business logic out of route definitions.
- Avoid exposing password hashes, refresh-token hashes, or other sensitive fields.

## 8. Authentication and Authorization Architecture

### 8.1 Authentication

The authentication flow uses:

- Email and password credentials.
- bcryptjs password hashing.
- Short-lived JWT access tokens.
- Longer-lived JWT refresh tokens.
- HTTP-only refresh-token cookies.
- Hashed refresh-token persistence.
- Transactional refresh-token rotation.

### 8.2 Authorization

Authorization is enforced through backend middleware and role-specific business rules.

System roles:

- SUPER_ADMIN
- ADMIN
- MINI_ADMIN
- RESOURCE_MANAGER
- DEVELOPER
- STAKEHOLDER

The backend must not rely on frontend visibility controls as a security boundary.

### 8.3 Session Lifecycle

```mermaid
sequenceDiagram
    participant U as User
    participant API as Express API
    participant DB as MongoDB

    U->>API: Submit login credentials
    API->>DB: Retrieve user and password hash
    DB-->>API: User record
    API->>API: Verify password
    API->>DB: Store hashed refresh token
    API-->>U: Access token and refresh cookie
    U->>API: Request protected resource
    API->>API: Verify access token
    API-->>U: Protected response
```

## 9. Database Architecture

MongoDB is the primary persistent data store.

Mongoose provides schema definitions, validation support, indexes, and database interaction.

MongoDB is configured as a replica set in the local development environment to support transactions used by refresh-token rotation.

### 9.1 Current Collections

| Collection | Purpose |
|---|---|
| users | User identities, employment, roles, and account information |
| departments | Department information |
| refresh tokens | Hashed refresh sessions and revocation metadata |

### 9.2 Planned Collections

| Collection | Purpose |
|---|---|
| projects | Project information and ownership |
| tasks | Task details, progress, and delivery information |
| resource assignments | Staff allocation to projects and tasks |
| reassignment logs | Historical resource changes |
| delays | Delay and bottleneck records |
| notifications | User notifications |
| delete requests | Controlled deletion requests |
| deletion audits | Approved deletion records |
| activity logs | Important system activities |
| settings | Application configuration |

The detailed database specification is maintained in `04-database-design.md`.

## 10. Resource Allocation Design

Resource assignments will be stored independently from task documents.

A staff member may have several active assignments across different projects.

Each assignment is expected to record:

- Staff member.
- Project.
- Task, where applicable.
- Allocated weekly hours or percentage.
- Start and end dates.
- Assignment status.
- Assigning user.
- Releasing or reassignment user, where applicable.
- Reason for allocation or reassignment.

When an assignment is changed or released, historical records must be preserved.

Critical reassignment operations should use database transactions to maintain consistency.

## 11. Security Architecture

The application applies multiple layers of protection:

- Helmet security headers.
- CORS configuration.
- Origin validation for authentication operations.
- Authentication middleware.
- Role-based authorization.
- Password hashing.
- Separate JWT signing secrets.
- Hashed refresh-token storage.
- Refresh-token rotation and revocation.
- Authentication rate limiting.
- Zod request validation.
- Environment-based secret configuration.
- Production exclusion of development-only routes.

Sensitive administrative operations must be enforced by backend business rules and database constraints.

## 12. Error Handling and Logging

The backend should provide consistent error responses and avoid exposing internal stack traces or secrets to clients.

Application logging will use Pino and pino-http.

Future audit logging will separately capture important business and administrative events, including the acting user, action, affected record, and timestamp.

Application logs and audit records serve different purposes and should not be treated as interchangeable.

## 13. Deployment Architecture

The initial deployment approach is container-based.

Planned deployment components:

- Frontend application container.
- Backend API container.
- MongoDB database service.
- Reverse proxy.
- Environment-specific configuration.
- Persistent database storage.
- Health checks and operational logging.

Production secrets must be managed outside source control.

The exact deployment topology will be finalised during the deployment milestone.

## 14. Scalability and Maintainability

The modular monolithic architecture is intended to keep initial development straightforward while maintaining clear module boundaries.

The design supports:

- Independent module development.
- Reusable middleware.
- Centralised validation.
- Indexed database queries.
- Pagination for growing datasets.
- Transactional handling of critical workflows.
- Future expansion without prematurely introducing microservices.

## 15. Architecture Decisions

| Decision | Rationale |
|---|---|
| Modular monolith | Easier initial development and operational management |
| MongoDB and Mongoose | Flexible document model and TypeScript integration |
| REST API | Clear frontend/backend integration |
| JWT authentication | Stateless access-token verification |
| Refresh-token persistence | Session rotation and revocation |
| Dedicated resource assignments | Supports multiple concurrent projects and historical tracking |
| Backend-enforced RBAC | Prevents client-side privilege bypass |
| MongoDB replica set | Enables transactional operations |

## 16. Current Architecture Status

Implemented:

- Express and TypeScript backend.
- MongoDB connection.
- Authentication and session management.
- Authentication and authorization middleware.
- Development-only Super Admin bootstrap.
- Department management API.
- Initial user model and service foundation.

Pending:

- Protected user administration.
- Complete staff-management workflows.
- Project and task modules.
- Resource allocation module.
- Delay and bottleneck module.
- Governance and audit modules.
- Frontend implementation.
- Automated testing and deployment.

See [05-development-progress.md](05-development-progress.md) for the current implementation record.