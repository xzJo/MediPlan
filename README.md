This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:8080](http://localhost:8080) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Schedule Management

### Overview

The `/admin/schedule` page provides a comprehensive interface for hospital staff scheduling optimization. It integrates with a constraint programming solver to generate fair and efficient shift assignments based on staff availability, shift demands, and departmental requirements.

### Setup Instructions

1. **Install Solver Dependencies**

   ```bash
   cd solver
   pip install -r requirements.txt
   ```

2. **Configure Environment Variables**
   Create a `.env` file in the `solver/` directory with:

   ```env
   SUPABASE_URL="your-supabase-url"
   SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
   ```

3. **Start the Solver Service**

   ```bash
   cd solver
   uvicorn app:app --host 0.0.0.0 --port 8001
   ```

4. **Configure Main Application**
   Ensure `SOLVER_URL="http://localhost:8001"` is set in your `.env.local` file.

### Usage Guide

1. **Access the Schedule Page**
   Navigate to `/admin/schedule` in your application.

2. **Select Department**
   Choose the department for which you want to create a schedule.

3. **Set Date Range**
   Specify the start and end dates for the scheduling period.

4. **Choose Parameters Preset**
   Select from available presets:

   - **Default**: Standard scheduling constraints
   - **Strict Rest**: Enforces minimum rest periods between shifts
   - **Night Light**: Optimizes for reduced night shift assignments

5. **Run Schedule**
   Click "Run Schedule" to initiate the optimization process. The solver will:

   - Consider staff availability and unavailability
   - Meet shift demand requirements
   - Balance workload fairness across staff
   - Minimize unmet shift demands

6. **View Results**

   - Browse recent runs and their status
   - View the generated schedule in tabular format
   - Review metrics including objective value, unmet demands, and assignments

7. **Export Data**
   Export the schedule to CSV format for external use.

### Key Features

- **Automated Optimization**: Uses OR-Tools constraint programming for optimal shift assignments
- **Real-time Status Updates**: Monitor solving progress and view results immediately
- **Flexible Parameters**: Multiple preset configurations for different scheduling needs
- **Staff Availability Integration**: Automatically considers staff unavailability and preferences
- **Demand Coverage**: Ensures shift requirements are met where possible
- **Fairness Optimization**: Balances shift distribution across available staff
- **Manual Overrides**: Lock/unlock assignments for manual adjustments
- **Export Functionality**: Generate CSV reports for payroll or external systems

### Required Environment Variables

- `SOLVER_URL`: URL of the scheduling solver service (default: `http://localhost:8001`)
- `SUPABASE_URL`: Supabase project URL (for solver data access)
- `SUPABASE_SERVICE_ROLE_KEY`: Supabase service role key (for solver data access)
