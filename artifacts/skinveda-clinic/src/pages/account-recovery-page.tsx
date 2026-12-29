import { useState, type FormEvent } from "react";
import { ArrowLeft, KeyRound, ShieldCheck } from "lucide-react";
import { useLocation } from "wouter";
import { useRecoverClinicAccounts } from "@workspace/api-client-react";

type PasswordField = "admin" | "doctor" | "reception";

const accountFields: Array<{
  id: PasswordField;
  label: string;
  username: string;
}> = [
  { id: "admin", label: "Admin", username: "admin@gmail.com" },
  { id: "doctor", label: "Doctor", username: "megha@skinvedda.com" },
  { id: "reception", label: "Reception", username: "reception@skinvedda.com" },
];

export default function AccountRecoveryPage() {
  const [, setLocation] = useLocation();
  const recovery = useRecoverClinicAccounts();
  const [recoveryCode, setRecoveryCode] = useState("");
  const [passwords, setPasswords] = useState<Record<PasswordField, string>>({
    admin: "",
    doctor: "",
    reception: "",
  });
  const [confirmations, setConfirmations] = useState<Record<PasswordField, string>>({
    admin: "",
    doctor: "",
    reception: "",
  });
  const [validationError, setValidationError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError("");
    const mismatch = accountFields.find(({ id }) => passwords[id] !== confirmations[id]);
    if (mismatch) {
      setValidationError(`The ${mismatch.label} password confirmations do not match.`);
      return;
    }
    recovery.mutate({
      data: {
        recoveryCode,
        adminPassword: passwords.admin,
        doctorPassword: passwords.doctor,
        receptionPassword: passwords.reception,
      },
    }, {
      onSuccess: () => {
        setRecoveryCode("");
        setPasswords({ admin: "", doctor: "", reception: "" });
        setConfirmations({ admin: "", doctor: "", reception: "" });
      },
    });
  }

  return (
    <main className="login-page">
      <section className="login-layout fade-in" aria-label="Recover clinic account access">
        <div className="login-form-side">
          <div className="login-form-wrap">
            <div className="mb-5">
              <button type="button" onClick={() => setLocation("/login")} className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
                <ArrowLeft size={16} /> Back to sign in
              </button>
            </div>
            <div className="login-heading">
              <h1>Recover account access</h1>
              <p>Set new passwords for the three retained logins.</p>
            </div>

            {recovery.isSuccess ? (
              <div className="notice mt-6 border border-primary/30 bg-primary/5 p-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck size={19} className="mt-0.5 shrink-0 text-primary" />
                  <div>
                    <p className="font-semibold text-foreground">All three passwords were reset.</p>
                    <p className="mt-1 text-sm text-muted-foreground">Old sessions have been revoked. Sign in separately with each new password. Remove the recovery code from Secrets after recovery is finished in both environments.</p>
                    <button type="button" onClick={() => setLocation("/login")} className="button-primary mt-4">
                      Return to sign in
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="notice mt-5 border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                  This resets all three account passwords at once. You need the one-time recovery code configured in project Secrets. Each password must be at least 12 characters.
                </div>
                <form onSubmit={submit} className="login-form mt-5" noValidate>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-foreground">One-time recovery code</span>
                    <input
                      className="input-control w-full"
                      type="password"
                      autoComplete="off"
                      minLength={32}
                      maxLength={256}
                      value={recoveryCode}
                      onChange={(event) => setRecoveryCode(event.target.value)}
                      required
                    />
                  </label>
                  {accountFields.map(({ id, label, username }) => (
                    <fieldset key={id} className="mt-4 grid gap-3 border-0 p-0">
                      <legend className="mb-1 text-sm font-semibold text-foreground">{label} · {username}</legend>
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-medium text-muted-foreground">New password</span>
                        <input
                          className="input-control w-full"
                          type="password"
                          autoComplete="new-password"
                          minLength={12}
                          maxLength={200}
                          value={passwords[id]}
                          onChange={(event) => setPasswords((current) => ({ ...current, [id]: event.target.value }))}
                          required
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Confirm new password</span>
                        <input
                          className="input-control w-full"
                          type="password"
                          autoComplete="new-password"
                          minLength={12}
                          maxLength={200}
                          value={confirmations[id]}
                          onChange={(event) => setConfirmations((current) => ({ ...current, [id]: event.target.value }))}
                          required
                        />
                      </label>
                    </fieldset>
                  ))}

                  {(validationError || recovery.isError) && (
                    <div role="alert" className="notice notice-error">
                      {validationError || ("message" in (recovery.error ?? {}) && typeof recovery.error?.message === "string"
                        ? recovery.error.message
                        : "Account recovery could not be completed. Check the recovery code and try again.")}
                    </div>
                  )}
                  <button type="submit" disabled={recovery.isPending} className="button-primary mt-2 w-full">
                    {recovery.isPending ? <><span className="mini-loader" /> Resetting passwords…</> : <><KeyRound size={16} /> Reset all three passwords</>}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
