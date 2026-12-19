# Frontend

React 19 + TypeScript + Vite + Tailwind + Zustand. Part of the npm-workspaces monorepo: install and run from the **repo root** (see the root `README.md`). The API contract lives in `docs/api-contract-v1.md`.

> This guide was written early in the project. The code is the source of truth; if something here disagrees with it, trust the code and fix this file.

## Commands (from the repo root)

| Command | What it does |
| --- | --- |
| `npm run dev:frontend` | Vite dev server on :5173 (proxies `/api` and `/socket.io` to :5000) |
| `npm run lint -w frontend` | ESLint |
| `npm run typecheck -w frontend` | `tsc --noEmit` |
| `npm run test:unit -w frontend` | Node test runner over `tests/unit/*.node-test.mjs` (needs Node 24) |
| `npm run build -w frontend` | typecheck + production build |
| `npm run mock -w frontend` | optional json-server mock API (see below); not needed with the real backend |

Config: `frontend/.env` with `VITE_API_BASE_URL=http://localhost:5000/api/v1` (see `.env.example`). `npm run dev` at the root works without it.

## Layout

```text
SB-APP/
├─ package.json                    # root: Husky + lint-staged configuration
├─ .husky/pre-commit              # secret checks + optional trufflehog + lint-staged
├─ frontend/
│  ├─ package.json                # frontend scripts and dependencies
│  ├─ .env.example                # VITE_API_BASE_URL
│  ├─ vite.config.ts              # dev server + /api and /socket.io proxy
│  ├─ tailwind.config.js          # design tokens and theme mapping
│  ├─ src/
│  │  ├─ main.tsx                 # app bootstrap
│  │  ├─ routes.tsx               # complete route map
│  │  ├─ lib/
│  │  │  ├─ api.ts                # Axios instance + auth interceptors
│  │  │  ├─ socket.ts             # socket.io client singleton
│  │  │  └─ permissions.ts        # access-level comparison helper
│  │  ├─ store/
│  │  │  ├─ authStore.ts          # token/user/permissions state
│  │  │  └─ themeStore.ts         # dark mode persistence
│  │  ├─ services/                # API service modules by domain
│  │  ├─ pages/                   # route pages (auth, modules, admin, landing)
│  │  ├─ components/
│  │  │  ├─ auth/                 # ProtectedRoute
│  │  │  ├─ layout/               # Layout/Header/Sidebar/AuthLayout
│  │  │  ├─ ui/                   # DataTable/Button/Pagination/etc.
│  │  │  └─ PermissionGate.tsx    # inline RBAC-gated rendering
│  │  ├─ hooks/                   # pagination + permission helpers
│  │  ├─ types/                   # API + model contracts
│  │  └─ index.css                # global styles + animations + CSS vars
│  ├─ mock/
│  │  ├─ mock-server.js           # json-server + custom routes + socket.io
│  │  └─ db.json                  # mock data
│  └─ public/
│     └─ logos/                   # society logos used by dashboard marquee
└─ logos/                         # repository-level static assets
```

## Architecture

### App bootstrap and global wrappers
- `src/main.tsx`:
  - initializes theme **before mount** (`useThemeStore.getState().initTheme()`)
  - wraps app in `ErrorBoundary`
  - mounts router via `RouterProvider`
  - mounts `react-hot-toast` toaster

### Routing topology (`src/routes.tsx`)
Routes are split into three layers:
1. Public landing route (`/`)
2. Auth layout routes (`/login`, `/register`)
3. Authenticated app layout routes under `<Layout/>` + `<ProtectedRoute/>`

Authenticated route groups:
- General protected:
  - `/dashboard`
  - `/profile`
  - `/change-password`
  - CRUD-style routes for societies/events/projects/reports/announcements
  - `/community`
- Admin-protected:
  - `/admin/users` requires module `users` and action `admin`

### State management (Zustand)
### `authStore.ts`
Stores:
- `token`
- `user`
- `permissions`
- `isAuthenticated`

Persists state to `localStorage` and rehydrates using safe JSON parse.

Key methods:
- `login(email, password)`
- `register(name, email, password)`
- `logout()`
- `fetchPermissions()` from `/user/permissions`
- `getAccessLevel(module)`
- `updateUserProfile(data)`

### `themeStore.ts`
Stores and persists `darkMode`; toggles `.dark` class on `<html>`.

### API layer
### Axios instance (`lib/api.ts`)
- base URL from `VITE_API_BASE_URL` (fallback `/api/v1`)
- request interceptor attaches the auth token in the HTTP authorization header when available
- response interceptor handles `401` by clearing token and redirecting to `/login`

