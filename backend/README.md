# SB-APP Backend API

> Start from the [root README](../README.md): install once at the repo root and run `npm run dev`. Sections below predate the monorepo; where they disagree with the root README or the code, trust those.

RESTful API backend for the IEEE Student Branch app, built with Node.js, Express, and PostgreSQL (Prisma).

---

## 🚀 Quick Start

### Prerequisites

- Node.js 24 (see `.nvmrc`)
- PostgreSQL 16 (`docker compose up -d postgres` from the repo root; `npm run dev` from the root uses a temporary database)

### Installation

```bash
# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with your DATABASE_URL and JWT secret

# Seed database with sample data
npm run seed

# Start development server
npm run dev
```

---

## ⚙️ Environment Variables

```env
PORT=5000
NODE_ENV=development
DATABASE_URL=postgresql://sbapp:sbapp_dev_only@127.0.0.1:5432/sbapp
JWT_SECRET=your-secret-key-change-in-production
JWT_EXPIRES_IN=8h
```

---

## 📊 Database Schema

### User

```javascript
{
  email: String (unique),
  password: String (bcrypt hashed),
  role: 'ADMIN' | 'OFFICE_BEARER',
  name: String,
  societyId: ObjectId -> Society
}
```

### Society

```javascript
{
  name: String,
  shortName: String (unique),
  type: 'SOCIETY' | 'AFFINITY_GROUP' | 'COUNCIL',
  budget: Number,
  logoUrl: String,
  advisorSignatureUrl: String,
  officeBearers: [{
    name, position, email, phone, termYear
  }],
  members: [{
    ieeeId, name, email, contactNumber, grade
  }]
}
```

### Transaction

```javascript
{
  societyId: ObjectId -> Society,
  type: 'INCOME' | 'EXPENSE',
  amount: Number,
  category: String,
  description: String,
  date: Date,
  approvedBy: ObjectId -> User
}
```

### Event

```javascript
{
  societyId: ObjectId -> Society,
  title: String,
  date: Date,
  time: String,
  venue: String,
  eventType: String,
  participants: Number,
  description: String,
  images: [String],
  speakers: [{
    name, designation, organization, presentationTitle
  }]
}
```

### Project

```javascript
{
  societyId: ObjectId -> Society,
  title: String,
  category: 'TECHNICAL_PROJECT' | 'TRAVEL_GRANT' | 'SCHOLARSHIP' | 'AWARD',
  sanctioningBody: String,
  amountSanctioned: Number,
  startDate: Date,
  status: 'PROPOSED' | 'ONGOING' | 'COMPLETED' | 'CANCELLED' | 'ANNOUNCED' | 'AWARDED',
  description: String
}
```

### ProjectReport

```javascript
{
  societyId: ObjectId -> Society,
  title: String,
  reportType: String,
  reportDate: Date,
  content: String,
  attachments: [String]
}
```

### CalendarEvent

```javascript
{
  societyId: ObjectId -> Society,
  title: String,
  date: Date,
  time: String,
  venue: String,
  description: String,
  status: 'PROPOSED' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED'
}
```

### Announcement

```javascript
{
  societyId: ObjectId -> Society (optional),
  title: String,
  message: String,
  date: Date,
  senderName: String,
  targetAudience: 'ALL' | 'LEADERSHIP' | 'SOCIETY'
}
```

---

## 🔌 API Endpoints

### Authentication

| Method | Endpoint                       | Description               | Access        |
| ------ | ------------------------------ | ------------------------- | ------------- |
| POST   | `/api/v1/auth/login`           | Login with email/password | Public        |
| GET    | `/api/v1/auth/me`              | Get current user profile  | Authenticated |
| POST   | `/api/v1/auth/change-password` | Change password           | Authenticated |

**Login Request:**

```json
{
  "email": "admin@ieee.org",
  "password": "admin"
}
```

**Login Response:**

```json
{
  "success": true,
  "data": {
    "token": "jwt_token_here",
    "user": {
      "id": "...",
      "email": "admin@ieee.org",
      "name": "Admin User",
      "role": "ADMIN",
      "societyId": null
    }
  }
}
```

---

### Users (Admin Only)

