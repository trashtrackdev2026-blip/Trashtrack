"use client";

import { RecordCell } from "@/components/ui/record-cell";

import { KpiCard } from "@/components/ui/kpi-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CalendarDays,
  AlertTriangle,
  Megaphone,
  Calendar as CalendarIcon,
  Search,
  ChevronDown,
  Eye,
  Pencil,
  Trash2,
  Check
} from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { useState, useEffect } from "react";
import { collection, doc, deleteDoc } from "firebase/firestore";
import { subscribeWithDeadline } from "@/lib/live-data";
import { DataState } from "@/components/ui/data-state";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { staffRequest } from "@/lib/staff-client";
import { EditNotificationDialog } from "@/components/notifications/EditNotificationDialog";
import { notificationCategory, notificationCategoryLabel } from "@/lib/notification-categories";
import { notificationDeliveryLabel } from "@/lib/notification-edit";
import { announcementExpired, phoneDeliveryDue } from "@/lib/notification-publication";
import { useSchedulingClock } from "@/lib/use-scheduling-clock";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

interface NotificationData {
  id: string;
  title: string;
  message: string;
  outcomeNotes?: string;
  type: string;
  isRead: boolean;
  date?: string;
  endDate?: string;
  recipients: string;
  push: boolean;
  pushStatus: string;
  createdAtMillis: number;
  pushStartedAtMillis?: number;
  pushNextRetryAt?: number;
  pushRetryable?: boolean;
  revision?: number;
}

