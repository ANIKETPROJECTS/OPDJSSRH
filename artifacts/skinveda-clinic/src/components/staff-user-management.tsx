import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getListStaffUsersQueryKey,
  useCreateStaffUser,
  useListStaffUsers,
  useUpdateStaffUser,
} from "@workspace/api-client-react";
import type { ClinicModule, StaffUser } from "@workspace/api-client-react";
import { Select } from "./clinic-ui";

const STAFF_MODULE_OPTIONS: { value: ClinicModule; label: string }[] = [
  { value: "dashboard", label: "Desk" },
  { value: "patients", label: "Patients" },
  { value: "appointments", label: "Appointments" },
  { value: "prescriptions", label: "Prescriptions" },
  { value: "prescriptionReview", label: "Prescription review" },
  { value: "pharmacy", label: "Pharmacy" },
  { value: "billing", label: "Billing" },
  { value: "reports", label: "Reports" },
  { value: "settings", label: "Settings" },
];

export function ModuleAccessFields({
  modules,
  onChange,
  testPrefix = "staff-module",
  profile,
}: {
  modules: ClinicModule[];
  onChange: (modules: ClinicModule[]) => void;
  testPrefix?: string;
  profile?: "receptionist" | "doctor";
}) {
  return <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
    {STAFF_MODULE_OPTIONS.filter((module) =>
      module.value === "prescriptionReview"
        ? profile === "receptionist"
        : module.value === "prescriptions"
          ? profile !== "receptionist"
          : true,
    ).map((module) => (
      <label key={module.value} className="flex min-h-10 cursor-pointer items-center gap-2 border border-border px-3 py-2 text-sm font-medium">
        <input
          type="checkbox"
          data-testid={`checkbox-${testPrefix}-${module.value}`}
          checked={modules.includes(module.value)}
          onChange={(event) => onChange(
            event.target.checked
              ? [...new Set([...modules, module.value])]
              : modules.filter((item) => item !== module.value),
          )}
        />
        {module.label}
      </label>
    ))}
  </div>;
}

type StaffDraft = {
  displayName: string;
  username: string;
  password: string;
  profile: "receptionist" | "doctor";
  modules: ClinicModule[];
  active: boolean;
};

const EMPTY_DRAFT: StaffDraft = {
  displayName: "",
  username: "",
  password: "",
  profile: "receptionist",
  modules: ["dashboard", "patients", "appointments", "prescriptionReview", "pharmacy", "billing", "settings"],
  active: true,
};

const PROFILE_MODULE_DEFAULTS: Record<StaffDraft["profile"], ClinicModule[]> = {
  receptionist: ["dashboard", "patients", "appointments", "prescriptionReview", "pharmacy", "billing", "settings"],
  doctor: ["dashboard", "patients", "appointments", "prescriptions", "pharmacy"],
};

function errorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return fallback;
}