| Method | Endpoint                           | Description         |
| ------ | ---------------------------------- | ------------------- |
| GET    | `/api/v1/users`                    | List all users      |
| GET    | `/api/v1/users/:id`                | Get user details    |
| POST   | `/api/v1/users/:id/reset-password` | Reset user password |

---

### Societies

| Method | Endpoint                                     | Description          | Access   |
| ------ | -------------------------------------------- | -------------------- | -------- |
| GET    | `/api/v1/societies`                          | List all societies   | All      |
| GET    | `/api/v1/societies/:id`                      | Get society details  | All      |
| PATCH  | `/api/v1/societies/:id/budget`               | Update budget        | Admin    |
| PATCH  | `/api/v1/societies/:id/logo`                 | Update logo          | Admin/OB |
| GET    | `/api/v1/societies/:id/office-bearers`       | Get office bearers   | All      |
| POST   | `/api/v1/societies/:id/office-bearers`       | Add office bearer    | Admin/OB |
| PUT    | `/api/v1/societies/:id/office-bearers/:obId` | Update office bearer | Admin/OB |
| DELETE | `/api/v1/societies/:id/office-bearers/:obId` | Remove office bearer | Admin/OB |
| GET    | `/api/v1/societies/:id/members`              | Get members          | All      |
| POST   | `/api/v1/societies/:id/members`              | Add member           | Admin/OB |
| DELETE | `/api/v1/societies/:id/members/:memberId`    | Remove member        | Admin/OB |

---

### Transactions

| Method | Endpoint                           | Description              | Access         |
| ------ | ---------------------------------- | ------------------------ | -------------- |
| GET    | `/api/v1/transactions`             | List all transactions    | Admin          |
| GET    | `/api/v1/transactions/society/:id` | Get society transactions | Admin/OB (own) |
| POST   | `/api/v1/transactions`             | Create transaction       | Admin/OB       |
| PUT    | `/api/v1/transactions/:id`         | Update transaction       | Admin/OB       |
| DELETE | `/api/v1/transactions/:id`         | Delete transaction       | Admin/OB       |

**Create Transaction:**

```json
{
  "societyId": "society_id",
  "type": "EXPENSE",
  "amount": 5000,
  "category": "Food & Catering",
  "description": "Workshop refreshments",
  "date": "2024-02-01"
}
```

---

### Events

| Method | Endpoint                     | Description        | Access   |
| ------ | ---------------------------- | ------------------ | -------- |
| GET    | `/api/v1/events`             | List all events    | All      |
| GET    | `/api/v1/events/society/:id` | Get society events | All      |
| POST   | `/api/v1/events`             | Create event       | Admin/OB |
| PUT    | `/api/v1/events/:id`         | Update event       | Admin/OB |
| DELETE | `/api/v1/events/:id`         | Delete event       | Admin/OB |

---

### Projects

| Method | Endpoint                       | Description          | Access   |
| ------ | ------------------------------ | -------------------- | -------- |
| GET    | `/api/v1/projects`             | List all projects    | All      |
| GET    | `/api/v1/projects/society/:id` | Get society projects | All      |
| POST   | `/api/v1/projects`             | Create project       | Admin/OB |
| PUT    | `/api/v1/projects/:id`         | Update project       | Admin/OB |
| DELETE | `/api/v1/projects/:id`         | Delete project       | Admin/OB |

---

### Calendar Events

| Method | Endpoint                       | Description              | Access   |
| ------ | ------------------------------ | ------------------------ | -------- |
| GET    | `/api/v1/calendar`             | List all calendar events | All      |
| GET    | `/api/v1/calendar/society/:id` | Get society events       | All      |
| POST   | `/api/v1/calendar`             | Create event             | Admin/OB |
| PUT    | `/api/v1/calendar/:id`         | Update event             | Admin/OB |
| DELETE | `/api/v1/calendar/:id`         | Delete event             | Admin/OB |

---

### Announcements

| Method | Endpoint                    | Description         | Access                 |
| ------ | --------------------------- | ------------------- | ---------------------- |
| GET    | `/api/v1/announcements`     | List announcements  | All (filtered by role) |
| POST   | `/api/v1/announcements`     | Create announcement | Admin/OB               |
| PUT    | `/api/v1/announcements/:id` | Update announcement | Admin/OB               |
| DELETE | `/api/v1/announcements/:id` | Delete announcement | Admin/OB               |

