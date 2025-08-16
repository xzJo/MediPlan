// app/[locale]/admin/settings/departments/page.tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { X } from "lucide-react";

// import { supabase } from "@/lib/supabaseClient";

export default function DepartmentsPage() {
  // Temporary local state for departments
  const [departments, setDepartments] = useState<string[]>([
    "Cardiology",
    "Oncology",
    "Pediatrics",
    "Neurology",
  ]);

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [departmentToDelete, setDepartmentToDelete] = useState<string | null>(
    null
  );
  const [newDepartment, setNewDepartment] = useState("");

  // Delete handler
  const handleDelete = () => {
    if (departmentToDelete) {
      setDepartments((prev) => prev.filter((d) => d !== departmentToDelete));
      setDepartmentToDelete(null);
    }
    setIsDeleteDialogOpen(false);
  };

  // Add handler
  const handleAdd = () => {
    if (newDepartment.trim() && !departments.includes(newDepartment.trim())) {
      setDepartments((prev) => [...prev, newDepartment.trim()]);
    }
    setNewDepartment("");
    setIsAddDialogOpen(false);
  };

  // Example Supabase code for later
  /*
  useEffect(() => {
    const fetchDepartments = async () => {
      const { data, error } = await supabase.from("departments").select("*");
      if (error) {
        console.error(error);
      } else {
        setDepartments(data.map((d) => d.name));
      }
    };

    fetchDepartments();
  }, []);
  */

  return (
    <div className="px-4 md:px-12 lg:px-40 space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold">Manage Departments</h1>
        <Button onClick={() => setIsAddDialogOpen(true)}>Add Department</Button>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {departments.map((dept) => (
          <Card
            key={dept}
            className="relative group hover:shadow-md transition-shadow"
          >
            <CardContent className="flex items-center justify-between px-4">
              <span className="text-base font-medium">{dept}</span>
              <button
                onClick={() => {
                  setDepartmentToDelete(dept);
                  setIsDeleteDialogOpen(true);
                }}
                className="absolute top-2 right-2 p-1 rounded-full bg-gray-100 hover:bg-gray-200 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Delete confirmation dialog */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Delete</DialogTitle>
          </DialogHeader>
          <p>
            Are you sure you want to delete{" "}
            <span className="font-semibold">{departmentToDelete}</span>?
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsDeleteDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add department dialog */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Department</DialogTitle>
          </DialogHeader>
          <Input
            value={newDepartment}
            onChange={(e) => setNewDepartment(e.target.value)}
            placeholder="Enter department name"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleAdd}>Add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
