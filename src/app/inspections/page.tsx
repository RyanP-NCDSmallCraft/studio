"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Button
} from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import {
  PlusCircle,
  ClipboardList,
  Eye,
  Edit,
  Filter,
  Play,
  CheckSquare,
  CalendarDays,
  Loader2,
  AlertTriangle,
  PlayCircle,
  CalendarClock,
  Clock,
  CheckCircle,
  XCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Ship,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  User as UserIcon,
} from "lucide-react";
import type { Inspection, Registration, User, Owner } from "@/types";
import { useAuth } from "@/hooks/useAuth";
import { formatFirebaseTimestamp, cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import {
  collection,
  getDocs,
  query,
  where,
  doc,
  getDoc,
  Timestamp,
  DocumentReference,
  type QueryConstraint,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isValid } from "date-fns";

// Helper function to safely convert Firestore Timestamps or other date forms to JS Date objects
const ensureSerializableDate = (dateValue: any): Date | undefined => {
  if (!dateValue) return undefined;
  if (dateValue instanceof Timestamp) {
    return dateValue.toDate();
  }
  if (dateValue instanceof Date) {
    return dateValue;
  }
  if (
    typeof dateValue === "object" &&
    dateValue !== null &&
    typeof dateValue.seconds === "number" &&
    typeof dateValue.nanoseconds === "number"
  ) {
    try {
      return new Timestamp(dateValue.seconds, dateValue.nanoseconds).toDate();
    } catch {
      return undefined;
    }
  }
  if (typeof dateValue === "string" || typeof dateValue === "number") {
    const parsedDate = new Date(dateValue);
    if (!isNaN(parsedDate.getTime())) {
      return parsedDate;
    }
  }
  return undefined;
};

const INSPECTION_STATUSES: Inspection["status"][] = [
  "Scheduled",
  "InProgress",
  "PendingReview",
  "Passed",
  "Failed",
  "Cancelled",
];

interface CraftNeedingInspection {
  registration: Registration;
  reason: "no_inspection" | "inspection_failed" | "registration_expired";
  reasonLabel: string;
  lastInspectionDate?: Date;
  lastInspectionId?: string;
  isExpired: boolean;
}

export default function InspectionListPage() {
  const {
    currentUser,
    isAdmin,
    isRegistrar,
    isSupervisor,
    isInspector,
    loading: authLoading,
  } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();

  // Tab State
  const initialTab = searchParams.get("tab") === "queue" ? "queue" : "inspections";
  const [activeTab, setActiveTab] = useState<string>(initialTab);

  // Data State
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Inspection Filters & Search
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [assignedToMeFilter, setAssignedToMeFilter] = useState(false);
  const [inspectionSearch, setInspectionSearch] = useState("");
  const [inspectionPage, setInspectionPage] = useState(1);
  const inspectionsPerPage = 15;

  // Queue Filters & Search
  const [queueSearch, setQueueSearch] = useState("");
  const [queueReasonFilter, setQueueReasonFilter] = useState<"all" | "no_inspection" | "inspection_failed" | "registration_expired">("all");
  const [queuePage, setQueuePage] = useState(1);
  const queuePerPage = 15;

  // Sync tab with URL
  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam === "queue" && activeTab !== "queue") {
      setActiveTab("queue");
    } else if (!tabParam && activeTab !== "inspections" && !searchParams.get("tab")) {
      // keep current tab unless explicitly changed
    }
  }, [searchParams, activeTab]);

  useEffect(() => {
    const statusesFromUrl = searchParams.get("status")?.split(",") || [];
    setStatusFilter(statusesFromUrl.filter((s) => s));
    setAssignedToMeFilter(searchParams.get("assignedTo") === "me");
  }, [searchParams]);

  // Helper to determine if registration is expired
  const isCraftExpired = useCallback((reg: Registration): boolean => {
    if (reg.status === "Expired") return true;
    if (reg.status !== "Approved") return false;
    if (!reg.expiryDate) return false;
    const exp =
      reg.expiryDate instanceof Date
        ? reg.expiryDate
        : (reg.expiryDate as any).toDate
        ? (reg.expiryDate as any).toDate()
        : new Date(String(reg.expiryDate));
    return isValid(exp) && exp < new Date();
  }, []);

  const getPrimaryOwnerName = (owners?: Owner[]) => {
    if (!owners || owners.length === 0) return "N/A";
    const primary = owners.find((o) => o.role === "Primary") || owners[0];
    if (primary.ownerType === "Company") return primary.companyName || "N/A";
    return `${primary.firstName || ""} ${primary.surname || ""}`.trim() || primary.companyName || "N/A";
  };

  const getPrimaryOwnerContact = (owners?: Owner[]) => {
    if (!owners || owners.length === 0) return null;
    const primary = owners.find((o) => o.role === "Primary") || owners[0];
    return primary.phone || primary.email || null;
  };

  const getPrimaryOwnerLocation = (owners?: Owner[]) => {
    if (!owners || owners.length === 0) return "NCD";
    const primary = owners.find((o) => o.role === "Primary") || owners[0];
    return primary.townDistrict || primary.llg || primary.wardVillage || "NCD";
  };

  const loadData = useCallback(async () => {
    if (authLoading) {
      setIsLoading(true);
      return;
    }
    if (!currentUser) {
      setInspections([]);
      setRegistrations([]);
      setIsLoading(false);
      setFetchError("Please log in to view inspections.");
      return;
    }

    setIsLoading(true);
    setFetchError(null);

    try {
      // 1. Fetch Registrations first (gives fast lookups and populates queue)
      const regSnapshot = await getDocs(collection(db, "registrations"));
      const loadedRegistrations: Registration[] = regSnapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          registrationId: docSnap.id,
          ...data,
          submittedAt: ensureSerializableDate(data.submittedAt),
          approvedAt: ensureSerializableDate(data.approvedAt),
          effectiveDate: ensureSerializableDate(data.effectiveDate),
          expiryDate: ensureSerializableDate(data.expiryDate),
          paymentDate: ensureSerializableDate(data.paymentDate),
          paymentConfirmedAt: ensureSerializableDate(data.paymentConfirmedAt),
          certificateGeneratedAt: ensureSerializableDate(data.certificateGeneratedAt),
          suspensionStartDate: ensureSerializableDate(data.suspensionStartDate),
          suspensionEndDate: ensureSerializableDate(data.suspensionEndDate),
          revokedAt: ensureSerializableDate(data.revokedAt),
          createdAt: ensureSerializableDate(data.createdAt),
          lastUpdatedAt: ensureSerializableDate(data.lastUpdatedAt),
        } as Registration;
      });

      setRegistrations(loadedRegistrations);
      const regMap = new Map<string, Registration>();
      loadedRegistrations.forEach((r) => regMap.set(r.registrationId, r));

      // 2. Query Inspections
      const queryConstraints: QueryConstraint[] = [];
      const assignedToMe = searchParams.get("assignedTo") === "me";
      const statusParam = searchParams.get("status");

      if (assignedToMe || (isInspector && !isAdmin && !isRegistrar && !isSupervisor)) {
        const userDocRef = doc(db, "users", currentUser.userId);
        queryConstraints.push(where("inspectorRef", "==", userDocRef));
      }

      if (statusParam) {
        const statusArray = statusParam.split(",").filter((s) => s);
        if (statusArray.length > 0) {
          queryConstraints.push(where("status", "in", statusArray));
        }
      }

      const inspectionsQuery = query(collection(db, "inspections"), ...queryConstraints);
      const inspectionSnapshot = await getDocs(inspectionsQuery);

      // 3. Resolve Inspections using the in-memory regMap (avoids N extra getDoc round-trips!)
      const inspectorCache = new Map<string, { id: string; displayName?: string }>();

      const inspectionsPromises = inspectionSnapshot.docs.map(async (docSnapshot) => {
        const data = docSnapshot.data();

        const getRefId = (refField: any): string | undefined => {
          if (refField instanceof DocumentReference) return refField.id;
          if (typeof refField === "string") return refField;
          if (refField && typeof refField.id === "string") return refField.id;
          return undefined;
        };

        const regId = getRefId(data.registrationRef);
        let registrationData: Inspection["registrationData"] = undefined;

        if (regId && regMap.has(regId)) {
          const reg = regMap.get(regId)!;
          registrationData = {
            id: reg.registrationId,
            scaRegoNo: reg.scaRegoNo,
            hullIdNumber: reg.hullIdNumber,
            craftMake: reg.craftMake,
            craftModel: reg.craftModel,
            craftType: reg.vesselType,
            craftImageUrl: reg.craftImageUrl,
          };
        } else if (regId) {
          try {
            const regDocSnap = await getDoc(doc(db, "registrations", regId));
            if (regDocSnap.exists()) {
              const regData = regDocSnap.data();
              registrationData = {
                id: regDocSnap.id,
                scaRegoNo: regData.scaRegoNo,
                hullIdNumber: regData.hullIdNumber,
                craftMake: regData.craftMake,
                craftModel: regData.craftModel,
                craftType: regData.vesselType,
                craftImageUrl: regData.craftImageUrl,
              };
            }
          } catch {
            // Ignore missing ref
          }
        }

        const inspectorId = getRefId(data.inspectorRef);
        let inspectorData: Inspection["inspectorData"] = undefined;

        if (inspectorId) {
          if (inspectorCache.has(inspectorId)) {
            inspectorData = inspectorCache.get(inspectorId);
          } else {
            try {
              const inspectorDocSnap = await getDoc(doc(db, "users", inspectorId));
              if (inspectorDocSnap.exists()) {
                const inspData = inspectorDocSnap.data();
                inspectorData = {
                  id: inspectorDocSnap.id,
                  displayName: inspData.displayName || inspData.email,
                };
                inspectorCache.set(inspectorId, inspectorData);
              }
            } catch {
              // Ignore
            }
          }
        }

        return {
          inspectionId: docSnapshot.id,
          displayId: data.displayId,
          registrationRef: regId,
          registrationData,
          inspectorRef: inspectorId,
          inspectorData,
          inspectionType: data.inspectionType || "Initial",
          scheduledDate: ensureSerializableDate(data.scheduledDate),
          inspectionDate: ensureSerializableDate(data.inspectionDate),
          status: data.status || "Scheduled",
          overallResult: data.overallResult,
          findings: data.findings,
          correctiveActions: data.correctiveActions,
          followUpRequired: data.followUpRequired || false,
          checklistItems: data.checklistItems || [],
          completedAt: ensureSerializableDate(data.completedAt),
          reviewedAt: ensureSerializableDate(data.reviewedAt),
          reviewedByRef: getRefId(data.reviewedByRef),
          createdAt: ensureSerializableDate(data.createdAt),
          createdByRef: getRefId(data.createdByRef),
          lastUpdatedAt: ensureSerializableDate(data.lastUpdatedAt),
          lastUpdatedByRef: getRefId(data.lastUpdatedByRef),
        } as Inspection;
      });

      const resolvedInspections = await Promise.all(inspectionsPromises);
      setInspections(resolvedInspections.filter((i) => i !== null));
    } catch (error: any) {
      const originalErrorMessage = error.message || "Unknown Firebase error";
      const originalErrorCode = error.code || "N/A";
      const detailedError = `Failed to fetch inspections. Original error: [${originalErrorCode}] ${originalErrorMessage}`;
      setFetchError(detailedError);
      toast({
        title: "Error Loading Inspections",
        description: detailedError,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, isAdmin, isRegistrar, isSupervisor, isInspector, toast, authLoading, searchParams]);

  useEffect(() => {
    if (authLoading) {
      setIsLoading(true);
      return;
    }
    if (currentUser) {
      loadData();
    } else {
      setIsLoading(false);
      setFetchError("Please log in to view inspections.");
      setInspections([]);
      setRegistrations([]);
    }
  }, [authLoading, currentUser, loadData]);

  // Compute craft that require inspections
  const craftNeedingInspection = useMemo(() => {
    // Map existing inspection records to registration IDs
    const latestInspectionMap = new Map<
      string,
      { status: string; inspectionId: string; date?: Date }
    >();

    inspections.forEach((insp) => {
      const regId =
        typeof insp.registrationRef === "string"
          ? insp.registrationRef
          : insp.registrationData?.id;
      if (!regId) return;

      const date = insp.inspectionDate || insp.scheduledDate;
      const existing = latestInspectionMap.get(regId);

      const statusPriority: Record<string, number> = {
        Passed: 6,
        PendingReview: 5,
        InProgress: 4,
        Scheduled: 3,
        Failed: 2,
        Cancelled: 1,
      };

      if (!existing || (statusPriority[insp.status] || 0) > (statusPriority[existing.status] || 0)) {
        latestInspectionMap.set(regId, {
          status: insp.status,
          inspectionId: insp.inspectionId,
          date: date instanceof Date ? date : undefined,
        });
      }
    });

    const queue: CraftNeedingInspection[] = [];

    registrations.forEach((reg) => {
      // Exclude drafts, suspended, revoked, rejected
      if (
        !reg.status ||
        reg.status === "Draft" ||
        reg.status === "Suspended" ||
        reg.status === "Revoked" ||
        reg.status === "Rejected"
      ) {
        return;
      }

      const inspInfo = latestInspectionMap.get(reg.registrationId);
      const isExpired = isCraftExpired(reg);

      // Case 1: Inspection failed -> Needs re-inspection
      if (inspInfo && inspInfo.status === "Failed") {
        queue.push({
          registration: reg,
          reason: "inspection_failed",
          reasonLabel: "Inspection Failed (Re-inspection Due)",
          lastInspectionDate: inspInfo.date,
          lastInspectionId: inspInfo.inspectionId,
          isExpired,
        });
        return;
      }

      // Case 2: Already has active/passed/scheduled inspection -> compliant
      if (
        inspInfo &&
        (inspInfo.status === "Passed" ||
          inspInfo.status === "InProgress" ||
          inspInfo.status === "PendingReview" ||
          inspInfo.status === "Scheduled")
      ) {
        return;
      }

      // Case 3: Registration has safetyCertNumber on file and is not expired
      if (reg.safetyCertNumber && reg.safetyCertNumber.trim() !== "" && !isExpired) {
        return;
      }

      // Case 4: Registration expired -> Requires inspection for renewal
      if (isExpired) {
        queue.push({
          registration: reg,
          reason: "registration_expired",
          reasonLabel: "Registration Expired (Renewal Due)",
          lastInspectionDate: inspInfo?.date,
          lastInspectionId: inspInfo?.inspectionId,
          isExpired: true,
        });
        return;
      }

      // Case 5: Approved/Active craft with NO inspection on record
      queue.push({
        registration: reg,
        reason: "no_inspection",
        reasonLabel: "No Safety Inspection on Record",
        lastInspectionDate: undefined,
        lastInspectionId: undefined,
        isExpired: false,
      });
    });

    return queue;
  }, [registrations, inspections, isCraftExpired]);

  // Filtered Inspections (Tab 1)
  const filteredInspections = useMemo(() => {
    return inspections.filter((insp) => {
      if (!inspectionSearch) return true;
      const q = inspectionSearch.toLowerCase();
      const idMatch = (insp.displayId || insp.inspectionId).toLowerCase().includes(q);
      const regoMatch = insp.registrationData?.scaRegoNo?.toLowerCase().includes(q) || false;
      const makeMatch = insp.registrationData?.craftMake?.toLowerCase().includes(q) || false;
      const modelMatch = insp.registrationData?.craftModel?.toLowerCase().includes(q) || false;
      const inspectorMatch = insp.inspectorData?.displayName?.toLowerCase().includes(q) || false;
      return idMatch || regoMatch || makeMatch || modelMatch || inspectorMatch;
    });
  }, [inspections, inspectionSearch]);

  // Paginated Inspections (Tab 1)
  const totalInspectionPages = Math.max(1, Math.ceil(filteredInspections.length / inspectionsPerPage));
  const paginatedInspections = useMemo(() => {
    const start = (inspectionPage - 1) * inspectionsPerPage;
    return filteredInspections.slice(start, start + inspectionsPerPage);
  }, [filteredInspections, inspectionPage, inspectionsPerPage]);

  // Filtered Craft Queue (Tab 2)
  const filteredQueue = useMemo(() => {
    return craftNeedingInspection.filter((item) => {
      // Reason filter
      if (queueReasonFilter !== "all" && item.reason !== queueReasonFilter) {
        return false;
      }

      // Search query
      if (!queueSearch) return true;
      const q = queueSearch.toLowerCase();
      const reg = item.registration;
      const rego = (reg.scaRegoNo || reg.interimRegoNo || reg.registrationId).toLowerCase();
      const make = (reg.craftMake || "").toLowerCase();
      const model = (reg.craftModel || "").toLowerCase();
      const owner = getPrimaryOwnerName(reg.owners).toLowerCase();
      const province = getPrimaryOwnerLocation(reg.owners).toLowerCase();
      const hin = (reg.hullIdNumber || "").toLowerCase();

      return (
        rego.includes(q) ||
        make.includes(q) ||
        model.includes(q) ||
        owner.includes(q) ||
        province.includes(q) ||
        hin.includes(q)
      );
    });
  }, [craftNeedingInspection, queueSearch, queueReasonFilter]);

  // Paginated Queue (Tab 2)
  const totalQueuePages = Math.max(1, Math.ceil(filteredQueue.length / queuePerPage));
  const paginatedQueue = useMemo(() => {
    const start = (queuePage - 1) * queuePerPage;
    return filteredQueue.slice(start, start + queuePerPage);
  }, [filteredQueue, queuePage, queuePerPage]);

  // Reset pagination on search/filter changes
  useEffect(() => {
    setInspectionPage(1);
  }, [inspectionSearch, statusFilter, assignedToMeFilter]);

  useEffect(() => {
    setQueuePage(1);
  }, [queueSearch, queueReasonFilter]);

  // Stats calculation
  const stats = useMemo(() => {
    let scheduled = 0;
    let inProgress = 0;
    let passed = 0;
    let failed = 0;

    inspections.forEach((insp) => {
      if (insp.status === "Scheduled") scheduled++;
      if (insp.status === "InProgress") inProgress++;
      if (insp.status === "Passed") passed++;
      if (insp.status === "Failed") failed++;
    });

    return {
      scheduled,
      inProgress,
      passed,
      failed,
      needingInspection: craftNeedingInspection.length,
    };
  }, [inspections, craftNeedingInspection]);

  const getStatusBadgeVariant = (status?: Inspection["status"]) => {
    switch (status) {
      case "Passed":
        return "default";
      case "Failed":
        return "destructive";
      case "Scheduled":
        return "secondary";
      case "InProgress":
        return "outline";
      case "PendingReview":
        return "outline";
      case "Cancelled":
        return "destructive";
      default:
        return "outline";
    }
  };

  const handleStatusFilterChange = (status: string, checked: boolean) => {
    const newStatusFilter = checked
      ? [...statusFilter, status]
      : statusFilter.filter((s) => s !== status);

    const params = new URLSearchParams(searchParams.toString());
    if (newStatusFilter.length > 0) {
      params.set("status", newStatusFilter.join(","));
    } else {
      params.delete("status");
    }
    router.push(`/inspections?${params.toString()}`);
  };

  const handleAssignedToMeChange = (checked: boolean) => {
    const params = new URLSearchParams(searchParams.toString());
    if (checked) {
      params.set("assignedTo", "me");
    } else {
      params.delete("assignedTo");
    }
    router.push(`/inspections?${params.toString()}`);
  };

  if (authLoading && isLoading) {
    return (
      <div className="flex h-64 justify-center items-center py-10">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="ml-2 font-medium">Loading inspection records and compliance queue...</p>
      </div>
    );
  }

  const canManageInspections = isAdmin || isRegistrar || isSupervisor;
  const canConductInspections = isInspector || canManageInspections;
  const activeFilterCount = statusFilter.length + (assignedToMeFilter ? 1 : 0);

  return (
    <div className="space-y-6">
      {/* 5-Column High-Impact Stats Bar */}
      <div className="grid gap-4 grid-cols-2 md:grid-cols-3 lg:grid-cols-5 mb-2">
        {/* Card 1: Scheduled */}
        <Card
          className="relative overflow-hidden bg-gradient-to-br from-blue-500/10 to-blue-500/5 hover:shadow-md transition-all duration-300 border-blue-500/20 cursor-pointer"
          onClick={() => {
            setActiveTab("inspections");
            handleStatusFilterChange("Scheduled", true);
          }}
        >
          <div className="absolute top-0 right-0 p-3 opacity-15">
            <CalendarClock className="w-12 h-12 text-blue-500" />
          </div>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wider">
              Scheduled
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600 dark:text-blue-500">
              {stats.scheduled}
            </div>
            <p className="text-xs font-medium text-blue-600/70 mt-0.5">Upcoming visits</p>
          </CardContent>
        </Card>

        {/* Card 2: In Progress */}
        <Card
          className="relative overflow-hidden bg-gradient-to-br from-amber-500/10 to-amber-500/5 hover:shadow-md transition-all duration-300 border-amber-500/20 cursor-pointer"
          onClick={() => {
            setActiveTab("inspections");
            handleStatusFilterChange("InProgress", true);
          }}
        >
          <div className="absolute top-0 right-0 p-3 opacity-15">
            <Clock className="w-12 h-12 text-amber-500" />
          </div>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
              In Progress
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600 dark:text-amber-500">
              {stats.inProgress}
            </div>
            <p className="text-xs font-medium text-amber-600/70 mt-0.5">Under evaluation</p>
          </CardContent>
        </Card>

        {/* Card 3: Passed */}
        <Card
          className="relative overflow-hidden bg-gradient-to-br from-emerald-500/10 to-emerald-500/5 hover:shadow-md transition-all duration-300 border-emerald-500/20 cursor-pointer"
          onClick={() => {
            setActiveTab("inspections");
            handleStatusFilterChange("Passed", true);
          }}
        >
          <div className="absolute top-0 right-0 p-3 opacity-15">
            <CheckCircle className="w-12 h-12 text-emerald-500" />
          </div>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
              Passed
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-500">
              {stats.passed}
            </div>
            <p className="text-xs font-medium text-emerald-600/70 mt-0.5">Safety compliant</p>
          </CardContent>
        </Card>

        {/* Card 4: Failed */}
        <Card
          className="relative overflow-hidden bg-gradient-to-br from-red-500/10 to-red-500/5 hover:shadow-md transition-all duration-300 border-red-500/20 cursor-pointer"
          onClick={() => {
            setActiveTab("inspections");
            handleStatusFilterChange("Failed", true);
          }}
        >
          <div className="absolute top-0 right-0 p-3 opacity-15">
            <XCircle className="w-12 h-12 text-red-500" />
          </div>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-semibold text-red-700 dark:text-red-400 uppercase tracking-wider">
              Failed
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600 dark:text-red-500">
              {stats.failed}
            </div>
            <p className="text-xs font-medium text-red-600/70 mt-0.5">Deficiencies noted</p>
          </CardContent>
        </Card>

        {/* Card 5: Requires Inspection (switches to Tab 2) */}
        <Card
          className={cn(
            "relative overflow-hidden cursor-pointer transition-all duration-300 border-amber-500/30",
            activeTab === "queue"
              ? "bg-amber-100/70 dark:bg-amber-950/40 ring-2 ring-amber-500 shadow-md"
              : "bg-gradient-to-br from-amber-500/15 via-orange-500/10 to-amber-500/5 hover:shadow-md hover:bg-amber-100/50 dark:hover:bg-amber-950/30"
          )}
          onClick={() => setActiveTab("queue")}
        >
          <div className="absolute top-0 right-0 p-3 opacity-20">
            <ShieldAlert className="w-12 h-12 text-amber-600" />
          </div>
          <CardHeader className="pb-1">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-bold text-amber-800 dark:text-amber-400 uppercase tracking-wider">
                Needs Inspection
              </CardTitle>
              {activeTab === "queue" && (
                <Badge variant="outline" className="text-[10px] font-bold border-amber-600 bg-amber-500 text-white py-0 px-1.5">
                  ACTIVE TAB
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-amber-700 dark:text-amber-400">
              {stats.needingInspection}
            </div>
            <p className="text-xs font-medium text-amber-700/80 mt-0.5 flex items-center gap-1">
              Click to view queue <ArrowRight className="h-3 w-3" />
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Page Title & Global Actions */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-8 w-8 text-primary" />
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Craft Inspections</h1>
            <p className="text-sm text-muted-foreground">
              Manage inspection schedules, conduct field audits, and track safety compliance backlog.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canConductInspections && (
            <Button asChild variant="secondary" className="shadow-xs">
              <Link href="/inspections/conduct-new">
                <PlayCircle className="mr-2 h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Start On-the-Spot
              </Link>
            </Button>
          )}
          {canManageInspections && (
            <Button asChild className="shadow-xs">
              <Link href="/inspections/new">
                <PlusCircle className="mr-2 h-4 w-4" /> Schedule New
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Main Dual-Tab Hub */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b pb-3">
          <TabsList className="grid grid-cols-2 h-11 p-1 bg-muted/80 w-full sm:w-[480px]">
            <TabsTrigger
              value="inspections"
              className="flex items-center justify-center gap-2 text-sm font-semibold data-[state=active]:shadow-xs"
            >
              <ClipboardList className="h-4 w-4" />
              <span>Inspection Records</span>
              <Badge variant="secondary" className="ml-1 px-1.5 py-0 text-xs">
                {inspections.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="queue"
              className="flex items-center justify-center gap-2 text-sm font-semibold data-[state=active]:bg-amber-500 data-[state=active]:text-white data-[state=active]:shadow-xs transition-colors"
            >
              <ShieldAlert className="h-4 w-4" />
              <span>Craft Requiring Inspection</span>
              <Badge
                variant="destructive"
                className={cn(
                  "ml-1 px-1.5 py-0 text-xs font-bold",
                  activeTab === "queue" ? "bg-white text-amber-700" : "bg-amber-600 text-white"
                )}
              >
                {craftNeedingInspection.length}
              </Badge>
            </TabsTrigger>
          </TabsList>

          {/* Quick link to Registrations */}
          <div className="text-xs text-muted-foreground">
            <span>Looking for full vessel registry? </span>
            <Link href="/registrations" className="text-primary hover:underline font-medium">
              Go to Registrations →
            </Link>
          </div>
        </div>

        {/* ============================================================== */}
        {/* TAB 1: INSPECTION RECORDS                                     */}
        {/* ============================================================== */}
        <TabsContent value="inspections" className="space-y-4 pt-1">
          <Card className="shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg">Inspection Records & History</CardTitle>
                  <CardDescription>
                    All scheduled, active, and completed inspection tickets.
                  </CardDescription>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Search Bar */}
                  <div className="relative w-full sm:w-64">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search inspections..."
                      value={inspectionSearch}
                      onChange={(e) => setInspectionSearch(e.target.value)}
                      className="pl-9 h-9 text-sm"
                    />
                  </div>

                  {/* Status & Assignment Filters */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" className="h-9">
                        <Filter className="mr-2 h-3.5 w-3.5" />
                        Filter
                        {activeFilterCount > 0 && (
                          <>
                            <Separator orientation="vertical" className="mx-2 h-4" />
                            <Badge variant="secondary" className="rounded-sm px-1 font-normal text-xs">
                              {activeFilterCount}
                            </Badge>
                          </>
                        )}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-[200px]">
                      <DropdownMenuLabel>Filter by</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuCheckboxItem
                        checked={assignedToMeFilter}
                        onCheckedChange={handleAssignedToMeChange}
                      >
                        Assigned to me
                      </DropdownMenuCheckboxItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel>Status</DropdownMenuLabel>
                      {INSPECTION_STATUSES.map((status) => (
                        <DropdownMenuCheckboxItem
                          key={status}
                          checked={statusFilter.includes(status)}
                          onCheckedChange={(checked) => handleStatusFilterChange(status, !!checked)}
                        >
                          {status}
                        </DropdownMenuCheckboxItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>

                  {/* Clear filter button */}
                  {(activeFilterCount > 0 || inspectionSearch) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setInspectionSearch("");
                        setStatusFilter([]);
                        setAssignedToMeFilter(false);
                        router.push("/inspections");
                      }}
                      className="h-9 text-xs"
                    >
                      Reset
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>

            <CardContent>
              {isLoading ? (
                <div className="flex h-40 justify-center items-center">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  <p className="ml-2">Fetching inspections...</p>
                </div>
              ) : fetchError ? (
                <div className="text-center py-10">
                  <div className="text-destructive space-y-2 p-4 border border-destructive/50 rounded-md bg-destructive/10 max-w-lg mx-auto">
                    <div className="flex justify-center items-center mb-2">
                      <AlertTriangle className="h-8 w-8 mr-2 text-destructive" />
                      <h3 className="text-lg font-semibold">Could Not Load Inspections</h3>
                    </div>
                    <p className="text-sm">{fetchError}</p>
                    <Button onClick={loadData} className="mt-3" size="sm">
                      Retry
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="rounded-md border overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/40">
                          <TableHead className="font-semibold">Inspection ID / Craft Rego</TableHead>
                          <TableHead className="font-semibold">Craft Details</TableHead>
                          <TableHead className="font-semibold">Type</TableHead>
                          <TableHead className="font-semibold">Scheduled Date</TableHead>
                          <TableHead className="font-semibold">Status</TableHead>
                          <TableHead className="font-semibold">Assigned Inspector</TableHead>
                          <TableHead className="text-right font-semibold">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedInspections.length > 0 ? (
                          paginatedInspections.map((insp) => {
                            const canBeStartedByCurrentUser =
                              (isInspector && insp.inspectorData?.id === currentUser?.userId) ||
                              isAdmin ||
                              isRegistrar;
                            const canEditScheduleByCurrentUser = isAdmin || isRegistrar || isSupervisor;
                            const canContinueConductingByCurrentUser =
                              (isInspector &&
                                insp.inspectorData?.id === currentUser?.userId &&
                                insp.status === "InProgress") ||
                              ((isAdmin || isRegistrar || isSupervisor) && insp.status === "InProgress");
                            const canReviewByCurrentUser = isRegistrar || isAdmin;

                            return (
                              <TableRow key={insp.inspectionId} className="hover:bg-muted/30">
                                <TableCell className="font-medium">
                                  <div className="font-mono font-semibold text-primary">
                                    {insp.displayId || insp.inspectionId}
                                  </div>
                                  <div className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                                    <Ship className="h-3 w-3" />
                                    {insp.registrationData?.scaRegoNo || "Rego N/A"}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <div className="font-medium text-sm">
                                    {insp.registrationData?.craftMake || "Craft Make N/A"}{" "}
                                    {insp.registrationData?.craftModel || ""}
                                  </div>
                                  <div className="text-xs text-muted-foreground">
                                    HIN: {insp.registrationData?.hullIdNumber || "N/A"}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <Badge variant="outline" className="font-normal text-xs">
                                    {insp.inspectionType}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-sm">
                                  {insp.scheduledDate
                                    ? formatFirebaseTimestamp(insp.scheduledDate, "PP")
                                    : "Not Scheduled"}
                                </TableCell>
                                <TableCell>
                                  <Badge variant={getStatusBadgeVariant(insp.status)}>
                                    {insp.status}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-sm">
                                  <div className="flex items-center gap-1 text-muted-foreground">
                                    <UserIcon className="h-3.5 w-3.5" />
                                    <span>
                                      {insp.inspectorData?.displayName ||
                                        (typeof insp.inspectorRef === "string"
                                          ? insp.inspectorRef
                                          : "Unassigned")}
                                    </span>
                                  </div>
                                </TableCell>
                                <TableCell className="text-right space-x-1 whitespace-nowrap">
                                  <Button variant="ghost" size="icon" asChild title="View Details">
                                    <Link href={`/inspections/${insp.inspectionId}`}>
                                      <Eye className="h-4 w-4" />
                                    </Link>
                                  </Button>

                                  {insp.status === "Scheduled" && canBeStartedByCurrentUser && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      asChild
                                      title="Start Inspection"
                                    >
                                      <Link href={`/inspections/${insp.inspectionId}/conduct`}>
                                        <Play className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                      </Link>
                                    </Button>
                                  )}

                                  {(insp.status === "Scheduled" || insp.status === "InProgress") &&
                                    canEditScheduleByCurrentUser && (
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        asChild
                                        title="Edit Schedule / Assignment"
                                      >
                                        <Link href={`/inspections/${insp.inspectionId}/edit-schedule`}>
                                          <CalendarDays className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                                        </Link>
                                      </Button>
                                    )}

                                  {insp.status === "InProgress" && canContinueConductingByCurrentUser && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      asChild
                                      title="Continue Conducting Inspection"
                                    >
                                      <Link href={`/inspections/${insp.inspectionId}/conduct`}>
                                        <Edit className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                                      </Link>
                                    </Button>
                                  )}

                                  {insp.status === "PendingReview" && canReviewByCurrentUser && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      asChild
                                      title="Review Inspection Results"
                                    >
                                      <Link href={`/inspections/${insp.inspectionId}`}>
                                        <CheckSquare className="h-4 w-4 text-blue-500" />
                                      </Link>
                                    </Button>
                                  )}
                                </TableCell>
                              </TableRow>
                            );
                          })
                        ) : (
                          <TableRow>
                            <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                              {inspectionSearch || statusFilter.length > 0 || assignedToMeFilter
                                ? "No inspections matched your filter criteria."
                                : "No inspection records found in database."}
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Pagination Controls */}
                  {totalInspectionPages > 1 && (
                    <div className="flex items-center justify-between pt-4 text-sm text-muted-foreground">
                      <div>
                        Showing {(inspectionPage - 1) * inspectionsPerPage + 1} to{" "}
                        {Math.min(inspectionPage * inspectionsPerPage, filteredInspections.length)} of{" "}
                        {filteredInspections.length} records
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => setInspectionPage(1)}
                          disabled={inspectionPage === 1}
                        >
                          <ChevronsLeft className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => setInspectionPage((p) => Math.max(1, p - 1))}
                          disabled={inspectionPage === 1}
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <span className="px-2 text-xs font-medium">
                          Page {inspectionPage} of {totalInspectionPages}
                        </span>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => setInspectionPage((p) => Math.min(totalInspectionPages, p + 1))}
                          disabled={inspectionPage === totalInspectionPages}
                        >
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => setInspectionPage(totalInspectionPages)}
                          disabled={inspectionPage === totalInspectionPages}
                        >
                          <ChevronsRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ============================================================== */}
        {/* TAB 2: CRAFT REQUIRING INSPECTION (ACTION QUEUE)               */}
        {/* ============================================================== */}
        <TabsContent value="queue" className="space-y-4 pt-1">
          {/* Informative Alert Banner */}
          <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200">
            <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5" />
            <AlertTitle className="font-semibold text-base flex items-center gap-2">
              Safety Compliance Action Queue
              <Badge variant="destructive" className="bg-amber-600 text-white font-bold ml-2">
                {craftNeedingInspection.length} Craft Pending
              </Badge>
            </AlertTitle>
            <AlertDescription className="text-sm mt-1 leading-relaxed">
              These registered small craft currently have <strong>no valid safety certificate or passed inspection</strong> on file, or their registration has expired and requires re-inspection for the next renewal cycle.
              Inspectors can immediately initiate field audits using <strong>Start On-the-Spot</strong> or schedule upcoming visits with <strong>Schedule</strong>.
            </AlertDescription>
          </Alert>

          <Card className="shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-lg">Uninspected & Overdue Craft Queue</CardTitle>
                  <CardDescription>
                    Directly launch inspection workflows with craft data automatically pre-filled.
                  </CardDescription>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Search Bar */}
                  <div className="relative w-full sm:w-64">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search craft, rego, owner, port..."
                      value={queueSearch}
                      onChange={(e) => setQueueSearch(e.target.value)}
                      className="pl-9 h-9 text-sm"
                    />
                  </div>

                  {/* Reason Filter Buttons */}
                  <div className="flex items-center gap-1 border rounded-md p-0.5 bg-muted/40 text-xs">
                    <Button
                      variant={queueReasonFilter === "all" ? "secondary" : "ghost"}
                      size="sm"
                      className="h-7 px-2 text-xs font-medium"
                      onClick={() => setQueueReasonFilter("all")}
                    >
                      All ({craftNeedingInspection.length})
                    </Button>
                    <Button
                      variant={queueReasonFilter === "no_inspection" ? "secondary" : "ghost"}
                      size="sm"
                      className="h-7 px-2 text-xs font-medium"
                      onClick={() => setQueueReasonFilter("no_inspection")}
                    >
                      Never Inspected
                    </Button>
                    <Button
                      variant={queueReasonFilter === "registration_expired" ? "secondary" : "ghost"}
                      size="sm"
                      className="h-7 px-2 text-xs font-medium"
                      onClick={() => setQueueReasonFilter("registration_expired")}
                    >
                      Expired
                    </Button>
                    <Button
                      variant={queueReasonFilter === "inspection_failed" ? "secondary" : "ghost"}
                      size="sm"
                      className="h-7 px-2 text-xs font-medium"
                      onClick={() => setQueueReasonFilter("inspection_failed")}
                    >
                      Failed
                    </Button>
                  </div>

                  {(queueSearch || queueReasonFilter !== "all") && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setQueueSearch("");
                        setQueueReasonFilter("all");
                      }}
                      className="h-8 text-xs"
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>

            <CardContent>
              {isLoading ? (
                <div className="flex h-40 justify-center items-center">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  <p className="ml-2">Analyzing craft safety records...</p>
                </div>
              ) : (
                <>
                  <div className="rounded-md border overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/40">
                          <TableHead className="font-semibold">Rego No. / HIN</TableHead>
                          <TableHead className="font-semibold">Craft Details</TableHead>
                          <TableHead className="font-semibold">Owner & Contact</TableHead>
                          <TableHead className="font-semibold">Province / Port</TableHead>
                          <TableHead className="font-semibold">Registration Status</TableHead>
                          <TableHead className="font-semibold">Inspection Deficiency Reason</TableHead>
                          <TableHead className="text-right font-semibold min-w-[200px]">
                            Launch Inspection
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedQueue.length > 0 ? (
                          paginatedQueue.map((item) => {
                            const reg = item.registration;
                            const ownerName = getPrimaryOwnerName(reg.owners);
                            const ownerContact = getPrimaryOwnerContact(reg.owners);
                            const regoDisplay =
                              reg.scaRegoNo || reg.interimRegoNo || reg.registrationId;

                            return (
                              <TableRow
                                key={reg.registrationId}
                                className={cn(
                                  "hover:bg-muted/30 transition-colors",
                                  item.isExpired && "bg-red-50/30 dark:bg-red-950/15"
                                )}
                              >
                                {/* Rego No & Identifiers */}
                                <TableCell className="font-medium">
                                  <div className="flex items-center gap-1.5 font-mono font-bold text-sm text-foreground">
                                    <Ship className="h-4 w-4 text-primary shrink-0" />
                                    <span>{regoDisplay}</span>
                                  </div>
                                  <div className="text-xs text-muted-foreground mt-0.5">
                                    HIN: {reg.hullIdNumber || "N/A"}
                                  </div>
                                </TableCell>

                                {/* Craft Details */}
                                <TableCell>
                                  <div className="font-semibold text-sm">
                                    {reg.craftMake || "Craft Make N/A"} {reg.craftModel || ""}
                                  </div>
                                  <div className="text-xs text-muted-foreground">
                                    {reg.vesselType || "Vessel"}{" "}
                                    {reg.craftLength ? `• ${reg.craftLength}${reg.lengthUnits || "m"}` : ""}{" "}
                                    {reg.hullMaterial ? `• ${reg.hullMaterial}` : ""}
                                  </div>
                                </TableCell>

                                {/* Owner & Contact */}
                                <TableCell>
                                  <div className="font-medium text-sm flex items-center gap-1">
                                    <UserIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                    <span className="truncate max-w-[160px]">{ownerName}</span>
                                  </div>
                                  {ownerContact && (
                                    <div className="text-xs text-muted-foreground mt-0.5">
                                      {ownerContact}
                                    </div>
                                  )}
                                </TableCell>

                                {/* Location */}
                                <TableCell className="text-sm">
                                  <div className="font-medium">{getPrimaryOwnerLocation(reg.owners)}</div>
                                </TableCell>

                                {/* Registration Status */}
                                <TableCell>
                                  {item.isExpired ? (
                                    <div>
                                      <Badge variant="destructive" className="font-semibold text-xs">
                                        Expired
                                      </Badge>
                                      {reg.expiryDate && (
                                        <div className="text-[11px] text-muted-foreground mt-0.5">
                                          Exp: {formatFirebaseTimestamp(reg.expiryDate, "PP")}
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <div>
                                      <Badge
                                        variant="default"
                                        className="bg-emerald-600 hover:bg-emerald-600 font-semibold text-xs"
                                      >
                                        {reg.status || "Approved"}
                                      </Badge>
                                      {reg.expiryDate && (
                                        <div className="text-[11px] text-muted-foreground mt-0.5">
                                          Valid to: {formatFirebaseTimestamp(reg.expiryDate, "PP")}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </TableCell>

                                {/* Reason / Indicator */}
                                <TableCell>
                                  {item.reason === "inspection_failed" && (
                                    <Badge variant="destructive" className="gap-1 font-medium text-xs">
                                      <ShieldX className="h-3 w-3" /> Failed Inspection
                                    </Badge>
                                  )}
                                  {item.reason === "registration_expired" && (
                                    <Badge
                                      variant="outline"
                                      className="border-red-400 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 gap-1 font-medium text-xs"
                                    >
                                      <CalendarClock className="h-3 w-3 text-red-600" /> Expired (Renewal Due)
                                    </Badge>
                                  )}
                                  {item.reason === "no_inspection" && (
                                    <Badge
                                      variant="outline"
                                      className="border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 gap-1 font-semibold text-xs"
                                    >
                                      <ShieldAlert className="h-3 w-3 text-amber-600" /> Never Inspected
                                    </Badge>
                                  )}
                                </TableCell>

                                {/* Actions */}
                                <TableCell className="text-right whitespace-nowrap">
                                  <div className="flex items-center justify-end gap-1.5">
                                    {/* Start On-The-Spot */}
                                    {canConductInspections && (
                                      <Button
                                        asChild
                                        size="sm"
                                        className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs shadow-xs"
                                        title="Conduct inspection right now for this craft"
                                      >
                                        <Link
                                          href={`/inspections/conduct-new?registrationId=${reg.registrationId}`}
                                        >
                                          <PlayCircle className="mr-1 h-3.5 w-3.5" /> Start
                                        </Link>
                                      </Button>
                                    )}

                                    {/* Schedule New */}
                                    {canManageInspections && (
                                      <Button
                                        asChild
                                        variant="outline"
                                        size="sm"
                                        className="h-8 text-xs font-medium"
                                        title="Book/schedule an inspection appointment"
                                      >
                                        <Link
                                          href={`/inspections/new?registrationId=${reg.registrationId}`}
                                        >
                                          <CalendarDays className="mr-1 h-3.5 w-3.5" /> Schedule
                                        </Link>
                                      </Button>
                                    )}

                                    {/* View Craft details */}
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                      asChild
                                      title="View craft details in Registrations"
                                    >
                                      <Link href={`/registrations/${reg.registrationId}`}>
                                        <Eye className="h-4 w-4" />
                                      </Link>
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        ) : (
                          <TableRow>
                            <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                              {queueSearch || queueReasonFilter !== "all" ? (
                                <div>
                                  <p className="font-semibold text-foreground">
                                    No craft matched your queue filters
                                  </p>
                                  <p className="text-xs mt-1">
                                    Try clearing your search query or switching to 'All'.
                                  </p>
                                </div>
                              ) : (
                                <div className="space-y-2">
                                  <CheckCircle className="h-8 w-8 text-emerald-500 mx-auto" />
                                  <p className="font-semibold text-foreground">
                                    All Active Craft Are Inspected!
                                  </p>
                                  <p className="text-xs">
                                    Every approved craft currently has a valid safety certificate or passed inspection record.
                                  </p>
                                </div>
                              )}
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Queue Pagination */}
                  {totalQueuePages > 1 && (
                    <div className="flex items-center justify-between pt-4 text-sm text-muted-foreground">
                      <div>
                        Showing {(queuePage - 1) * queuePerPage + 1} to{" "}
                        {Math.min(queuePage * queuePerPage, filteredQueue.length)} of{" "}
                        {filteredQueue.length} craft requiring inspection
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => setQueuePage(1)}
                          disabled={queuePage === 1}
                        >
                          <ChevronsLeft className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => setQueuePage((p) => Math.max(1, p - 1))}
                          disabled={queuePage === 1}
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <span className="px-2 text-xs font-medium">
                          Page {queuePage} of {totalQueuePages}
                        </span>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => setQueuePage((p) => Math.min(totalQueuePages, p + 1))}
                          disabled={queuePage === totalQueuePages}
                        >
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => setQueuePage(totalQueuePages)}
                          disabled={queuePage === totalQueuePages}
                        >
                          <ChevronsRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
