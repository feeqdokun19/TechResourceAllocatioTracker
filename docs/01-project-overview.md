# Tech Resource & Allocation Tracker (TRAT)

## 1. Introduction

The Tech Resource & Allocation Tracker (TRAT) is a centralised workforce and resource management platform designed for technology departments and organisations.

The system provides a structured approach to managing technology personnel, departments, projects, tasks, resource assignments, workload distribution, utilisation, delivery delays, and management oversight.

Its primary purpose is to improve visibility into how technology resources are utilised, how work is distributed across projects, and where operational bottlenecks affect delivery.

## 2. Problem Statement

Technology departments often coordinate multiple projects using disconnected spreadsheets, communication channels, and manual reporting processes.

This can create several operational challenges:

- Limited visibility into staff availability and workload.
- Difficulty tracking employees assigned to multiple projects.
- Uneven distribution of work across technical teams.
- Inadequate visibility into project and task progress.
- Delayed identification of resource constraints and bottlenecks.
- Inconsistent reporting and accountability.
- Weak documentation of approvals and administrative actions.

TRAT is intended to address these challenges through a centralised and auditable resource management platform.

## 3. Project Vision

To provide organisations with a reliable platform for managing technology workforce capacity, project delivery, resource utilisation, and operational governance.

The platform aims to support informed management decisions through accurate resource information, structured workflows, and accessible operational reporting.

## 4. Project Objectives

The primary objectives are to:

1. Centralise technology staff and department information.
2. Provide structured project and task management.
3. Track staff assignments across multiple concurrent projects.
4. Monitor individual workload and available capacity.
5. Calculate resource allocation and utilisation.
6. Record project and task delays with explanations.
7. Identify resource bottlenecks and delivery constraints.
8. Introduce controlled approval and administrative workflows.
9. Maintain auditable records of important system activities.
10. Provide management dashboards and operational reports.

## 5. Target Users

The platform is designed for the following user categories:

| User role | Primary responsibility |
|---|---|
| SUPER_ADMIN | Overall system ownership and privileged governance |
| ADMIN | General system administration within assigned permissions |
| MINI_ADMIN | Limited administrative responsibilities |
| RESOURCE_MANAGER | Resource planning, allocation, and workload oversight |
| DEVELOPER | Managing assigned work and updating task progress |
| STAKEHOLDER | Viewing relevant project and delivery information |

Access to system functions will be controlled through role-based permissions.

A user's system role is distinct from their department, professional designation, and reporting relationship.

## 6. Core Functional Areas

### 6.1 User and Staff Management

Manage staff profiles, employment information, account status, department membership, reporting relationships, and system roles.

### 6.2 Department Management

Create and maintain organisational departments and their associated information.

### 6.3 Project Management

Organise projects, assign ownership, monitor project status, and coordinate delivery activities.

### 6.4 Task Management

Create and track tasks, manage priorities, record estimates and actual effort, and monitor progress through defined task workflows.

### 6.5 Resource Allocation

Assign staff members to multiple projects and tasks while tracking allocated hours, assignment periods, and reassignment history.

### 6.6 Capacity and Utilisation

Monitor staff capacity, allocated workload, availability, and utilisation to support balanced resource distribution.

### 6.7 Delay and Bottleneck Management

Record delivery delays, document their causes, and identify constraints affecting project execution.

### 6.8 Governance and Approvals

Support controlled administrative actions, approval workflows, and deletion-request governance.

### 6.9 Audit and Reporting

Maintain records of important activities and provide operational information to support management decisions.

## 7. High-Level Technology Architecture

TRAT is being developed as a modular application.

| Layer | Technology |
|---|---|
| Frontend | React and TypeScript |
| Backend | Node.js, Express 5, and TypeScript |
| Database | MongoDB with Mongoose |
| Authentication | JWT and bcryptjs |
| Validation | Zod |
| API security | Helmet, CORS, HTTP-only cookies, and rate limiting |
| API testing | Postman |
| Version control | Git and GitHub |
| Containerisation | Docker and Docker Compose |

The backend exposes versioned REST API endpoints under `/api/v1`.

## 8. Project Scope

### Initial scope

The initial development scope includes:

- Authentication and session management.
- Role-based access control.
- Staff and department administration.
- Project and task management.
- Resource allocation and reassignment.
- Workload and utilisation monitoring.
- Delay and bottleneck tracking.
- Governance and approval workflows.
- Audit logging.
- Operational dashboards and reports.

### Future extensions

Potential extensions include:

- Advanced resource forecasting.
- Automated workload recommendations.
- Configurable management reports.
- Additional notification channels.
- Integration with external enterprise systems.

These extensions will be considered after the core platform is implemented and validated.

## 9. Development Approach

The project follows an incremental development approach.

Each module is designed, implemented, validated, and tested before dependent modules are introduced.

The backend foundation is being developed first, followed by frontend implementation, integration testing, and deployment preparation.

## 10. Expected Outcomes

When completed, TRAT is expected to provide:

- A central source of information for technology workforce management.
- Improved visibility into resource allocation and availability.
- Better workload distribution across projects.
- More structured project and task monitoring.
- Earlier identification of resource constraints.
- Improved administrative accountability.
- Reliable records of important operational decisions.

## 11. Current Project Status

As of 22 November 2026, the backend foundation, authentication and session management, development-only Super Admin bootstrap, and initial department management functionality have been implemented and tested.

The next major milestone is protected user administration and staff management.

Project progress is maintained in [05-development-progress.md](05-development-progress.md).