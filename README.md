# Tech Resource & Allocation Tracker (TRAT)

A centralised technology workforce and resource allocation platform designed to help organisations manage technology staff, departments, projects, tasks, resource assignments, workload utilisation, delays, and governance.

## Project Overview

The Tech Resource & Allocation Tracker (TRAT) provides a structured way to coordinate technology teams and monitor how resources are assigned across projects.

The platform is being developed as a modular application with a React and TypeScript frontend and an Express and TypeScript backend, supported by MongoDB.

## Core Objectives

- Centralise technology staff and department management.
- Organise projects, tasks, and delivery responsibilities.
- Track resource assignments across multiple concurrent projects.
- Monitor staff capacity, allocation, and utilisation.
- Record project and task delays with explanations.
- Support controlled approvals, governance, and audit trails.
- Provide operational visibility through dashboards and reports.

## Technology Stack

### Backend
- Node.js
- Express 5
- TypeScript
- MongoDB and Mongoose
- JSON Web Tokens (JWT)
- bcryptjs for password hashing
- Zod for request validation
- Helmet, CORS, and cookie-parser
- express-rate-limit for authentication rate limiting
- Pino and pino-http for application logging

### Frontend — Planned
- React
- TypeScript
- Tailwind CSS
- React Router
- TanStack Query
- TanStack Table
- Recharts
- Lucide React

### Development and Infrastructure
- Git and GitHub
- Docker and Docker Compose
- Postman for API testing
- Vitest and Supertest for planned automated testing

## Repository Structure

```text
tech-resource-allocation-tracker/
├── backend/
│   ├── scripts/
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   └── modules/
│   │       ├── auth/
│   │       ├── departments/
│   │       ├── dev/
│   │       └── users/
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── frontend/
├── docs/
│   ├── 01-project-overview.md
│   ├── 02-product-requirements.md
│   ├── 03-system-architecture.md
│   ├── 04-database-design.md
│   └── 05-development-progress.md
├── .gitignore
└── README.md
```

## Current Implementation Status

The backend foundation has been established.

### Implemented
- Express and TypeScript backend setup.
- MongoDB connection and database configuration.
- API health-check endpoint.
- Authentication with password hashing and JWT access and refresh tokens.
- Refresh-token rotation and session revocation.
- HTTP-only refresh-token cookies.
- Authentication middleware and role-based authorization middleware.
- Authentication rate limiting and request-origin validation.
- Development-only Super Admin bootstrap.
- Department creation, listing, and update endpoints.
- Request validation using Zod.
- Initial user model, validation, service, controller, and route foundation.

### Verified
- Backend TypeScript type checking and production build.
- MongoDB connectivity.
- Authentication login and authenticated-user retrieval.
- Refresh-token and logout flows.
- Department endpoint validation and access-control behaviour through Postman.

### Planned
- Protected staff and user administration.
- Project and task management.
- Resource allocation and reassignment history.
- Workload capacity and utilisation calculations.
- Delay and bottleneck tracking.
- Dashboards, reports, and analytics.
- Governance, deletion approvals, and audit logs.
- Frontend implementation.
- Automated testing and deployment.

For detailed progress, see [Development Progress](docs/05-development-progress.md).

## Prerequisites

- Node.js and npm.
- MongoDB 7 or a compatible MongoDB deployment configured as a replica set.
- Git.

The backend uses MongoDB transactions for refresh-token rotation. A standalone MongoDB server is therefore insufficient; configure the local MongoDB instance as a replica set.

## Backend Setup

### 1. Enter the backend directory

```bash
cd backend
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create the backend environment file from the example:

```bash
cp .env.example .env
```

Edit `backend/.env` and configure the values for your environment.

Generate separate random secrets for access and refresh tokens:

```bash
openssl rand -hex 64
openssl rand -hex 64
```

Use the first value for `JWT_ACCESS_SECRET` and the second for `JWT_REFRESH_SECRET`. Do not use the same secret for both.

Ensure `MONGODB_URI` includes the replica-set name configured on your MongoDB instance. For the local development setup used by this project:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017/tech_resource_tracker?replicaSet=rs0
```

Never commit `.env` files or expose their secret values.

### 4. Start the development server

Run this command from the `backend` directory:

```bash
npm run dev
```

The API runs on port `5050` by default.

### 5. Verify the API

Open the following endpoint in a browser or API client:

```text
http://localhost:5050/api/v1/health
```

A successful response confirms that the API is running.

## Backend Scripts

Run these commands from the `backend` directory.

| Command | Purpose |
|---|---|
| `npm run dev` | Start the development server with file watching |
| `npm run typecheck` | Check TypeScript types |
| `npm run build` | Compile the backend into `dist/` |
| `npm start` | Start the compiled application |

## API Base URL

```text
http://localhost:5050/api/v1
```

### Implemented endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | API health check |
| POST | `/auth/login` | Authenticate a user |
| POST | `/auth/refresh` | Rotate the refresh token |
| POST | `/auth/logout` | Revoke the current refresh session |
| GET | `/auth/me` | Retrieve the authenticated user |
| GET | `/departments` | List active departments |
| POST | `/departments` | Create a department |
| PATCH | `/departments/:departmentId` | Update a department |

Protected endpoints require the appropriate authentication and role permissions.

## Security Principles

- Passwords are stored as hashes, not plaintext.
- Access and refresh tokens use separate signing secrets.
- Refresh tokens are stored as hashes in the database.
- Refresh-token rotation is performed transactionally.
- Refresh cookies are HTTP-only.
- Protected routes enforce authentication and authorization on the backend.
- Request validation is performed before processing input.
- Development-only bootstrap routes are mounted only in development mode.
- Environment files and generated build artefacts are excluded from version control.

## Documentation

The `docs/` directory contains the project documentation:

1. [Project Overview](docs/01-project-overview.md)
2. [Product Requirements](docs/02-product-requirements.md)
3. [System Architecture](docs/03-system-architecture.md)
4. [Database Design](docs/04-database-design.md)
5. [Development Progress](docs/05-development-progress.md)

## Development Approach

The project is being developed incrementally using a modular architecture. Each major module is implemented, validated, and tested before moving to the next stage.

The backend is currently the primary implementation focus. Frontend development, integration testing, and deployment will follow the completion of the core backend modules.

## Project Status

**Current stage:** Backend foundation, authentication, and department management completed. Protected staff administration is the next major development milestone.
