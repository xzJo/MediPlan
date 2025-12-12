# MediPlan - Hospital Staff Scheduling System

MediPlan is a comprehensive web application designed for hospital staff scheduling. It supports natural language constraints input, automated schedule generation, leave management and staff data management.

## Tech Stack

- **Frontend**: Next.js 14 with TypeScript, React, Tailwind CSS
- **Backend**: Next.js API routes, Prisma ORM
- **Database**: PostgreSQL (via Supabase)
- **Authentication**: NextAuth.js
- **Scheduling Solver**: Python with OR-Tools, FastAPI
- **AI Integration**: LangChain
- **Internationalization**: next-intl
- **Deployment**: Vercel

## Modules

- **Authentication**: Basic registration, login, logout and reset password features
- **Staff Management**: Import, add and manage hospital staff data with department and level assignments
- **Constraint input**: Supports natural language constraint input
- **AI Scheduling**: AI-powered shift optimization
- **Leave Management**: Request and approve leaves with automatic scheduling integration

## Getting Started

### Prerequisites

- Node.js 18+
- Python 3.8+
- PostgreSQL database (Supabase recommended)
- Git

### Installation

1. **Clone the repository**

   ```bash
   git clone <repository-url>
   cd mediplan
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Set up environment variables**

   Create a `.env.local` file in the root directory:

   ```env
   DATABASE_URL="your-postgresql-connection-string"
   NEXTAUTH_SECRET="your-nextauth-secret"
   NEXTAUTH_URL="http://localhost:3000"
   SUPABASE_URL="your-supabase-url"
   SUPABASE_ANON_KEY="your-supabase-anon-key"
   SUPABASE_SERVICE_ROLE_KEY="your-supabase-service-role-key"
   SOLVER_URL="http://localhost:8001"
   ```

4. **Set up the database**

   ```bash
   npx prisma generate
   npx prisma db push
   ```

5. **Install Python dependencies for the solver**

   ```bash
   pip install -r requirements.txt
   ```

6. **Start the development server**
   ```bash
   npm run dev
   ```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the application.

### Setting up the Scheduling Solver

The scheduling solver is a Python service that uses OR-Tools for constraint programming optimization.

1. **Navigate to the solver directory**

   ```bash
   cd workers/python-worker
   ```

2. **Install dependencies**

   ```bash
   pip install -r requirements.txt
   ```

3. **Configure environment**
   Create a `.env` file in `workers/python-worker/`:

   ```env
   SUPABASE_URL="your-supabase-url"
   SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
   REDIS_URL="your-redis-url"  # if using Redis for queuing
   ```

4. **Start the solver service**
   ```bash
   python -m uvicorn app:app --host 0.0.0.0 --port 8001
   ```

## Project Structure

```
mediplan/
├── prisma/                 # Database schema and migrations
├── public/                 # Static assets
├── services/               # Business logic services
│   ├── constraints/        # Scheduling constraints
│   ├── entity-resolution/  # Data validation and resolution
│   └── langchain/          # AI integration
├── src/
│   └── app/                # Next.js app router
│       ├── [locale]/       # Internationalized routes
│       ├── admin/          # Admin dashboard
│       ├── scheduler/      # Scheduler interface
│       └── staff/          # Staff interface
├── workers/
│   └── python-worker/      # Scheduling solver service
└── messages/               # Internationalization files
```

## Schedule Management

### Overview

The scheduling system provides a comprehensive interface for hospital staff scheduling optimization. It integrates with a constraint programming solver to generate fair and efficient shift assignments based on staff availability, shift demands, and departmental requirements.

### Setup Instructions

1. **Install Solver Dependencies**

   ```bash
   cd workers/python-worker
   pip install -r requirements.txt
   ```

2. **Configure Environment Variables**
   Create a `.env` file in the `workers/python-worker/` directory with:

   ```env
   SUPABASE_URL="your-supabase-url"
   SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
   ```

3. **Start the Solver Service**

   ```bash
   cd workers/python-worker
   uvicorn app:app --host 0.0.0.0 --port 8001
   ```

4. **Configure Main Application**
   Ensure `SOLVER_URL="http://localhost:8001"` is set in your `.env.local` file.
