from fastapi import FastAPI, HTTPException
from supabase import create_client, Client
from datetime import datetime, date, timedelta
import os
from dotenv import load_dotenv
from ortools.sat.python import cp_model
from typing import List, Dict, TypedDict, Tuple, Optional
import json
from uuid import uuid4

# TypedDict definitions for return types
class ScheduleRunData(TypedDict):
    id: str
    hospitalId: str
    departmentId: str
    startDate: str
    endDate: str

class ShiftTemplateData(TypedDict):
    id: str
    code: str
    startMinute: int
    endMinute: int
    isNight: bool

class ShiftDemandData(TypedDict):
    date: str
    templateId: str
    required: int

class StaffData(TypedDict):
    id: str
    name: Optional[str]
    email: str

class UnavailabilityData(TypedDict):
    staffId: str
    date: str
    templateId: Optional[str]
    type: str
    reason: Optional[str]

# Load environment variables
load_dotenv()

app = FastAPI()

# Supabase client setup
supabase_url = os.getenv("SUPABASE_URL")
supabase_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY")
if not supabase_url or not supabase_key:
    raise ValueError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in environment variables")

supabase: Client = create_client(supabase_url, supabase_key)

def fetch_data(run_id: str) -> Tuple[ScheduleRunData, Dict[str, ShiftTemplateData], Dict[Tuple[str, str], int], List[StaffData], List[UnavailabilityData]]:
    """Fetch all required data for scheduling from Supabase.

    Returns:
        Tuple of (schedule_run, shift_templates, shift_demands, staff_list, unavailabilities)
    """
    # Load ScheduleRun data
    response = supabase.table("schedule_runs").select("*").eq("id", run_id).execute()
    if not response.data:
        raise ValueError("Schedule run not found")
    run = response.data[0]
    department_id = run['departmentId']
    start_date = run['startDate'][:10]
    end_date = run['endDate'][:10]

    # Load ShiftTemplates for department
    templates_response = supabase.table("shift_templates").select("*").eq("departmentId", department_id).execute()
    templates = {t['id']: t for t in templates_response.data}

    # Load ShiftDemands for department and date range
    demands_response = supabase.table("shift_demands").select("*").eq("departmentId", department_id).gte("date", start_date).lte("date", end_date).execute()
    demands = {(d['date'][:10], d['templateId']): d['required'] for d in demands_response.data}

    # Load Staff in department
    staff_response = supabase.table("staff").select("*").eq("departmentId", department_id).execute()
    staff_list = staff_response.data

    # Load Unavailability for staff in date range
    staff_ids = [s['id'] for s in staff_list]
    unav_response = supabase.table("unavailabilities").select("*").in_("staffId", staff_ids).gte("date", start_date).lte("date", end_date).execute()
    unavailabilities = unav_response.data

    return run, templates, demands, staff_list, unavailabilities
def build_and_solve(data):
    """Build CP-SAT model, add constraints and objective, solve with time limit, return assignments and metrics.

    Args:
        data: Tuple from fetch_data (schedule_run, shift_templates, shift_demands, staff_list, unavailabilities)

    Returns:
        Tuple of (assignments_list, metrics_dict)
    """
    run, templates, demands, staff_list, unavailabilities = data

    department_id = run['departmentId']
    hospital_id = run['hospitalId']
    start_date = date.fromisoformat(run['startDate'][:10])
    end_date = date.fromisoformat(run['endDate'][:10])

    template_ids = list(templates.keys())
    staff_ids = [s['id'] for s in staff_list]

    dates = [start_date + timedelta(days=i) for i in range((end_date - start_date).days + 1)]
    date_strs = [d.isoformat() for d in dates]

    # Create CP-SAT model
    model = cp_model.CpModel()

    # Binary variables x[s, d, t] for staff s, date d, shift template t
    x = {}
    for s in staff_ids:
        for d_str in date_strs:
            for t in template_ids:
                x[(s, d_str, t)] = model.NewBoolVar(f'x_{s}_{d_str}_{t}')

    # Constraint: One shift per staff per day
    for s in staff_ids:
        for d_str in date_strs:
            model.Add(sum(x[(s, d_str, t)] for t in template_ids) <= 1)

    # Constraint: Demand coverage
    unmet = {}
    for d_str in date_strs:
        for t in template_ids:
            assigned = sum(x[(s, d_str, t)] for s in staff_ids)
            req = demands.get((d_str, t), 0)
            unmet[(d_str, t)] = model.NewIntVar(0, len(staff_ids), f'unmet_{d_str}_{t}')
            model.Add(unmet[(d_str, t)] >= req - assigned)

    # Constraint: Unavailability
    for u in unavailabilities:
        s = u['staffId']
        d_str = u['date'][:10]
        if u['templateId'] is None:
            # Full day unavailable
            for t in template_ids:
                if (s, d_str, t) in x:
                    model.Add(x[(s, d_str, t)] == 0)
        else:
            t = u['templateId']
            if (s, d_str, t) in x:
                model.Add(x[(s, d_str, t)] == 0)

    # Objective: Minimize unmet demand + fairness
    penalty_unmet = 1000
    total_unmet = sum(unmet.values())

    shifts_per_staff = {}
    for s in staff_ids:
        shifts_per_staff[s] = sum(x[(s, d_str, t)] for d_str in date_strs for t in template_ids)

    max_shifts = model.NewIntVar(0, len(date_strs), 'max_shifts')
    min_shifts = model.NewIntVar(0, len(date_strs), 'min_shifts')
    for s in staff_ids:
        model.Add(shifts_per_staff[s] <= max_shifts)
        model.Add(shifts_per_staff[s] >= min_shifts)
    fairness = max_shifts - min_shifts

    model.Minimize(penalty_unmet * total_unmet + fairness)

    # Solve the model with time limit
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 60.0  # 1 minute time limit
    status = solver.Solve(model)

    assignments = []
    metrics = {}

    if status == cp_model.OPTIMAL or status == cp_model.FEASIBLE:
        total_assigned = 0
        total_unmet_count = 0
        for s in staff_ids:
            for d_str in date_strs:
                for t in template_ids:
                    if solver.Value(x[(s, d_str, t)]) == 1:
                        assignments.append({
                            'staffId': s,
                            'date': d_str,
                            'templateId': t
                        })
                        total_assigned += 1
        for key in unmet:
            total_unmet_count += solver.Value(unmet[key])

        metrics = {
            'status': 'optimal' if status == cp_model.OPTIMAL else 'feasible',
            'objective': solver.ObjectiveValue(),
            'unmet': total_unmet_count,
            'assigned': total_assigned,
            'fairness': solver.Value(fairness)
        }
    else:
        metrics = {'status': 'infeasible'}

    return assignments, metrics
