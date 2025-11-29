# lib/models.py
from dataclasses import dataclass
from typing import Optional, List

@dataclass
class Staff:
    id: str
    hospitalId: str
    name: Optional[str]
    email: Optional[str]
    # a simple representation of unavailabilities: set of ISO date strings
    unavailabilities: List[str]

    def is_available(self, date_iso: str, template_id: str) -> bool:
        # simplest check: if date in unavailabilities -> not available
        return date_iso not in self.unavailabilities

@dataclass
class ShiftDemand:
    id: str
    hospitalId: str
    departmentId: str
    date: str  # ISO date string
    templateId: str
    required: int