### Service modules (`src/services/*`)
Each domain owns one service wrapper with typed methods.
Examples:
- `authService` (`/auth/login`, `/auth/register`, `/auth/change-password`)
- `societyService` (`/societies`)
- `eventService` (`/events`)
- `projectService` (`/projects`)
- `reportService` (`/reports`)
- `announcementService` (`/announcements`)
- `communityService` (`/community/messages`)
- `userService` (`/users`)

### Permission model and gatekeeping
Permission data shape (`types/models.ts`):
```ts
{ module: string; action: string; accessLevel: 'none' | 'read' | 'write' | 'admin' | 'superadmin' }
```

UI enforcement happens in three places:
1. **Route-level**: `ProtectedRoute`
2. **Component-level**: `PermissionGate`
3. **Navigation-level**: `Sidebar` hides modules user cannot read

Action-to-level mapping treats `create` like `write`, and `delete` like `admin`.

### UI foundation
- Tailwind tokens are mapped to CSS variables (`index.css` + `tailwind.config.js`)
- Dark mode switches token values by toggling `.dark`
- Reusable UI blocks:
  - `Button`
  - `DataTable` (sortable headers)
  - `SearchInput` (debounced)
  - `Pagination`
  - `LoadingSpinner`
  - `ErrorBoundary`

### Security-conscious rendering
HTML content from API is sanitized before injection:
- `ReportDetailPage` uses `DOMPurify.sanitize(...)`
- `CommunityPage` uses `DOMPurify.sanitize(...)`

This is critical for backend teams returning rich text fields (`report.content`, message content).

### Realtime communication
`lib/socket.ts` manages a socket.io singleton.
- Host derived from `VITE_API_BASE_URL` (removes `/api/v1`)
- token sent through `socket.auth`
- reconnection is enabled

Community module:
- initial fetch via REST (`GET /community/messages`)
- live updates via `community:message` socket event

---

## Adding a module

When adding a new module (example: `budgets`), follow this existing pattern:

1. **Type contracts**
   - add model in `src/types/models.ts`
   - add API typing if needed in `src/types/api.ts`

2. **Service layer**
   - create `src/services/budgets.ts`
   - include list/detail/create/update/delete methods

3. **Pages**
   - create list/detail/form pages under `src/pages/budgets/`

4. **Routing**
   - register routes in `src/routes.tsx`
   - wrap protected routes using `ProtectedRoute`/module requirements when needed

5. **Navigation and RBAC**
   - add sidebar item in `Sidebar.tsx`
   - use `PermissionGate` for action-level controls

6. **UI consistency**
   - reuse existing `DataTable`, `SearchInput`, `Pagination`, `Button`, `LoadingSpinner`
   - follow tokenized classes (`text-ink`, `bg-surface`, etc.)

7. **Validation/security**
   - use `zod` + `react-hook-form` in forms
   - sanitize any HTML before `dangerouslySetInnerHTML`

8. **Realtime (optional)**
   - extend `lib/socket.ts` event handling if module needs live updates

---

## Mock server (frontend-only work)

`frontend/mock/mock-server.js` provides:
- json-server data source (`db.json`)
- auth mock endpoints
- permission mock endpoint
- pagination wrappers
- REST CRUD mapping to collections
- socket.io server
- broadcast on community message creation

Resource map implemented:
- `/api/v1/users` -> `users`
- `/api/v1/societies` -> `societies`
- `/api/v1/events` -> `events`
- `/api/v1/projects` -> `projects`
- `/api/v1/reports` -> `reports`
- `/api/v1/announcements` -> `announcements`
- `/api/v1/community/messages` -> `communityMessages`

---

## Routes

| Route | Purpose | Protection |
|---|---|---|
| `/` | Marketing/landing | Public |
| `/login`, `/register` | Auth entry | Public (AuthLayout) |
| `/dashboard` | Overview + cards + carousel + marquee | Auth required |
| `/profile` | User profile | Auth required |
| `/change-password` | Password change | Auth required |
| `/societies*` | Society CRUD/list/detail | Auth required + action-based buttons |
| `/events*` | Event CRUD/list/detail | Auth required + action-based buttons |
| `/projects*` | Project CRUD/list/detail | Auth required + action-based buttons |
| `/reports*` | Report CRUD/list/detail | Auth required + action-based buttons |
| `/announcements*` | Announcement CRUD/list/detail | Auth required + action-based buttons |
| `/community` | Chat/community hub | Auth required |
| `/admin/users` | User management | Requires `users` + `admin` |

---

## Cautions

1. **401 handling is global**: any unauthorized API response logs user out and redirects to `/login`.
2. **Permissions drive UI visibility**: missing or wrong module keys hide routes/actions.
3. **Pagination meta is required on list pages**: without it, paging controls break.
4. **Rich text must be trusted+sanitized**: frontend sanitizes, but backend should still validate/stored content safely.
5. **Socket URL is derived from API base URL**: keep API base predictable (`.../api/v1`).

---