def write_back(run_id: str, assignments: List[Dict], metrics: Dict):
    """Helper function to write back assignments and update schedule run status.

    Performs bulk insert of assignments into the assignments table and updates
    the schedule_runs table with solved status, objective, and summary metrics.

    Args:
        run_id: The ID of the schedule run
        assignments: List of assignment dictionaries with staffId, date, templateId
        metrics: Dictionary containing objective, unmet, assigned, etc.
    """
    # Fetch run data to get hospitalId and departmentId
    response = supabase.table("schedule_runs").select("hospitalId, departmentId").eq("id", run_id).execute()
    if not response.data:
        raise ValueError("Schedule run not found")
    run_data = response.data[0]
    hospital_id = run_data['hospitalId']
    department_id = run_data['departmentId']

    # Prepare assignments for bulk insert
    assignments_to_insert = []
    for assignment in assignments:
        assignments_to_insert.append({
            'id': f"asgn_{uuid4().hex}",  
            'runId': run_id,
            'hospitalId': hospital_id,
            'departmentId': department_id,
            'staffId': assignment['staffId'],
            'date': assignment['date'],
            'templateId': assignment['templateId'],
            'locked': False
        })

    # Bulk insert assignments
    if assignments_to_insert:
        supabase.table("assignments").insert(assignments_to_insert).execute()

    # Prepare summary JSON
    summary = {
        'unmetTotal': metrics.get('unmet', 0),
        'assigned': metrics.get('assigned', 0)
    }

    # Update schedule_runs
    update_data = {
        'status': 'solved',
        'objective': metrics.get('objective'),
        'summary': json.dumps(summary),
        'solvedAt': datetime.utcnow().isoformat()
    }
    supabase.table("schedule_runs").update(update_data).eq("id", run_id).execute()

@app.get("/health")
def health():
    """Health check endpoint returning status and current UTC timestamp."""
    return {
        "status": "ok",
        "timestamp": datetime.utcnow().isoformat()
    }

@app.post("/internal/solve")
def solve(data: dict):
    """Solve endpoint that accepts runId and runs CP-SAT scheduling optimization."""
    run_id = data.get("runId")
    if not run_id:
        raise HTTPException(status_code=400, detail="runId is required")

    try:
        data = fetch_data(run_id)
        assignments, metrics = build_and_solve(data)
        if metrics['status'] == 'infeasible':
            update_data = {
                'status': 'infeasible',
                'summary': json.dumps({'reason': 'No feasible solution found'}),
                'solvedAt': datetime.utcnow().isoformat()
            }
            supabase.table("schedule_runs").update(update_data).eq("id", run_id).execute()
            return {"message": "Schedule is infeasible"}
        else:
            write_back(run_id, assignments, metrics)
            return {"message": "Schedule solved successfully"}

    except Exception as e:
        # Update status to error if something goes wrong
        try:
            update_data = {
                "status": "error",
                "summary": {"error": str(e)},
                "solvedAt": datetime.utcnow().isoformat()
            }
            supabase.table("schedule_runs").update(update_data).eq("id", run_id).execute()
        except Exception as e2:
            print("Failed to update run to error:", e2)
        raise HTTPException(status_code=500, detail=f"Error solving schedule: {str(e)}")