---

### Dashboard

| Method | Endpoint                        | Description        | Access         |
| ------ | ------------------------------- | ------------------ | -------------- |
| GET    | `/api/v1/dashboard`             | Overall statistics | Admin          |
| GET    | `/api/v1/dashboard/society/:id` | Society statistics | Admin/OB (own) |

**Dashboard Response:**

```json
{
  "success": true,
  "data": {
    "totalIncome": 150000,
    "totalExpenses": 85000,
    "balance": 65000,
    "transactionCount": 45,
    "upcomingEvents": 5,
    "activeProjects": 8
  }
}
```

---

## 🔒 Authentication & Authorization

### JWT Authentication

`POST /auth/login` returns the token in the body and also sets it in an `httpOnly`, `SameSite=Strict` cookie (`sb_session`; `Secure` over HTTPS). The browser app uses only the cookie, and every write it sends must carry the header `x-requested-with: sb-app` (CSRF defence). Scripts and tests may instead send the token as a header (no CSRF header needed):

```
Authorization: Bearer <jwt_token>
```

`POST /auth/logout` clears the cookie. After an admin password reset the account gets `403 PASSWORD_CHANGE_REQUIRED` on everything except change-password, logout, `GET /auth/me` and `GET /user/permissions` (and the socket handshake is refused) until the user sets a new password. Tokens are HS256 only; `JWT_SECRET` must be at least 32 characters.

### Role-Based Access Control (RBAC)

**Admin (`ADMIN`):**

- Full access to all resources
- Can manage all societies
- Can view and manage all users
- Can access system-wide statistics

**Office Bearer (`OFFICE_BEARER`):**

- Can manage own society's resources
- Cannot access other societies' data
- Cannot manage users
- Can only view own society statistics

---

## 📝 API Response Format

### Success Response

```json
{
  "success": true,
  "data": { ... },
  "count": 10,
  "message": "Optional message"
}
```

### Error Response

```json
{
  "success": false,
  "message": "Error description"
}
```

### Validation Error

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [
    {
      "field": "email",
      "message": "Invalid email format"
    }
  ]
}
```

---

## 🗄️ Database Seeding

The seed script creates:

- **5 Admin accounts**
- **40 IEEE Societies**
- **4 Affinity Groups**
- **5 IEEE Councils**
- Sample transactions, events, and projects

```bash
npm run seed
```

**Default Credentials:**

- Admin: `admin@ieee.org` / `admin`
- All Office Bearers: `<society>@ieee.org` / `office`

---

## 🛡️ Security Features

- **Password Hashing**: bcryptjs with salt rounds
- **JWT Tokens**: Signed with secret key, expiration time
- **Input Validation**: express-validator for all inputs
- **CORS**: Configured for allowed origins
- **Error Handling**: Centralized middleware
- **SQL Injection Protection**: Prisma parameterized queries; request values are type-checked before they reach a query
- **XSS Protection**: Input sanitization

---

## 🔧 Development Scripts

| Command        | Description                           |
| -------------- | ------------------------------------- |
| `npm start`    | Start production server               |
| `npm run dev`  | Start development server with nodemon |
| `npm run seed` | Seed database with sample data        |

---

## 📦 Dependencies

### Production

- `express` - Web framework
- `@prisma/client`, `pg` - PostgreSQL access
- `bcryptjs` - Password hashing
- `jsonwebtoken` - JWT authentication
- `express-validator` - Input validation
- `cors` - CORS middleware
- `dotenv` - Environment variables
- `multer` - File upload handling

### Development

- `nodemon` - Auto-restart on file changes

---

## 🚀 Deployment

### Production Checklist

- [ ] Set `NODE_ENV=production`
- [ ] Use strong `JWT_SECRET`
- [ ] Configure the production PostgreSQL database and run `prisma migrate deploy`
- [ ] Set up proper CORS origins
- [ ] Enable HTTPS
- [ ] Set up monitoring and logging
- [ ] Configure rate limiting
- [ ] Set up backup strategy

---

## 📊 Performance

- Database indexes on frequently queried columns
- Pagination support for large datasets
- Efficient query optimization
- Connection pooling

---

**SB-APP** | **API Version 1.0**
