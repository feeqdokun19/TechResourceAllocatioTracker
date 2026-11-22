
# Tech Resource & Allocation Tracker (TRAT)
## Database Design Document

Last Updated: 22 November 2026

---

## 1. Database Overview

TRAT uses MongoDB as its primary database, with Mongoose providing object modelling, schema validation, relationships and database operations.

### Database Configuration

| Property | Configuration |
|---|---|
| Database | `tech_resource_tracker` |
| Database engine | MongoDB 7 |
| ODM | Mongoose |
| Replica set | `rs0` |
| Transaction support | Enabled |
| Identifier | MongoDB ObjectId |
| Schema timestamps | Enabled on implemented models |

The MongoDB replica set supports multi-document transactions, particularly for operations involving refresh-token rotation and other future resource-management workflows.

## 2. Implemented Collections

The following collections have been implemented:

| Collection | Model | Purpose |
|---|---|---|
| `users` | User | Staff identity, roles, organisational membership and capacity |
| `departments` | Department | Organisational departments |
| `refreshtokens` | RefreshToken | Authentication session and refresh-token management |

Note: Collection names follow Mongoose's default collection naming convention.

## 3. User Collection

### Purpose

The User collection stores staff and platform-user information, including identity, authentication credentials, application roles, organisational relationships, employment status and resource capacity.

### Implemented Fields

| Field | Type | Required | Description |
|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB document identifier |
| `firstName` | String | Yes | User's first name |
| `lastName` | String | Yes | User's last name |
| `email` | String | Yes | Unique, lowercase email address |
| `passwordHash` | String | Yes | Bcrypt password hash; excluded from normal queries |
| `employeeId` | String | Yes | Unique employee identifier |
| `departmentId` | ObjectId | No | Reference to Department |
| `role` | String | Yes | Application permission role |
| `designation` | String | Yes | Professional designation |
| `managerId` | ObjectId | No | Reference to another User |
| `managerScope` | String | No | CENTRAL or DEPARTMENTAL |
| `accountStatus` | String | Yes | Account lifecycle status |
| `employmentStatus` | String | Yes | Employment lifecycle status |
| `availabilityStatus` | String | Yes | Resource availability status |
| `weeklyCapacityHours` | Number | Yes | Weekly working capacity |
| `lastLoginAt` | Date | No | Most recent login timestamp |
| `passwordChangedAt` | Date | No | Password change timestamp |
| `createdAt` | Date | Automatic | Document creation timestamp |
| `updatedAt` | Date | Automatic | Last document update timestamp |

### User Roles

The implemented application roles are:

- `SUPER_ADMIN`
- `ADMIN`
- `MINI_ADMIN`
- `RESOURCE_MANAGER`
- `DEVELOPER`
- `STAKEHOLDER`

These roles determine application-level permissions. They are separate from a user's professional designation and organisational reporting relationships.

### Account Status

- `PENDING`
- `ACTIVE`
- `SUSPENDED`
- `DISABLED`

### Employment Status

- `ACTIVE`
- `INACTIVE`
- `TERMINATED`

### Availability Status

- `FREE`
- `PARTIALLY_ALLOCATED`
- `FULLY_ALLOCATED`
- `OVERALLOCATED`
- `OOO`

### Resource Manager Scope

- `CENTRAL`
- `DEPARTMENTAL`

This field distinguishes centrally scoped resource managers from department-scoped resource managers.

### Default Values

| Field | Default |
|---|---|
| `role` | `DEVELOPER` |
| `accountStatus` | `PENDING` |
| `employmentStatus` | `ACTIVE` |
| `availabilityStatus` | `FREE` |
| `weeklyCapacityHours` | `40` |
| `departmentId` | `null` |
| `managerId` | `null` |

Weekly capacity is constrained between 0 and 168 hours.

### User Indexes

| Index | Type / Purpose |
|---|---|
| `email` | Unique |
| `employeeId` | Unique |
| `departmentId + role` | Compound index |
| `accountStatus + employmentStatus` | Compound index |
| `managerId` | Reference lookup |
| `role` for SUPER_ADMIN records | Unique partial index |

The partial unique index ensures that only one User document can have the `SUPER_ADMIN` role.

## 4. Department Collection

### Purpose

The Department collection stores organisational departments and provides a reference point for assigning users to departments.

### Implemented Fields

| Field | Type | Required | Description |
|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB document identifier |
| `name` | String | Yes | Department name |
| `code` | String | Yes | Unique department code |
| `description` | String | No | Department description |
| `headOfDepartmentId` | ObjectId | No | Reference to User |
| `status` | String | Yes | Department operational status |
| `createdAt` | Date | Automatic | Document creation timestamp |
| `updatedAt` | Date | Automatic | Last document update timestamp |

### Department Status

- `ACTIVE`
- `INACTIVE`

### Default Values

| Field | Default |
|---|---|
| `description` | Empty string |
| `headOfDepartmentId` | `null` |
| `status` | `ACTIVE` |

