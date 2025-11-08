# tests/test_greedy.py
from solver.greedy_sim import greedy_assign

class DummyStaff:
    def __init__(self, id, unavail=None):
        self.id = id
        self.unavailabilities = unavail or []
    def is_available(self, date_iso, template_id):
        return date_iso not in self.unavailabilities

def test_greedy_simple():
    staff = [DummyStaff("s1"), DummyStaff("s2")]
    shift_demands = [
        {"id":"d1","hospitalId":"h1","departmentId":"dep1","date":"2025-01-01","templateId":"t1","required":1},
        {"id":"d2","hospitalId":"h1","departmentId":"dep1","date":"2025-01-02","templateId":"t1","required":1},
    ]
    assignments, feasible, logs = greedy_assign(staff, shift_demands)
    assert feasible is True
    assert len(assignments) == 2
