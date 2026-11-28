"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import { Pencil, Users } from "lucide-react";
import { ConfirmStaffSession } from "./ConfirmStaffSession";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { barangayStaffLimit } from "@/lib/staff-access";
import { staffRequest } from "@/lib/staff-client";
import { StaffConfirmationRequired, withRecentStaffSignIn } from "@/lib/staff-action";

type BarangayAccess = { name: string; count: number; limit: number | null };
type LimitChange = { barangay: string; limit: number | null };

export function BarangayStaffLimits({ user }: { user: User }) {
  const [rows, setRows] = useState<BarangayAccess[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState<BarangayAccess | null>(null);
  const [value, setValue] = useState("");
  const [pending, setPending] = useState<LimitChange | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ error: "", message: "" });

  useEffect(() => {
    let cancelled = false;
    void staffRequest<{ barangays: BarangayAccess[] }>("/api/staff/manage?counts=barangay", undefined, user.uid)
      .then(({ barangays }) => { if (!cancelled) { setRows(barangays); setLoadError(""); } })
      .catch(() => { if (!cancelled) setLoadError("Barangay account counts and limits could not be loaded."); });
    return () => { cancelled = true; };
  }, [user.uid, revision]);

  async function save(change: LimitChange) {
    setSaving(true);
    setFeedback({ error: "", message: "" });
    try {
      await withRecentStaffSignIn(user, () => staffRequest("/api/staff/manage", { action: "set-barangay-limit", ...change }, user.uid));
      setEditing(null);
      setRows(current => current?.map(row => row.name === change.barangay ? { ...row, limit: change.limit } : row) ?? null);
      setRevision(current => current + 1);
      setFeedback({ error: "", message: `Saved the Semi-Admin limit for ${change.barangay}.` });
    } catch (failure) {
      if (failure instanceof StaffConfirmationRequired) setPending(change);
      else setFeedback({ error: failure instanceof Error ? failure.message : "Could not save the account limit.", message: "" });
    } finally { setSaving(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || saving || pending) return;
    const limit = value === "" ? null : barangayStaffLimit(Number(value));
    if (value !== "" && limit === null) {
      setFeedback({ error: "Enter a whole number of accounts, or leave the limit blank.", message: "" });
      return;
    }
    void save({ barangay: editing.name, limit });
  }

  return <Card id="barangay-staff-access">
    <CardHeader>
      <CardTitle className="flex items-center gap-2"><Users className="size-5" aria-hidden="true" />Barangay staff access</CardTitle>
      <CardDescription>Set the maximum number of active Semi-Admins for each barangay.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {loadError && <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-sm">{loadError}</p><Button variant="outline" onClick={() => { setLoadError(""); setRevision(current => current + 1); }}>Retry</Button></div>}
      {!rows && !loadError && <p role="status" className="text-sm text-muted-foreground">Loading barangay account limits…</p>}
      {feedback.message && <p role="status" className="text-sm font-medium text-green-800">{feedback.message}</p>}
      {editing && <form onSubmit={submit} className="space-y-3 rounded-xl border bg-[#f8faf3] p-4">
        <h3 className="font-semibold">Set limit for {editing.name}</h3>
        <label className="block max-w-64 space-y-2 text-sm font-medium">Maximum Semi-Admin accounts
          <Input autoFocus type="number" min={0} step={1} value={value} onChange={event => setValue(event.target.value)} disabled={saving || !!pending}
            aria-describedby="barangay-limit-help" placeholder="No limit" />
        </label>
        <p id="barangay-limit-help" className="text-xs text-muted-foreground">Leave blank for no limit. Use 0 to pause new access. Existing accounts keep their access when you lower a limit.</p>
        {feedback.error && <p role="alert" className="text-sm text-red-800">{feedback.error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={saving || !!pending}>{saving ? "Saving…" : "Save limit"}</Button>
          <Button type="button" variant="outline" disabled={saving || !!pending} onClick={() => { setEditing(null); setFeedback({ error: "", message: "" }); }}>Cancel</Button>
        </div>
      </form>}
      {rows && <>
        <p className="text-sm"><strong>{rows.reduce((total, row) => total + row.count, 0)}</strong> active Semi-Admins</p>
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(row => <li key={row.name} className="flex items-center justify-between gap-2 rounded-lg border bg-[#eef3e8] p-3 text-sm">
            <div>
              <strong className="font-medium">{row.name}</strong>
              <p className="mt-1 text-xs text-muted-foreground">{row.count} active · {row.limit === null ? "No limit" : `Limit ${row.limit}`}</p>
              {row.limit !== null && row.count >= row.limit && <p className="mt-1 text-xs font-medium text-amber-800">Limit reached</p>}
            </div>
            <Button type="button" variant="outline" size="sm" disabled={saving || !!pending} aria-label={`Edit Semi-Admin limit for ${row.name}`}
              onClick={() => { setEditing(row); setValue(row.limit === null ? "" : String(row.limit)); setFeedback({ error: "", message: "" }); }}>
              <Pencil aria-hidden="true" />Edit limit
            </Button>
          </li>)}
        </ul>
      </>}
      {pending && <ConfirmStaffSession user={user} onCancel={() => setPending(null)} onConfirmed={async () => {
        setPending(null);
        await save(pending);
      }} />}
    </CardContent>
  </Card>;
}