### Validation and Constraints

- Department names must contain between 2 and 100 characters.
- Department codes must contain between 2 and 15 characters.
- Department codes are normalised to uppercase.
- Department codes must be unique.
- Descriptions cannot exceed 500 characters.

### Department Indexes

| Index | Type / Purpose |
|---|---|
| `code` | Unique |
| `name` | Lookup and sorting |

## 5. RefreshToken Collection

### Purpose

The RefreshToken collection stores hashed refresh-token records and supports secure authentication sessions, token rotation, revocation and replay detection.

Raw refresh tokens are not stored in MongoDB.

### Implemented Fields

| Field | Type | Required | Description |
|---|---|---|---|
| `_id` | ObjectId | Yes | MongoDB document identifier |
| `userId` | ObjectId | Yes | Reference to User |
| `tokenHash` | String | Yes | SHA-256 hash of refresh token |
| `expiresAt` | Date | Yes | Token expiration timestamp |
| `revokedAt` | Date | No | Revocation timestamp |
| `replacedByTokenId` | ObjectId | No | Reference to replacement RefreshToken |
| `createdAt` | Date | Automatic | Document creation timestamp |
| `updatedAt` | Date | Automatic | Last document update timestamp |

### Refresh Token Indexes

| Index | Type / Purpose |
|---|---|
| `userId` | User-session lookup |
| `tokenHash` | Unique |
| `expiresAt` | TTL index |

The TTL index automatically removes expired refresh-token records after their expiration time. MongoDB performs TTL cleanup asynchronously.

Token

## 6. Entity Relationships

| Relationship | Type | Description |
|---|---|---|
| User → Department | Many-to-one | A user may belong to a department. |
| Department → User | Reference | `headOfDepartmentId` identifies the department head. |
| User → User | Self-reference | `managerId` identifies a reporting manager. |
| User → RefreshToken | One-to-many | A user may have multiple refresh-token records. |
| RefreshToken → RefreshToken | Self-reference | `replacedByTokenId` identifies a replacement token. |

### Relationship Diagram

```text
DEPARTMENT
    |
    | departmentId
    v
   USER
    |
    | userId
    v
REFRESH TOKEN
```

## 7. Data Integrity and Security Rules

1. User email addresses must be unique.
2. Employee IDs must be unique.
3. Only one Super Admin account is permitted.
4. Department codes must be unique.
5. Password hashes must never be returned in ordinary user API responses.
6. Raw refresh tokens must never be stored in the database.
7. Refresh-token rotation and revocation must preserve session integrity.
8. Role assignment and account-status changes must be controlled by authorised server-side operations.
9. User and department references must be validated by application services when relationships are created or updated.
10. Deletion and reassignment operations must preserve required audit history.

These are design rules. Application-level enforcement will be completed as the relevant modules are implemented.

## 8. Planned Collections

The following collections have not yet been implemented.

| Collection | Purpose |
|---|---|
| `projects` | Store project information and ownership. |
| `tasks` | Store project tasks, priorities and progress. |
| `resourceassignments` | Track staff allocation to projects and tasks. |
| `reassignmentlogs` | Preserve resource reassignment history. |
| `delays` | Record task delays and blockers. |
| `roles` | Support configurable role permissions where required. |
| `notifications` | Store user notifications. |
| `deleterequests` | Track deletion requests and approvals. |
| `deletionaudits` | Preserve approved deletion records. |
| `activitylogs` | Record important user and system activities. |
| `settings` | Store platform configuration. |

## 9. Database Design Considerations

### Referential Integrity

MongoDB references do not automatically enforce foreign-key constraints. Application services must validate referenced documents and apply business rules.

### Transactions

The database runs as a replica set named `rs0`, enabling MongoDB transactions.

Transactions support operations involving multiple related documents, including refresh-token rotation and future resource reassignment workflows.

### Indexing

Indexes support frequently executed lookups, uniqueness constraints and filtering operations. Additional indexes will be introduced as new modules are implemented.

### Automatic Timestamps

Mongoose timestamps provide `createdAt` and `updatedAt` fields on the implemented User, Department and RefreshToken schemas.

### Expired Session Cleanup

The RefreshToken collection uses a TTL index on `expiresAt`. MongoDB removes expired records asynchronously. Application-level validation remains responsible for checking token expiration and revocation.

## 10. Current Implementation Status

| Database Component | Status |
|---|---|
| MongoDB connection | Implemented |
| Replica set configuration | Implemented |
| User schema | Implemented |
| Department schema | Implemented |
| RefreshToken schema | Implemented |
| User and department indexes | Implemented |
| Super Admin uniqueness constraint | Implemented |
| Refresh-token TTL index | Implemented |
| Authentication session persistence | Implemented |
| Project and task collections | Planned |
| Resource assignment collections | Planned |
| Delay and audit collections | Planned |