export default function NotificationsPage() {
  const { role } = useAuth();
  const announcementClock = useSchedulingClock();
  const [notifications, setNotifications] = useState<NotificationData[]>([]);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retryData = () => { setLoading(true); setDataError(null); setAttempt(value => value + 1); };
  const [deleteTarget, setDeleteTarget] = useState<NotificationData | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [filterNow, setFilterNow] = useState(() => Date.now());
  const [dateFilter, setDateFilter] = useState("date");
  const [editingNotice,setEditingNotice] = useState<NotificationData|null>(null);
  const [selectedNotifId, setSelectedNotifId] = useState<string | null>(null);
  const selectedNotif = notifications.find(notice=>notice.id===selectedNotifId) || null;
  const [retrying, setRetrying] = useState<string | null>(null);
  const [deliveryError, setDeliveryError] = useState("");

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Filter State
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("category");

  const filteredNotifications = notifications.filter((notif) => {
    const matchesSearch = notif.title.toLowerCase().includes(search.toLowerCase()) || notif.message.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = category === "category" || notificationCategory(notif.type) === category;


    const now = filterNow;
    const today = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Manila"}).format(new Date(now));
    const matchesDate = dateFilter === "date" || (notif.createdAtMillis > 0 && (dateFilter === "today" ? new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Manila"}).format(new Date(notif.createdAtMillis)) === today : notif.createdAtMillis >= now - 7 * 86400000 && notif.createdAtMillis <= now));
    return matchesSearch && matchesCategory && matchesDate;
  });

  useEffect(() => {
    if (role !== "Admin") return;
    return subscribeWithDeadline(collection(db, "notifications"), querySnapshot => {
      const notifs: NotificationData[] = [];
      querySnapshot.forEach((doc) => {
        const data = doc.data();
        const millis = (value: unknown): number => typeof value === "number" ? value :
          value && typeof value === "object" && "toMillis" in value && typeof value.toMillis === "function" ? value.toMillis() : 0;
        const timestamp = millis(data.createdAt) || millis(data.timestamp);
        notifs.push({
          id: doc.id,
          title: data.title || "Notification",
          message: data.message || "",
          outcomeNotes:typeof data.outcomeNotes === "string" ? data.outcomeNotes : "",
          endDate: typeof data.endDate === "string" ? data.endDate : undefined,
          type: data.type || "general",
          isRead: data.isRead || false,
          recipients: data.recipients || "All Barangays", push: data.push === true, pushStatus: data.pushStatus || (data.push ? "pending" : "disabled"),
          createdAtMillis: timestamp, pushStartedAtMillis: millis(data.pushStartedAt),
          pushNextRetryAt: data.pushNextRetryAt, pushRetryable: data.pushRetryable, revision:Number(data.revision||0),
          date: timestamp ? new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : (data.date || "Recently")
        });
      });
      setNotifications(notifs.sort((a, b) => b.createdAtMillis - a.createdAtMillis));
      setLoading(false);
      setDataError(null);
    }, error => { setDataError(error.message.includes("taking too long") ? error.message : "Unable to load notifications. Check your connection and retry."); setLoading(false); });
  }, [role, attempt]);

  useEffect(() => {
    if (role !== "Admin") return;
    let disposed = false;
    let running = false;
    const resumeDelivery = async () => {
      if (running || !navigator.onLine) return;
      running = true;
      for (const notice of notifications.filter(item => phoneDeliveryDue(item)).slice(0, 3)) {
        if (disposed) break;
        try { await staffRequest("/api/notifications/send", { notificationId: notice.id }); }
        catch { /* Saved failures remain visible and eligible for the next retry. */ }
      }
      running = false;
    };
    const timer = window.setInterval(() => void resumeDelivery(), 30_000);
    const firstRetry = window.setTimeout(() => void resumeDelivery(), 1_500);
    window.addEventListener("online", resumeDelivery);
    // Let an in-progress publisher finish before starting an outbox retry.
    return () => { disposed = true; clearInterval(timer); clearTimeout(firstRetry); window.removeEventListener("online", resumeDelivery); };
  }, [role, notifications]);

  const safePage = Math.max(1,Math.min(currentPage,Math.ceil(filteredNotifications.length/itemsPerPage)||1));
  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);setDeleteError("");
    try {await deleteDoc(doc(db, "notifications", deleteTarget.id));setDeleteTarget(null);}
    catch {setDeleteError("The notification could not be deleted. Please retry.");}
    finally {setDeleting(false);}
  };
  const retryPhone = async (id: string) => {
    setRetrying(id); setDeliveryError("");
    try { await staffRequest("/api/notifications/send", { notificationId: id }); }
    catch (error) { setDeliveryError(error instanceof Error ? error.message : "Phone delivery could not be queued."); }
    finally { setRetrying(null); }
  };

  return (
    <>
      <div className="space-y-6 max-w-[1400px] mx-auto">
        <DataState loading={loading} error={dataError} onRetry={retryData} />
        {deliveryError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{deliveryError}</p>}

        {/* Header */}
        <div className="tt-legacy-heading flex flex-col gap-2 mb-2">
          <h1 className="text-[26px] font-bold text-slate-900 leading-tight">Notifications</h1>
          <p className="text-sm text-slate-500">Manage in-app announcements and their phone delivery. “Sent to phone service” confirms queuing, not that every resident has read it.</p>
        </div>

        {/* KPI Cards */}
        <div className="tt-metric-strip">
          <KpiCard
            title="Total Notifications"
            value={notifications.length.toString()}
            subtitle="All time"
            icon={<CalendarIcon className="w-7 h-7" />}
            iconBgColor="bg-[#E8F5E9]"
            iconColor="text-[#2E7D32]"
          />
          <KpiCard
            title="Schedules & Alerts"
            value={notifications.filter(n => notificationCategory(n.type) === 'schedule' || notificationCategory(n.type) === 'alert').length.toString()}
            subtitle="System alerts"
            icon={<CalendarDays className="w-7 h-7" />}
            iconBgColor="bg-blue-50"
            iconColor="text-blue-500"
          />
          <KpiCard
            title="Reports & Updates"
            value={notifications.filter(n => notificationCategory(n.type) === 'report').length.toString()}
            subtitle="Report status changes"
            icon={<AlertTriangle className="w-7 h-7" />}
            iconBgColor="bg-orange-50"
            iconColor="text-orange-500"
          />
          <KpiCard
            title="General Messages"
            value={notifications.filter(n => notificationCategory(n.type) !== 'report' && notificationCategory(n.type) !== 'schedule' && notificationCategory(n.type) !== 'alert').length.toString()}
            subtitle="Community announcements"
            icon={<Megaphone className="w-7 h-7" />}
            iconBgColor="bg-purple-50"
            iconColor="text-purple-500"
          />
        </div>

        {/* Action Bar */}
        <div className="flex flex-col sm:flex-row gap-4 items-center justify-between bg-white p-4 rounded-2xl border border-slate-100 shadow-sm mt-4">
          <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
            <div className="relative w-full sm:w-[280px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
                placeholder="Search notifications..."
                className="pl-9 h-11 bg-slate-50 border-slate-200"
              />
            </div>

            <div className="tt-filter-options flex flex-wrap gap-3">
              <Select value={category} onValueChange={(val) => { setCategory(val ?? "category"); setCurrentPage(1); }}>
                <SelectTrigger className="w-[140px] h-11 bg-white border-slate-200">
                  <SelectValue>{category === "category" ? "All categories" : category.charAt(0).toUpperCase()+category.slice(1)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="category">Category (All)</SelectItem>
                  <SelectItem value="schedule">Schedule</SelectItem>
                  <SelectItem value="alert">Alerts</SelectItem>
                  <SelectItem value="event">Events</SelectItem>
                </SelectContent>
              </Select>

              <Select value={dateFilter} onValueChange={value => {setDateFilter(value || "date");setFilterNow(Date.now());setCurrentPage(1);}}>
                <SelectTrigger className="w-[120px] h-11 bg-white border-slate-200">
                  <SelectValue>{dateFilter === "date" ? "All dates" : dateFilter === "today" ? "Today" : "Last 7 days"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="date">Date</SelectItem>
                  <SelectItem value="today">Today</SelectItem>
                  <SelectItem value="week">Last 7 days</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>


        </div>

        <h2 className="text-lg font-semibold">Notification history</h2>
        {/* Table Area */}
        <div className="tt-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table role="table" className="tt-record-table w-full text-left">
              <thead className="bg-slate-50/50 border-b border-slate-100">
                <tr>
                  <th className="py-4 px-6 text-xs font-bold text-slate-700 w-1/3">Title</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-700">Category</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-700">Audience</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-700">Date Sent</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-700">Status</th>
                  <th className="py-4 px-6 text-xs font-bold text-slate-700 text-center">Action</th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="divide-y divide-slate-100">
                {filteredNotifications.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage).map((notif) => (
                  <tr role="row" key={notif.id} className="hover:bg-slate-50 transition-colors group">
                    <RecordCell mobile="title" className="py-4 px-6">
                      <div className="flex items-start gap-4">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 mt-1 ${notif.type.toLowerCase() === 'report' ? 'bg-orange-50 text-orange-500' : notif.type.toLowerCase() === 'schedule' ? 'bg-blue-50 text-blue-500' : 'bg-[#E8F5E9] text-[#2E7D32]'}`}>
                          {notif.type.toLowerCase() === 'report' ? <AlertTriangle className="w-5 h-5" /> : notif.type.toLowerCase() === 'schedule' ? <CalendarDays className="w-5 h-5" /> : <Megaphone className="w-5 h-5" />}
                        </div>
                        <div className="flex flex-col">
                          <span className="font-bold text-slate-900 text-sm mb-1">{notif.title}</span>
                          <span className="text-[11px] text-slate-500 leading-snug line-clamp-2 max-w-sm">{notif.message}</span>
                        </div>
                      </div>
                    </RecordCell>
                    <RecordCell label="Category" className="py-4 px-6">
                      <span className={`text-[10px] font-bold px-3 py-1 rounded-full whitespace-nowrap ${notif.type.toLowerCase() === 'report' ? 'text-orange-600 bg-orange-50' : notif.type.toLowerCase() === 'schedule' ? 'text-blue-600 bg-blue-50' : 'text-[#2E7D32] bg-[#E8F5E9]'}`}>
                        {notificationCategoryLabel(notif.type).toUpperCase()}
                      </span>
                    </RecordCell>
                    <RecordCell label="Audience" className="py-4 px-6">
                      <span className="text-xs font-semibold text-slate-700">{notif.recipients}</span>
                    </RecordCell>
                    <RecordCell label="Date sent" className="py-4 px-6">
                      <div className="flex flex-col">
                        <span className="text-xs font-semibold text-slate-900">{notif.date || 'Recently'}</span>
                        {notif.endDate && <span className="mt-1 text-xs text-slate-600">Ends {notif.endDate}</span>}
                        {announcementExpired(notif.endDate, announcementClock) && <span className="mt-1 text-xs font-semibold text-amber-900">Expired</span>}
                      </div>
                    </RecordCell>
                    <RecordCell label="Status" className="py-4 px-6">
                      <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-3 py-1 rounded-full ${!notif.push ? 'text-slate-600 bg-slate-100' : notif.pushStatus === 'failed' ? 'text-red-800 bg-red-50' : notif.pushStatus === 'queued' ? 'text-[#174c39] bg-[#e8f0dc]' : 'text-amber-900 bg-amber-50'}`}>
                        {notificationDeliveryLabel(notif.push,notif.pushStatus)} {notif.push && notif.pushStatus === "queued" && <Check className="w-3 h-3" />}
                      </span>
                    </RecordCell>
                    <RecordCell mobile="actions" className="py-4 px-6">
                      <div className="flex items-center justify-center gap-2">
                        {notif.push && notif.pushStatus !== "queued" && <Button disabled={retrying !== null} variant="outline" size="sm" onClick={() => void retryPhone(notif.id)}>{retrying === notif.id ? "Queuing..." : "Retry phone delivery"}</Button>}
                        <Button
                          onClick={() => setSelectedNotifId(notif.id)}
                          variant="outline"
                          size="sm"
                          className="h-8 border-slate-200 text-slate-600 rounded-lg text-xs font-semibold hover:bg-[#F1F8F5] hover:text-[#2E7D32] hover:border-green-200"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1.5" /> View
                        </Button>
                        <Button variant="ghost" size="icon" aria-label={"Edit " + notif.title} disabled={notif.pushStatus === "sending" || announcementExpired(notif.endDate, announcementClock)} onClick={()=>setEditingNotice(notif)}><Pencil/></Button>
                        <Button aria-label={"Delete " + notif.title} onClick={() => {setDeleteTarget(notif);setDeleteError("");}} variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-red-600 hover:bg-red-50">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </RecordCell>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!loading && !filteredNotifications.length && <div className="tt-empty"><p>No announcements match these filters.</p><Button variant="outline" className="mt-3" onClick={() => {setSearch("");setCategory("category");setDateFilter("date");setCurrentPage(1);}}>Clear filters</Button></div>}
          {/* Pagination */}
          {(() => {
            const totalPages = Math.max(1, Math.ceil(filteredNotifications.length / itemsPerPage));
            const startItem = filteredNotifications.length > 0 ? (safePage - 1) * itemsPerPage + 1 : 0;
            const endItem = Math.min(safePage * itemsPerPage, filteredNotifications.length);

            return (
              <div className="py-4 px-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between bg-white gap-4">
                <span className="text-xs text-slate-500 font-medium">Showing {startItem} to {endItem} of {filteredNotifications.length} notifications</span>

                <div className="tt-page-buttons flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Previous notification page"
                    className="w-8 h-8 rounded-md border-slate-200 disabled:opacity-50"
                    disabled={safePage === 1}
                    onClick={() => setCurrentPage(Math.max(1,safePage - 1))}
                  >
                    <ChevronDown className="w-4 h-4 rotate-90" />
                  </Button>

                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    let pageNum = safePage;
                    if (totalPages <= 5) pageNum = i + 1;
                    else if (safePage <= 3) pageNum = i + 1;
                    else if (safePage >= totalPages - 2) pageNum = totalPages - 4 + i;
                    else pageNum = safePage - 2 + i;

                    return (
                      <Button
                        key={pageNum}
                        variant="outline"
                        size="icon"
                        aria-current={safePage === pageNum ? "page" : undefined}
                        className={`tt-page-number w-8 h-8 rounded-md border-slate-200 ${safePage === pageNum ? 'bg-[#1B5E20] text-white border-[#1B5E20] hover:bg-[#2E7D32] hover:text-white' : 'text-slate-600 hover:bg-slate-50'}`}
                        onClick={() => setCurrentPage(pageNum)}
                      >
                        {pageNum}
                      </Button>
                    );
                  })}

                  {totalPages > 5 && currentPage < totalPages - 2 && (
                    <>
                      <span className="tt-page-ellipsis text-slate-400 px-1">...</span>
                      <Button
                        variant="outline"
                        size="icon"
                        className="tt-page-number w-8 h-8 rounded-md border-slate-200 text-slate-600 hover:bg-slate-50"
                        onClick={() => setCurrentPage(totalPages)}
                      >
                        {totalPages}
                      </Button>
                    </>
                  )}

                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Next notification page"
                    className="w-8 h-8 rounded-md border-slate-200 disabled:opacity-50"
                    disabled={safePage === totalPages}
                    onClick={() => setCurrentPage(Math.min(totalPages,safePage + 1))}
                  >
                    <ChevronDown className="w-4 h-4 -rotate-90" />
                  </Button>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {editingNotice&&<EditNotificationDialog key={editingNotice.id} notice={editingNotice} onClose={()=>setEditingNotice(null)}/>}
      <Dialog open={!!deleteTarget} onOpenChange={open => {if (!open && !deleting) setDeleteTarget(null);}}><DialogContent showCloseButton={!deleting}><DialogTitle>Delete notification?</DialogTitle><DialogDescription>This removes “{deleteTarget?.title}” from the notification history. Phone notifications already delivered cannot be recalled.</DialogDescription>{deleteError && <p role="alert" className="text-red-700">{deleteError}</p>}<div className="flex justify-end gap-3"><Button variant="outline" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</Button><Button disabled={deleting} onClick={() => void handleDelete()} className="bg-red-700 text-white hover:bg-red-800">{deleting ? "Deleting…" : "Delete notification"}</Button></div></DialogContent></Dialog>
      {/* View Notification Modal */}
      <Dialog open={selectedNotif !== null} onOpenChange={open => { if (!open) setSelectedNotifId(null); }}>
      {selectedNotif && (
          <DialogContent className="sm:max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto p-0 gap-0 bg-white">

            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <DialogTitle className="text-lg font-bold text-slate-900">Notification Details</DialogTitle>
              <DialogDescription className="sr-only">Saved notification sent to {selectedNotif.recipients}</DialogDescription>
            </div>

            <div className="p-8 flex flex-col gap-6">

              <div className="flex items-start gap-4">
                <div className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${selectedNotif.type.toLowerCase() === 'report' ? 'bg-orange-50 text-orange-500' : selectedNotif.type.toLowerCase() === 'schedule' ? 'bg-blue-50 text-blue-500' : 'bg-[#E8F5E9] text-[#2E7D32]'}`}>
                  {selectedNotif.type.toLowerCase() === 'report' ? <AlertTriangle className="w-6 h-6" /> : selectedNotif.type.toLowerCase() === 'schedule' ? <CalendarDays className="w-6 h-6" /> : <Megaphone className="w-6 h-6" />}
                </div>
                <div className="flex flex-col">
                  <span className="font-bold text-slate-900 text-lg mb-1">{selectedNotif.title}</span>
                  <div className="flex items-center gap-2">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${selectedNotif.type.toLowerCase() === 'report' ? 'text-orange-600 bg-orange-50' : selectedNotif.type.toLowerCase() === 'schedule' ? 'text-blue-600 bg-blue-50' : 'text-[#2E7D32] bg-[#E8F5E9]'}`}>
                      {selectedNotif.type}
                    </span>
                    <span className="text-xs text-slate-500">{selectedNotif.date}</span>
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-100 rounded-xl p-5">
                {selectedNotif.endDate && <p className="mb-3 text-xs font-semibold text-slate-700">End date: {selectedNotif.endDate} (Philippine time){announcementExpired(selectedNotif.endDate, announcementClock) ? " · Expired, read-only" : ""}</p>}
                <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">{selectedNotif.message}</p>
                {selectedNotif.outcomeNotes && <div className="mt-4 rounded-xl border bg-muted/30 p-4"><h3 className="text-sm font-semibold">Full outcome notes</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm">{selectedNotif.outcomeNotes}</p></div>}
              </div>

              <div className="flex w-full mt-2">
                <Button
                  onClick={() => setSelectedNotifId(null)}
                  className="w-full h-11 bg-[#1B5E20] hover:bg-[#2E7D32] text-white font-semibold rounded-xl shadow-sm"
                >
                  Close
                </Button>
              </div>

            </div>
          </DialogContent>
      )}
      </Dialog>
    </>
  );
}