export function StaffUserManagement() {
  const queryClient = useQueryClient();
  const users = useListStaffUsers({ query: { retry: false } });
  const createUser = useCreateStaffUser();
  const updateUser = useUpdateStaffUser();
  const [draft, setDraft] = useState<StaffDraft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  function startEditing(user: StaffUser) {
    setEditingId(user.id);
    setDraft({
      displayName: user.displayName,
      username: user.username,
      password: "",
      profile: user.profile,
      modules: [...user.modules],
      active: user.active,
    });
    setError("");
    setSaved(false);
  }

  function resetForm() {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setError("");
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaved(false);
    const displayName = draft.displayName.trim();
    const username = draft.username.trim().toLowerCase();
    if (!displayName || displayName.length > 120) {
      setError("Enter a name up to 120 characters.");
      return;
    }
    if (username.length < 3 || username.length > 120 || /[\u0000-\u001f\u007f]/.test(username)) {
      setError("Use a username with 3–120 characters and no control characters.");
      return;
    }
    if (!editingId && draft.password.length < 12) {
      setError("New passwords must be at least 12 characters.");
      return;
    }
    if (editingId && draft.password && draft.password.length < 12) {
      setError("A new password must be at least 12 characters.");
      return;
    }
    if (draft.modules.length === 0) {
      setError("Select at least one module.");
      return;
    }

    const data = {
      displayName,
      username,
      profile: draft.profile,
      modules: draft.modules,
      ...(draft.password ? { password: draft.password } : {}),
    };
    const onSuccess = () => {
      setSaved(true);
      setDraft(EMPTY_DRAFT);
      setEditingId(null);
      void queryClient.invalidateQueries({ queryKey: getListStaffUsersQueryKey() });
    };
    const onError = (reason: unknown) => setError(errorMessage(reason, "The staff account could not be saved."));
    if (editingId) {
      updateUser.mutate({ id: editingId, data: { ...data, active: draft.active } }, { onSuccess, onError });
    } else {
      createUser.mutate({ data: { ...data, password: draft.password } }, { onSuccess, onError });
    }
  }

  function toggleActive(user: StaffUser) {
    updateUser.mutate(
      { id: user.id, data: { active: !user.active } },
      {
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: getListStaffUsersQueryKey() }),
        onError: (reason) => setError(errorMessage(reason, "The account status could not be changed.")),
      },
    );
  }

  return (
    <section className="panel mt-5 p-5 md:p-7" data-testid="panel-staff-user-management">
      <div className="min-w-0">
        <h2 className="font-display text-lg font-bold tracking-[-.025em]">Staff accounts and access</h2>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">Create individual logins, choose a Reception or Doctor profile, and grant only the modules each person needs.</p>
      </div>

      <form onSubmit={save} className="mt-5 border-b border-border pb-6">
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-foreground">Staff name</span>
            <input className="input-control" data-testid="input-staff-name" maxLength={120} value={draft.displayName} onChange={(event) => setDraft({ ...draft, displayName: event.target.value })} placeholder="Full name" required />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-foreground">Login username</span>
            <input className="input-control" data-testid="input-staff-username" autoComplete="username" minLength={3} maxLength={120} value={draft.username} onChange={(event) => setDraft({ ...draft, username: event.target.value })} placeholder="Choose a unique username" required />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-foreground">Profile</span>
            <Select aria-label="Staff profile" data-testid="select-staff-profile" value={draft.profile} onChange={(value) => {
              const profile = value as StaffDraft["profile"];
              setDraft((current) => ({
                ...current,
                profile,
                modules: editingId
                  ? profile === "doctor"
                    ? current.modules.filter((module) => module !== "prescriptionReview")
                    : current.modules
                  : PROFILE_MODULE_DEFAULTS[profile],
              }));
            }}>
              <option value="receptionist">Reception</option>
              <option value="doctor">Doctor</option>
            </Select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-foreground">{editingId ? "New password (optional)" : "Password"}</span>
            <input className="input-control" data-testid="input-staff-password" type="password" autoComplete="new-password" minLength={editingId ? undefined : 12} maxLength={200} value={draft.password} onChange={(event) => setDraft({ ...draft, password: event.target.value })} placeholder={editingId ? "Leave blank to keep current password" : "At least 12 characters"} required={!editingId} />
          </label>
        </div>

        <fieldset className="mt-5">
          <legend className="mb-2 text-xs font-semibold text-foreground">Allowed modules</legend>
          <ModuleAccessFields
            modules={draft.modules}
            testPrefix="staff-module"
            profile={draft.profile}
            onChange={(modules) => setDraft((current) => ({ ...current, modules }))}
          />
        </fieldset>

        {editingId && <label className="mt-4 flex min-h-10 items-center gap-2 text-sm font-medium">
          <input type="checkbox" data-testid="checkbox-staff-active" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} />
          Allow this user to sign in
        </label>}
        {error && <p role="alert" data-testid="status-staff-user-error" className="mt-4 text-sm text-destructive">{error}</p>}
        {saved && <p role="status" data-testid="status-staff-user-saved" className="mt-4 text-sm font-medium text-primary">Staff account saved. Any existing session was signed out.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="submit" data-testid="button-save-staff-user" disabled={createUser.isPending || updateUser.isPending} className="button-primary">
            {createUser.isPending || updateUser.isPending ? "Saving…" : editingId ? "Save staff account" : "Create staff account"}
          </button>
          {editingId && <button type="button" className="button-secondary" onClick={resetForm}>Cancel edit</button>}
        </div>
      </form>

      <div className="mt-5">
        <h3 className="text-sm font-semibold text-foreground">Managed staff</h3>
        {users.isLoading && <p role="status" className="mt-3 text-sm text-muted-foreground">Loading staff accounts…</p>}
        {users.isError && <div className="mt-3 border border-border p-4">
          <p role="alert" className="text-sm font-semibold">Staff accounts could not be loaded.</p>
          <button type="button" className="button-secondary mt-3" onClick={() => users.refetch()}>Retry</button>
        </div>}
        {!users.isLoading && !users.isError && users.data?.items.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No additional staff accounts yet.</p>}
        {!!users.data?.items.length && <div className="mt-3 divide-y divide-border border-y border-border">
          {users.data.items.map((user) => (
            <div key={user.id} className="flex flex-wrap items-center justify-between gap-3 py-3" data-testid={`staff-user-row-${user.id}`}>
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-foreground">{user.displayName} <span className="font-normal text-muted-foreground">· {user.profile === "doctor" ? "Doctor" : "Reception"}</span></p>
                <p className="mt-0.5 break-all text-xs text-muted-foreground">{user.username} · {user.modules.map((key) => STAFF_MODULE_OPTIONS.find((item) => item.value === key)?.label ?? key).join(", ")}</p>
                <p className={`mt-1 text-xs font-semibold ${user.active ? "text-primary" : "text-destructive"}`}>{user.active ? "Active" : "Sign-in disabled"}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button type="button" className="button-secondary" data-testid={`button-edit-staff-${user.id}`} onClick={() => startEditing(user)}>Edit access</button>
                <button type="button" className="button-secondary" data-testid={`button-toggle-staff-${user.id}`} disabled={updateUser.isPending} onClick={() => toggleActive(user)}>{user.active ? "Disable" : "Enable"}</button>
              </div>
            </div>
          ))}
        </div>}
      </div>
    </section>
  );
}
