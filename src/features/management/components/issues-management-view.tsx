"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { IssuePriorityBadge, IssueStatusBadge } from "@/components/shared/issue-badges";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  LoadingIndicator,
  Select,
  Textarea,
  type SelectOption,
} from "@/components/ui";
import {
  ISSUE_CATEGORIES,
  ISSUE_PRIORITIES,
  ISSUE_PRIORITY_META,
  ISSUE_STATUSES,
  ISSUE_STATUS_META,
} from "@/config";
import type {
  DatabaseIssuePriority,
  DatabaseIssueStatus,
  DatabaseUserRole,
} from "@/types/database";
import {
  applyIssuePriorityRecommendationAction,
  assignIssueDepartmentAction,
  detectDuplicateIssuesAction,
  getIssuePriorityRecommendationAction,
  recommendIssueDepartmentAction,
  setManualIssuePriorityAction,
  updateIssueStatusAction,
} from "../actions";
import { getSamplePortalPriorityRecommendation } from "../data/portal-sample-fixtures";
import {
  computeLiveManagementStats,
  formatManagementDate,
  formatManagementDateTime,
} from "../format";
import type {
  AssignmentQueueFilter,
  DetectDuplicateIssuesResult,
  GetIssuePriorityRecommendationResult,
  ManagementDepartmentOption,
  ManagementIssueRecord,
  ManagementIssueUpdateItem,
  ManagementLiveIssueFilters,
  RecommendIssueDepartmentResult,
} from "../types";
import { filterLiveManagementIssues } from "../validation";
import {
  REJECTION_REASON_MIN_LENGTH,
  RESOLUTION_NOTE_MIN_LENGTH,
  STATUS_UPDATE_NOTE_MAX_LENGTH,
  getAllowedNextStatuses,
  isKnownIssueStatus,
  requiresExplanationForStatus,
  validateStatusUpdateNote,
} from "../workflow";
import { ManagementErrorCard } from "./management-error-card";

const STATUS_OPTIONS: readonly SelectOption[] = [
  { value: "all", label: "All Statuses" },
  ...ISSUE_STATUSES.map((status) => ({
    value: status,
    label: ISSUE_STATUS_META[status].label,
  })),
];

const PRIORITY_OPTIONS: readonly SelectOption[] = [
  { value: "all", label: "All Priorities" },
  ...ISSUE_PRIORITIES.map((priority) => ({
    value: priority,
    label: ISSUE_PRIORITY_META[priority].label,
  })),
];

export interface IssuesManagementViewProps {
  role?: Extract<DatabaseUserRole, "admin" | "department_staff">;
  staffDepartmentName?: string | null;
  issues?: readonly ManagementIssueRecord[];
  activeDepartments?: readonly ManagementDepartmentOption[];
  allDepartments?: readonly ManagementDepartmentOption[];
  updatesByIssueId?: Readonly<Record<string, readonly ManagementIssueUpdateItem[]>>;
  updatesWarning?: string;
  loadError?: string;
  isSupabaseConfigured?: boolean;
  isSampleMode?: boolean;
  initialAssignmentFilter?: AssignmentQueueFilter;
  initialDepartmentId?: string;
}

export function IssuesManagementView({
  role = "department_staff",
  staffDepartmentName = null,
  issues = [],
  activeDepartments = [],
  allDepartments = [],
  updatesByIssueId = {},
  updatesWarning,
  loadError,
  isSupabaseConfigured = true,
  isSampleMode = false,
  initialAssignmentFilter = "all",
  initialDepartmentId = "all",
}: IssuesManagementViewProps) {
  const router = useRouter();
  const isAdmin = role === "admin";

  const [confirmedDepartmentOverrides, setConfirmedDepartmentOverrides] =
    useState<
      Record<
        string,
        {
          departmentId: string;
          departmentName: string;
          departmentCode: string;
        }
      >
    >({});

  const [confirmedStatusOverrides, setConfirmedStatusOverrides] = useState<
    Record<
      string,
      {
        status: DatabaseIssueStatus;
        resolvedAt: string | null;
        updatedAt: string;
      }
    >
  >({});

  const [confirmedTimelineAppends, setConfirmedTimelineAppends] = useState<
    Record<string, readonly ManagementIssueUpdateItem[]>
  >({});

  const [confirmedPriorityOverrides, setConfirmedPriorityOverrides] = useState<
    Record<string, DatabaseIssuePriority>
  >({});

  const [syncedIssuesProp, setSyncedIssuesProp] = useState(issues);
  if (issues !== syncedIssuesProp) {
    setSyncedIssuesProp(issues);
    setConfirmedDepartmentOverrides({});
    setConfirmedStatusOverrides({});
    setConfirmedTimelineAppends({});
    setConfirmedPriorityOverrides({});
  }

  const effectiveIssues = issues.map((issue) => {
    const confirmedDept = confirmedDepartmentOverrides[issue.id];
    const confirmedStatus = confirmedStatusOverrides[issue.id];
    const confirmedPriority = confirmedPriorityOverrides[issue.id];

    const applyDept =
      confirmedDept && issue.departmentId !== confirmedDept.departmentId;
    const applyStatus =
      confirmedStatus && issue.status !== confirmedStatus.status;
    const applyPriority =
      confirmedPriority !== undefined && issue.priority !== confirmedPriority;

    if (!applyDept && !applyStatus && !applyPriority) {
      return issue;
    }

    return {
      ...issue,
      ...(applyDept
        ? {
            departmentId: confirmedDept.departmentId,
            departmentName: confirmedDept.departmentName,
            departmentCode: confirmedDept.departmentCode,
          }
        : {}),
      ...(applyStatus
        ? {
            status: confirmedStatus.status,
            resolvedAt: confirmedStatus.resolvedAt,
            updatedAt: confirmedStatus.updatedAt,
          }
        : {}),
      ...(applyPriority ? { priority: confirmedPriority } : {}),
    };
  });

  const [filters, setFilters] = useState<ManagementLiveIssueFilters>({
    query: "",
    assignment: isAdmin ? initialAssignmentFilter : "all",
    status: "all",
    priority: "all",
    category: "all",
    departmentId: isAdmin ? initialDepartmentId : "all",
  });

  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(
    issues[0]?.id ?? null,
  );
  const [draftDepartmentSelection, setDraftDepartmentSelection] = useState<{
    issueId: string;
    departmentId: string;
  } | null>(null);
  const [assigningIssueId, setAssigningIssueId] = useState<string | null>(null);
  const [assignmentFeedback, setAssignmentFeedback] = useState<{
    issueId: string;
    kind: "success" | "error";
    message: string;
  } | null>(null);

  const [recommendationsByIssueId, setRecommendationsByIssueId] = useState<
    Record<string, RecommendIssueDepartmentResult>
  >({});
  const [recommendingIssueId, setRecommendingIssueId] = useState<string | null>(
    null,
  );
  const [duplicatesByIssueId, setDuplicatesByIssueId] = useState<
    Record<string, DetectDuplicateIssuesResult>
  >({});
  const [checkingDuplicatesIssueId, setCheckingDuplicatesIssueId] = useState<
    string | null
  >(null);

  const [priorityResultsByIssueId, setPriorityResultsByIssueId] = useState<
    Record<string, GetIssuePriorityRecommendationResult>
  >({});
  const [calculatingPriorityIssueId, setCalculatingPriorityIssueId] = useState<
    string | null
  >(null);
  const [applyingPriorityIssueId, setApplyingPriorityIssueId] = useState<
    string | null
  >(null);
  const [draftManualPriority, setDraftManualPriority] = useState<{
    issueId: string;
    priority: DatabaseIssuePriority;
  } | null>(null);
  const [priorityFeedback, setPriorityFeedback] = useState<{
    issueId: string;
    kind: "success" | "error";
    message: string;
  } | null>(null);

  const [draftStatusSelection, setDraftStatusSelection] = useState<{
    issueId: string;
    status: string;
  } | null>(null);
  const [draftStatusNotes, setDraftStatusNotes] = useState<
    Record<string, string>
  >({});
  const [updatingIssueId, setUpdatingIssueId] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{
    issueId: string;
    kind: "success" | "error";
    message: string;
  } | null>(null);

  const stats = computeLiveManagementStats(effectiveIssues);
  const filteredIssues = filterLiveManagementIssues(effectiveIssues, filters);

  const selectedIssue =
    filteredIssues.find((item) => item.id === selectedIssueId) ??
    effectiveIssues.find((item) => item.id === selectedIssueId) ??
    null;

  const selectedDepartmentChoice =
    selectedIssue && draftDepartmentSelection?.issueId === selectedIssue.id
      ? draftDepartmentSelection.departmentId
      : (selectedIssue?.departmentId ?? "");

  const allowedNextStatuses = selectedIssue
    ? getAllowedNextStatuses(selectedIssue.status, selectedIssue.departmentId)
    : [];

  const rawDraftStatus =
    selectedIssue && draftStatusSelection?.issueId === selectedIssue.id
      ? draftStatusSelection.status
      : (allowedNextStatuses[0] ?? "");

  const selectedNextStatus = allowedNextStatuses.some(
    (s) => s === rawDraftStatus,
  )
    ? rawDraftStatus
    : (allowedNextStatuses[0] ?? "");

  const selectedStatusNote = selectedIssue
    ? (draftStatusNotes[selectedIssue.id] ?? "")
    : "";

  const selectedIssueTimeline = (() => {
    if (!selectedIssue) {
      return [] as readonly ManagementIssueUpdateItem[];
    }
    const serverEntries = updatesByIssueId[selectedIssue.id] ?? [];
    const appendedEntries = confirmedTimelineAppends[selectedIssue.id] ?? [];
    const seenIds = new Set(serverEntries.map((item) => item.id));
    return [
      ...serverEntries,
      ...appendedEntries.filter((item) => !seenIds.has(item.id)),
    ];
  })();

  const knownCategories = new Set<string>(ISSUE_CATEGORIES);
  for (const issue of effectiveIssues) {
    knownCategories.add(issue.category);
  }
  const categoryOptions: readonly SelectOption[] = [
    { value: "all", label: "All Categories" },
    ...Array.from(knownCategories).map((category) => ({
      value: category,
      label: category,
    })),
  ];

  const departmentFilterOptions: readonly SelectOption[] = [
    { value: "all", label: "All Departments" },
    { value: "unassigned", label: "Unassigned Only" },
    ...allDepartments.map((dept) => ({
      value: dept.id,
      label: dept.isActive
        ? `${dept.name} (${dept.code})`
        : `${dept.name} (${dept.code}) [Inactive]`,
    })),
  ];

  let activeDepartmentSelectOptions: readonly SelectOption[] = [];
  if (activeDepartments.length > 0) {
    const base = activeDepartments.map((dept) => ({
      value: dept.id,
      label: `${dept.name} (${dept.code})`,
    }));

    if (!selectedIssue?.departmentId) {
      activeDepartmentSelectOptions = [
        { value: "", label: "Select an active department..." },
        ...base,
      ];
    } else {
      const currentIsActive = activeDepartments.some(
        (dept) => dept.id === selectedIssue.departmentId,
      );
      activeDepartmentSelectOptions =
        !currentIsActive && selectedIssue.departmentName
          ? [
              {
                value: selectedIssue.departmentId,
                label: `${selectedIssue.departmentName} (Currently assigned · inactive)`,
              },
              ...base,
            ]
          : base;
    }
  }

  const nextStatusSelectOptions: readonly SelectOption[] =
    allowedNextStatuses.map((status) => ({
      value: status,
      label: `${ISSUE_STATUS_META[status].label} — ${ISSUE_STATUS_META[status].description}`,
    }));

  const hasActiveFilters =
    filters.query.trim().length > 0 ||
    filters.assignment !== "all" ||
    filters.status !== "all" ||
    filters.priority !== "all" ||
    filters.category !== "all" ||
    filters.departmentId !== "all";

  function handleClearFilters() {
    setFilters({
      query: "",
      assignment: "all",
      status: "all",
      priority: "all",
      category: "all",
      departmentId: "all",
    });
  }

  function handleSelectIssue(issue: ManagementIssueRecord) {
    if (selectedIssue?.id === issue.id) {
      setSelectedIssueId(null);
      return;
    }
    setSelectedIssueId(issue.id);
    setDraftDepartmentSelection({
      issueId: issue.id,
      departmentId: issue.departmentId ?? "",
    });
    const nextForIssue = getAllowedNextStatuses(issue.status, issue.departmentId);
    setDraftStatusSelection({
      issueId: issue.id,
      status: nextForIssue[0] ?? "",
    });
    if (assignmentFeedback && assignmentFeedback.issueId !== issue.id) {
      setAssignmentFeedback(null);
    }
    if (statusFeedback && statusFeedback.issueId !== issue.id) {
      setStatusFeedback(null);
    }
  }

  async function handleAssignDepartment() {
    if (!isAdmin || !selectedIssue || assigningIssueId !== null) {
      return;
    }

    if (isSampleMode) {
      setAssignmentFeedback({
        issueId: selectedIssue.id,
        kind: "error",
        message: "Read-only sample mode: department assignments are disabled without an authenticated administrator session.",
      });
      return;
    }

    const targetIssueId = selectedIssue.id;
    const targetDepartmentId = selectedDepartmentChoice.trim();

    if (!targetDepartmentId) {
      setAssignmentFeedback({
        issueId: targetIssueId,
        kind: "error",
        message: "Please choose an active department before saving assignment.",
      });
      return;
    }

    setAssigningIssueId(targetIssueId);
    setAssignmentFeedback(null);

    try {
      const result = await assignIssueDepartmentAction({
        issueId: targetIssueId,
        departmentId: targetDepartmentId,
      });

      if (!result.ok) {
        setAssignmentFeedback({
          issueId: targetIssueId,
          kind: "error",
          message: result.message,
        });
        return;
      }

      setConfirmedDepartmentOverrides((prev) => ({
        ...prev,
        [result.issueId]: {
          departmentId: result.departmentId,
          departmentName: result.departmentName,
          departmentCode: result.departmentCode,
        },
      }));
      setDraftDepartmentSelection({
        issueId: result.issueId,
        departmentId: result.departmentId,
      });

      setAssignmentFeedback({
        issueId: result.issueId,
        kind: "success",
        message: result.notificationWarning
          ? `${result.message} Note: ${result.notificationWarning}`
          : result.message,
      });

      router.refresh();
    } catch {
      setAssignmentFeedback({
        issueId: targetIssueId,
        kind: "error",
        message:
          "Assignment request could not be completed. Please try again shortly.",
      });
    } finally {
      setAssigningIssueId(null);
    }
  }

  async function handleRecommendDepartment() {
    if (!isAdmin || !selectedIssue || recommendingIssueId !== null) {
      return;
    }

    if (isSampleMode) {
      setRecommendationsByIssueId((prev) => ({
        ...prev,
        [selectedIssue.id]: {
          ok: true,
          issueId: selectedIssue.id,
          recommendedDepartment: null,
          outcome: {
            status: "unavailable",
            reason: "missing_api_key",
            message:
              "Sample preview mode: live Gemini department routing is disabled without authentication. You can inspect pre-labelled sample AI tags above.",
          },
        },
      }));
      return;
    }

    const targetIssueId = selectedIssue.id;
    setRecommendingIssueId(targetIssueId);

    try {
      const result = await recommendIssueDepartmentAction({
        issueId: targetIssueId,
      });

      setRecommendationsByIssueId((prev) => ({
        ...prev,
        [targetIssueId]: result,
      }));

      // Optional non-mutating UI convenience: preselect recommended active
      // department in draft state only; admin must still click Assign/Reassign.
      if (
        result.ok &&
        result.outcome.status === "recommended" &&
        result.recommendedDepartment &&
        activeDepartments.some(
          (dept) => dept.id === result.recommendedDepartment?.id,
        ) &&
        (!draftDepartmentSelection ||
          draftDepartmentSelection.issueId !== targetIssueId ||
          draftDepartmentSelection.departmentId.length === 0)
      ) {
        setDraftDepartmentSelection({
          issueId: targetIssueId,
          departmentId: result.recommendedDepartment.id,
        });
      }
    } catch {
      setRecommendationsByIssueId((prev) => ({
        ...prev,
        [targetIssueId]: {
          ok: true,
          issueId: targetIssueId,
          outcome: {
            status: "unavailable",
            reason: "provider_error",
            message:
              "AI department recommendation is currently unavailable. Please review the complaint manually.",
          },
          recommendedDepartment: null,
        },
      }));
    } finally {
      setRecommendingIssueId(null);
    }
  }

  async function handleDetectDuplicates() {
    if (!isAdmin || !selectedIssue || checkingDuplicatesIssueId !== null) {
      return;
    }

    if (isSampleMode) {
      setDuplicatesByIssueId((prev) => ({
        ...prev,
        [selectedIssue.id]: {
          ok: true,
          issueId: selectedIssue.id,
          lookbackDays: 90,
          outcome: {
            status: "unavailable",
            reason: "missing_api_key",
            message:
              "Sample preview mode: live Gemini duplicate detection is disabled without authentication.",
          },
        },
      }));
      return;
    }

    const targetIssueId = selectedIssue.id;
    setCheckingDuplicatesIssueId(targetIssueId);

    try {
      const result = await detectDuplicateIssuesAction({
        issueId: targetIssueId,
      });

      setDuplicatesByIssueId((prev) => ({
        ...prev,
        [targetIssueId]: result,
      }));
    } catch {
      setDuplicatesByIssueId((prev) => ({
        ...prev,
        [targetIssueId]: {
          ok: true,
          issueId: targetIssueId,
          lookbackDays: 90,
          outcome: {
            status: "unavailable",
            reason: "provider_error",
            message:
              "AI duplicate detection is currently unavailable. Please review existing complaints manually.",
          },
        },
      }));
    } finally {
      setCheckingDuplicatesIssueId(null);
    }
  }

  async function handleCalculatePriority() {
    if (!isAdmin || !selectedIssue || calculatingPriorityIssueId !== null) {
      return;
    }

    if (isSampleMode) {
      const sampleRec = getSamplePortalPriorityRecommendation(selectedIssue);
      setPriorityResultsByIssueId((prev) => ({
        ...prev,
        [selectedIssue.id]: sampleRec
          ? {
              ok: true,
              issueId: selectedIssue.id,
              currentPriority: selectedIssue.priority,
              recommendation: sampleRec,
            }
          : {
              ok: false,
              reason: "inactive_status",
              message:
                "Resolved or rejected sample issues do not receive active priority recommendations.",
            },
      }));
      return;
    }

    const targetIssueId = selectedIssue.id;
    setCalculatingPriorityIssueId(targetIssueId);
    if (priorityFeedback && priorityFeedback.issueId === targetIssueId) {
      setPriorityFeedback(null);
    }

    try {
      const result = await getIssuePriorityRecommendationAction({
        issueId: targetIssueId,
      });

      setPriorityResultsByIssueId((prev) => ({
        ...prev,
        [targetIssueId]: result,
      }));
    } catch {
      setPriorityResultsByIssueId((prev) => ({
        ...prev,
        [targetIssueId]: {
          ok: false,
          reason: "database_error",
          message:
            "Priority recommendation could not be calculated. Please try again shortly.",
        },
      }));
    } finally {
      setCalculatingPriorityIssueId(null);
    }
  }

  async function handleApplyRecommendedPriority() {
    if (!isAdmin || !selectedIssue || applyingPriorityIssueId !== null) {
      return;
    }

    if (isSampleMode) {
      setPriorityFeedback({
        issueId: selectedIssue.id,
        kind: "error",
        message: "Read-only sample mode: saving priority changes requires an authenticated administrator session.",
      });
      return;
    }

    const targetIssueId = selectedIssue.id;
    setApplyingPriorityIssueId(targetIssueId);
    setPriorityFeedback(null);

    try {
      const result = await applyIssuePriorityRecommendationAction({
        issueId: targetIssueId,
      });

      if (!result.ok) {
        setPriorityFeedback({
          issueId: targetIssueId,
          kind: "error",
          message: result.message,
        });
        return;
      }

      setConfirmedPriorityOverrides((prev) => ({
        ...prev,
        [result.issueId]: result.priority,
      }));
      setDraftManualPriority({
        issueId: result.issueId,
        priority: result.priority,
      });
      if (result.recommendation) {
        const rec = result.recommendation;
        setPriorityResultsByIssueId((prev) => ({
          ...prev,
          [result.issueId]: {
            ok: true,
            issueId: result.issueId,
            currentPriority: result.priority,
            recommendation: rec,
          },
        }));
      }
      setPriorityFeedback({
        issueId: result.issueId,
        kind: "success",
        message: result.message,
      });
      router.refresh();
    } catch {
      setPriorityFeedback({
        issueId: targetIssueId,
        kind: "error",
        message:
          "Priority recommendation could not be applied. Please try again shortly.",
      });
    } finally {
      setApplyingPriorityIssueId(null);
    }
  }

  async function handleSaveManualPriorityOverride() {
    if (!isAdmin || !selectedIssue || applyingPriorityIssueId !== null) {
      return;
    }

    if (isSampleMode) {
      setPriorityFeedback({
        issueId: selectedIssue.id,
        kind: "error",
        message: "Read-only sample mode: saving manual priority overrides requires an authenticated administrator session.",
      });
      return;
    }

    const targetIssueId = selectedIssue.id;
    const chosenPriority = selectedManualPriorityChoice;
    setApplyingPriorityIssueId(targetIssueId);
    setPriorityFeedback(null);

    try {
      const result = await setManualIssuePriorityAction({
        issueId: targetIssueId,
        priority: chosenPriority,
      });

      if (!result.ok) {
        setPriorityFeedback({
          issueId: targetIssueId,
          kind: "error",
          message: result.message,
        });
        return;
      }

      setConfirmedPriorityOverrides((prev) => ({
        ...prev,
        [result.issueId]: result.priority,
      }));
      setDraftManualPriority({
        issueId: result.issueId,
        priority: result.priority,
      });
      setPriorityFeedback({
        issueId: result.issueId,
        kind: "success",
        message: result.message,
      });
      router.refresh();
    } catch {
      setPriorityFeedback({
        issueId: targetIssueId,
        kind: "error",
        message:
          "Manual priority override could not be saved. Please try again shortly.",
      });
    } finally {
      setApplyingPriorityIssueId(null);
    }
  }

  async function handleUpdateStatus() {
    if (!selectedIssue || updatingIssueId !== null) {
      return;
    }

    if (isSampleMode) {
      setStatusFeedback({
        issueId: selectedIssue.id,
        kind: "error",
        message: "Read-only sample mode: workflow status updates require an authenticated management session.",
      });
      return;
    }

    const targetIssueId = selectedIssue.id;
    const targetStatus = selectedNextStatus;

    if (!isKnownIssueStatus(targetStatus)) {
      setStatusFeedback({
        issueId: targetIssueId,
        kind: "error",
        message: "Please choose a valid workflow status.",
      });
      return;
    }

    const noteValidation = validateStatusUpdateNote(
      targetStatus,
      selectedStatusNote,
    );
    if (!noteValidation.valid) {
      setStatusFeedback({
        issueId: targetIssueId,
        kind: "error",
        message: noteValidation.error ?? "Please enter a valid explanation.",
      });
      return;
    }

    setUpdatingIssueId(targetIssueId);
    setStatusFeedback(null);

    try {
      const result = await updateIssueStatusAction({
        issueId: targetIssueId,
        targetStatus,
        note: noteValidation.normalized,
      });

      if (!result.ok) {
        setStatusFeedback({
          issueId: targetIssueId,
          kind: "error",
          message: result.message,
        });
        return;
      }

      setConfirmedStatusOverrides((prev) => ({
        ...prev,
        [result.issueId]: {
          status: result.newStatus,
          resolvedAt: result.resolvedAt,
          updatedAt: result.updatedAt,
        },
      }));

      setConfirmedTimelineAppends((prev) => ({
        ...prev,
        [result.issueId]: [
          ...(prev[result.issueId] ?? []),
          result.updateEntry,
        ],
      }));

      setDraftStatusNotes((prev) => ({
        ...prev,
        [result.issueId]: "",
      }));

      const nextFollowUp = getAllowedNextStatuses(
        result.newStatus,
        selectedIssue.departmentId,
      );
      setDraftStatusSelection({
        issueId: result.issueId,
        status: nextFollowUp[0] ?? "",
      });

      setStatusFeedback({
        issueId: result.issueId,
        kind: "success",
        message: result.notificationWarning
          ? `${result.message} Note: ${result.notificationWarning}`
          : result.message,
      });

      router.refresh();
    } catch {
      setStatusFeedback({
        issueId: targetIssueId,
        kind: "error",
        message:
          "Status update could not be completed. Please try again shortly.",
      });
    } finally {
      setUpdatingIssueId(null);
    }
  }

  const isAssigningSelected =
    selectedIssue !== null && assigningIssueId === selectedIssue.id;
  const isRecommendingSelected =
    selectedIssue !== null && recommendingIssueId === selectedIssue.id;
  const selectedRecommendationResult = selectedIssue
    ? recommendationsByIssueId[selectedIssue.id] ?? null
    : null;
  const isCheckingDuplicatesSelected =
    selectedIssue !== null && checkingDuplicatesIssueId === selectedIssue.id;
  const selectedDuplicateResult = selectedIssue
    ? duplicatesByIssueId[selectedIssue.id] ?? null
    : null;
  const isCalculatingPrioritySelected =
    selectedIssue !== null && calculatingPriorityIssueId === selectedIssue.id;
  const isApplyingPrioritySelected =
    selectedIssue !== null && applyingPriorityIssueId === selectedIssue.id;
  const selectedPriorityResult = selectedIssue
    ? priorityResultsByIssueId[selectedIssue.id] ?? null
    : null;
  const selectedManualPriorityChoice: DatabaseIssuePriority =
    selectedIssue && draftManualPriority?.issueId === selectedIssue.id
      ? draftManualPriority.priority
      : (selectedIssue?.priority ?? "medium");
  const manualPrioritySelectOptions: readonly SelectOption[] = ISSUE_PRIORITIES.map(
    (p) => ({
      value: p,
      label: ISSUE_PRIORITY_META[p].label,
    }),
  );
  const isUnchangedDepartment =
    selectedIssue !== null &&
    selectedIssue.departmentId !== null &&
    selectedDepartmentChoice === selectedIssue.departmentId;

  const isUpdatingStatusSelected =
    selectedIssue !== null && updatingIssueId === selectedIssue.id;
  const parsedTargetForUi = isKnownIssueStatus(selectedNextStatus)
    ? selectedNextStatus
    : null;
  const isExplanationRequired =
    parsedTargetForUi !== null && requiresExplanationForStatus(parsedTargetForUi);

  return (
    <div className="space-y-6">
      {isSampleMode ? (
        <div
          role="note"
          className="rounded-lg border border-info/30 bg-info-soft/75 px-4 py-3 text-caption text-foreground"
        >
          <span className="font-semibold">Sample Data Preview (Read-Only):</span>{" "}
          Exploring the Management Issues queue with sample campus tickets. Filters, ticket detail inspection, and deterministic priority calculations run locally in memory; database writes remain protected.
        </div>
      ) : null}

      {!isSupabaseConfigured ? (
        <div
          role="status"
          className="rounded-lg border border-warning/35 bg-warning-soft/60 px-4 py-3 text-caption text-foreground"
        >
          <span className="font-semibold">Supabase environment not configured:</span>{" "}
          Management issue queues, assignment, and resolution updates require{" "}
          <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
        </div>
      ) : null}

      {loadError && isSupabaseConfigured ? (
        <ManagementErrorCard
          title="Unable to load campus complaints"
          message={loadError}
        />
      ) : null}

      {/* Role Context & Queue Overview Strip */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={isAdmin ? "info" : "neutral"} dot>
                  {isAdmin
                    ? "Administrator Oversight & Triage"
                    : `Department Scope: ${staffDepartmentName ?? "Assigned Department"}`}
                </Badge>
                <Badge variant={isSampleMode ? "warning" : "neutral"}>
                  {isSampleMode
                    ? "Sample Data (Read-Only)"
                    : isSupabaseConfigured && !loadError
                      ? "Live PostgreSQL"
                      : "Unavailable"}
                </Badge>
              </div>
              <CardTitle as="h2" className="pt-1">
                {isAdmin
                  ? "Campus Issue Triage, Assignment & Resolution"
                  : `${staffDepartmentName ?? "Department"} Resolution Queue`}
              </CardTitle>
              <CardDescription>
                {isAdmin
                  ? `Showing ${filteredIssues.length} of ${effectiveIssues.length} visible campus complaints (${stats.unassigned} awaiting department assignment, ${stats.withDepartment} assigned).`
                  : `Showing ${filteredIssues.length} of ${effectiveIssues.length} complaints assigned to your department. Update ticket workflow statuses and resolution summaries below.`}
              </CardDescription>
            </div>

            {isAdmin ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={filters.assignment === "all" ? "primary" : "outline"}
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, assignment: "all" }))
                  }
                >
                  All Issues ({stats.total})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={
                    filters.assignment === "unassigned" ? "primary" : "outline"
                  }
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      assignment: "unassigned",
                      departmentId: "all",
                    }))
                  }
                >
                  Awaiting Assignment ({stats.unassigned})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={
                    filters.assignment === "assigned" ? "primary" : "outline"
                  }
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, assignment: "assigned" }))
                  }
                >
                  Assigned ({stats.withDepartment})
                </Button>
              </div>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
            <div className="sm:col-span-2 lg:col-span-4">
              <Input
                label="Search Complaints"
                placeholder="Ticket number, title, location, category..."
                value={filters.query}
                onChange={(event) =>
                  setFilters((prev) => ({ ...prev, query: event.target.value }))
                }
              />
            </div>

            <div className="lg:col-span-2">
              <Select
                label="Status"
                options={STATUS_OPTIONS}
                value={filters.status}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    status: event.target.value as "all" | DatabaseIssueStatus,
                  }))
                }
              />
            </div>

            <div className="lg:col-span-2">
              <Select
                label="Priority"
                options={PRIORITY_OPTIONS}
                value={filters.priority}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    priority: event.target.value as
                      | "all"
                      | DatabaseIssuePriority,
                  }))
                }
              />
            </div>

            <div className={isAdmin ? "lg:col-span-2" : "lg:col-span-4"}>
              <Select
                label="Category"
                options={categoryOptions}
                value={filters.category}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    category: event.target.value,
                  }))
                }
              />
            </div>

            {isAdmin ? (
              <div className="lg:col-span-2">
                <Select
                  label="Department"
                  options={departmentFilterOptions}
                  value={filters.departmentId}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      departmentId: event.target.value,
                    }))
                  }
                />
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-caption text-muted-foreground">
              {isAdmin
                ? "Select any complaint to assign its department, transition status, and post official update history."
                : "Select any ticket assigned to your department to progress workflow status and record resolution updates."}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClearFilters}
              disabled={!hasActiveFilters}
            >
              Clear Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Empty States or Issues List + Workflow Detail Panel */}
      {!isSupabaseConfigured ? (
        <EmptyState
          title="Live complaint queue unavailable"
          description="Configure Supabase environment credentials to load submitted complaints and active departments."
        />
      ) : loadError ? null : effectiveIssues.length === 0 ? (
        <EmptyState
          title={
            isAdmin
              ? "No campus complaints submitted yet"
              : "No complaints assigned to your department yet"
          }
          description={
            isAdmin
              ? "When students submit campus issues, they will appear here ready for triage, assignment, and resolution."
              : "You will see complaints here once a campus administrator assigns them to your department."
          }
        />
      ) : filteredIssues.length === 0 ? (
        <EmptyState
          title={
            filters.assignment === "unassigned" && stats.unassigned === 0
              ? "No unassigned complaints"
              : "No matching complaints"
          }
          description={
            filters.assignment === "unassigned" && stats.unassigned === 0
              ? "All submitted complaints currently have an assigned department."
              : "Try clearing your search query or adjusting status, priority, category, or department filters."
          }
          action={
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleClearFilters}
            >
              View All Issues
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          {/* Desktop Table */}
          <Card padding="none" className="hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <caption className="sr-only">
                  Campus issue queue, department assignment, and resolution workflow table
                </caption>
                <thead>
                  <tr className="border-b border-border bg-surface-muted/60 text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                    <th scope="col" className="px-4 py-3">Ticket</th>
                    <th scope="col" className="px-4 py-3">Title &amp; Location</th>
                    <th scope="col" className="px-4 py-3">Category</th>
                    <th scope="col" className="px-4 py-3">Department</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Priority</th>
                    <th scope="col" className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-small">
                  {filteredIssues.map((issue) => {
                    const isSelected = selectedIssue?.id === issue.id;
                    const isUnassigned = issue.departmentId === null;

                    return (
                      <tr
                        key={issue.id}
                        className={
                          isSelected
                            ? "bg-primary-soft/45"
                            : "hover:bg-surface-muted/40"
                        }
                      >
                        <td className="px-4 py-3 font-mono text-caption font-semibold text-foreground whitespace-nowrap">
                          {issue.ticketNumber}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-foreground">{issue.title}</p>
                          <p className="text-caption text-muted-foreground">
                            {issue.location} · Submitted {formatManagementDate(issue.createdAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                          {issue.category}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {isUnassigned ? (
                            <Badge variant="warning" dot>
                              Unassigned
                            </Badge>
                          ) : (
                            <Badge variant="neutral">
                              {issue.departmentName ?? "Assigned"}
                              {issue.departmentCode ? ` (${issue.departmentCode})` : ""}
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <IssueStatusBadge status={issue.status} />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <IssuePriorityBadge priority={issue.priority} />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            variant={
                              isSelected
                                ? "secondary"
                                : isAdmin && isUnassigned
                                  ? "primary"
                                  : "ghost"
                            }
                            size="sm"
                            aria-expanded={isSelected}
                            onClick={() => handleSelectIssue(issue)}
                          >
                            {isSelected
                              ? "Selected"
                              : isAdmin
                                ? isUnassigned
                                  ? "Assign / Manage"
                                  : "Manage Ticket"
                                : "Update Status"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Tablet & Mobile Stacked Cards */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
            {filteredIssues.map((issue) => {
              const isSelected = selectedIssue?.id === issue.id;
              const isUnassigned = issue.departmentId === null;

              return (
                <Card key={issue.id} padding="sm" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-caption font-semibold text-primary">
                      {issue.ticketNumber}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <IssueStatusBadge status={issue.status} />
                      <IssuePriorityBadge priority={issue.priority} />
                    </div>
                  </div>
                  <p className="text-small font-semibold text-foreground">
                    {issue.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {isUnassigned ? (
                      <Badge variant="warning" dot>
                        Unassigned
                      </Badge>
                    ) : (
                      <Badge variant="neutral">
                        {issue.departmentName ?? "Assigned"}
                        {issue.departmentCode ? ` (${issue.departmentCode})` : ""}
                      </Badge>
                    )}
                    <span className="text-caption text-muted-foreground">
                      {issue.category}
                    </span>
                  </div>
                  <p className="text-caption text-muted-foreground">
                    {issue.location} · {formatManagementDate(issue.createdAt)}
                  </p>
                  <Button
                    type="button"
                    variant={
                      isSelected
                        ? "secondary"
                        : isAdmin && isUnassigned
                          ? "primary"
                          : "outline"
                    }
                    size="sm"
                    aria-expanded={isSelected}
                    onClick={() => handleSelectIssue(issue)}
                    className="w-full"
                  >
                    {isSelected
                      ? "Hide Details"
                      : isAdmin
                        ? "Inspect & Manage"
                        : "Inspect & Update Status"}
                  </Button>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Issue Inspection, Assignment, Status Workflow & Update History Panel */}
      {isSupabaseConfigured && !loadError && selectedIssue ? (
        <Card
          variant="muted"
          role="region"
          aria-label={`Issue workflow details for ${selectedIssue.ticketNumber}`}
        >
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="info" className="font-mono">
                      {selectedIssue.ticketNumber}
                    </Badge>
                    <IssueStatusBadge status={selectedIssue.status} />
                    <IssuePriorityBadge priority={selectedIssue.priority} />
                    {selectedIssue.departmentId === null ? (
                      <Badge variant="warning" dot>
                        Unassigned
                      </Badge>
                    ) : (
                      <Badge variant="success" dot>
                        Assigned:{" "}
                        {selectedIssue.departmentName ?? "Assigned Department"}
                        {selectedIssue.departmentCode
                          ? ` (${selectedIssue.departmentCode})`
                          : ""}
                      </Badge>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedIssueId(null)}
                  >
                    Close Details
                  </Button>
                </div>
                <CardTitle>{selectedIssue.title}</CardTitle>
                <CardDescription>
                  Location: {selectedIssue.location} · Affected People:{" "}
                  {selectedIssue.affectedCount}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-5">
                <div className="rounded-lg border border-border bg-surface p-4">
                  <p className="text-caption font-semibold uppercase tracking-wide text-muted-foreground">
                    Complaint Description
                  </p>
                  <p className="mt-2 whitespace-pre-wrap text-small leading-relaxed text-foreground">
                    {selectedIssue.description}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-surface p-4 text-caption sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <p className="text-muted-foreground">Category</p>
                    <p className="mt-0.5 font-semibold text-foreground">
                      {selectedIssue.category}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Assigned Department</p>
                    <p className="mt-0.5 font-semibold text-foreground">
                      {selectedIssue.departmentName
                        ? selectedIssue.departmentCode
                          ? `${selectedIssue.departmentName} (${selectedIssue.departmentCode})`
                          : selectedIssue.departmentName
                        : "Unassigned — awaiting routing"}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Submitted</p>
                    <p className="mt-0.5 font-semibold text-foreground">
                      {formatManagementDateTime(selectedIssue.createdAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Last Updated</p>
                    <p className="mt-0.5 font-semibold text-foreground">
                      {formatManagementDateTime(selectedIssue.updatedAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Resolved At</p>
                    <p className="mt-0.5 font-semibold text-foreground">
                      {selectedIssue.resolvedAt
                        ? formatManagementDateTime(selectedIssue.resolvedAt)
                        : "Not yet resolved"}
                    </p>
                  </div>
                </div>

                {/* Advisory AI Classification Summary */}
                <div className="rounded-lg border border-border bg-surface p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-label font-semibold text-foreground">
                        AI Complaint Classification (Advisory Only)
                      </p>
                      <p className="text-caption text-muted-foreground">
                        Original submitted category ({selectedIssue.category}) remains authoritative unless updated by management.
                      </p>
                    </div>
                    {selectedIssue.aiClassification ? (
                      <Badge
                        variant={
                          selectedIssue.aiClassification.status === "needs_review"
                            ? "warning"
                            : "info"
                        }
                      >
                        {selectedIssue.aiClassification.status === "needs_review"
                          ? "Needs Human Review"
                          : "Classified"}
                      </Badge>
                    ) : (
                      <Badge variant="neutral">AI Unavailable</Badge>
                    )}
                  </div>

                  {selectedIssue.aiClassification ? (
                    <div className="grid grid-cols-1 gap-3 rounded-md border border-border bg-surface-muted/40 p-3 text-caption sm:grid-cols-3">
                      <div>
                        <p className="text-muted-foreground">Suggested Category</p>
                        <p className="mt-0.5 font-semibold text-foreground">
                          {selectedIssue.aiClassification.suggested_category}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Heuristic Confidence</p>
                        <p className="mt-0.5 font-semibold text-foreground">
                          {Math.round(selectedIssue.aiClassification.confidence * 100)}%{" "}
                          <span className="font-normal text-muted-foreground">
                            ({selectedIssue.aiClassification.model})
                          </span>
                        </p>
                      </div>
                      <div className="sm:col-span-3">
                        <p className="text-muted-foreground">AI Explanation</p>
                        <p className="mt-0.5 text-small text-foreground">
                          {selectedIssue.aiClassification.explanation}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-caption text-muted-foreground">
                      AI classification metadata is unavailable for this complaint. Staff and admins continue standard review using the student-submitted category.
                    </p>
                  )}
                </div>

                {/* Admin AI Department Recommendation Panel (Advisory Only) */}
                {isAdmin ? (
                  <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-label font-semibold text-foreground">
                          AI Department Recommendation
                        </p>
                        <p className="text-caption text-muted-foreground">
                          Advisory routing suggestion evaluated strictly against active campus departments. Human approval below is always required.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {selectedRecommendationResult ? (
                          selectedRecommendationResult.ok ? (
                            selectedRecommendationResult.outcome.status ===
                            "recommended" ? (
                              <Badge variant="info">Recommended</Badge>
                            ) : selectedRecommendationResult.outcome.status ===
                              "needs_review" ? (
                              <Badge variant="warning">Needs Human Review</Badge>
                            ) : (
                              <Badge variant="neutral">AI Unavailable</Badge>
                            )
                          ) : (
                            <Badge variant="neutral">AI Unavailable</Badge>
                          )
                        ) : null}

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={
                            isRecommendingSelected ||
                            activeDepartments.length === 0
                          }
                          onClick={handleRecommendDepartment}
                        >
                          {isRecommendingSelected ? (
                            <span className="inline-flex items-center gap-2">
                              <LoadingIndicator size="sm" inline />
                              <span>Analyzing...</span>
                            </span>
                          ) : selectedRecommendationResult ? (
                            "Refresh Suggestion"
                          ) : (
                            "Get AI Recommendation"
                          )}
                        </Button>
                      </div>
                    </div>

                    {selectedRecommendationResult ? (
                      !selectedRecommendationResult.ok ? (
                        <p className="text-caption text-muted-foreground">
                          {selectedRecommendationResult.message}
                        </p>
                      ) : selectedRecommendationResult.outcome.status ===
                        "unavailable" ? (
                        <p className="text-caption text-muted-foreground">
                          AI department recommendation is currently unavailable. Please review the complaint manually.
                        </p>
                      ) : selectedRecommendationResult.outcome.status ===
                        "needs_review" ? (
                        <div className="space-y-2 rounded-md border border-warning/35 bg-warning-soft/50 p-3 text-caption">
                          <p className="font-semibold text-foreground">
                            Insufficient confidence for an automatic suggestion. Please review the available departments.
                          </p>
                          <p className="text-muted-foreground">
                            {
                              selectedRecommendationResult.outcome.recommendation
                                .explanation
                            }
                          </p>
                          {selectedRecommendationResult.recommendedDepartment ? (
                            <p className="text-muted-foreground">
                              Tentative match:{" "}
                              <span className="font-medium text-foreground">
                                {
                                  selectedRecommendationResult
                                    .recommendedDepartment.name
                                }{" "}
                                (
                                {
                                  selectedRecommendationResult
                                    .recommendedDepartment.code
                                }
                                )
                              </span>{" "}
                              —{" "}
                              {Math.round(
                                selectedRecommendationResult.outcome
                                  .recommendation.confidence * 100,
                              )}
                              % heuristic score (
                              {
                                selectedRecommendationResult.outcome
                                  .recommendation.model
                              }
                              )
                            </p>
                          ) : (
                            <p className="text-muted-foreground">
                              Heuristic score:{" "}
                              {Math.round(
                                selectedRecommendationResult.outcome
                                  .recommendation.confidence * 100,
                              )}
                              % (
                              {
                                selectedRecommendationResult.outcome
                                  .recommendation.model
                              }
                              )
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 rounded-md border border-border bg-surface-muted/40 p-3 text-caption sm:grid-cols-3">
                          <div className="sm:col-span-2">
                            <p className="text-muted-foreground">
                              Recommended Department
                            </p>
                            <p className="mt-0.5 font-semibold text-foreground">
                              {selectedRecommendationResult
                                .recommendedDepartment
                                ? `${selectedRecommendationResult.recommendedDepartment.name} (${selectedRecommendationResult.recommendedDepartment.code})`
                                : "Manual review advised"}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">
                              Heuristic Confidence
                            </p>
                            <p className="mt-0.5 font-semibold text-foreground">
                              {Math.round(
                                selectedRecommendationResult.outcome
                                  .recommendation.confidence * 100,
                              )}
                              %{" "}
                              <span className="font-normal text-muted-foreground">
                                (
                                {
                                  selectedRecommendationResult.outcome
                                    .recommendation.model
                                }
                                )
                              </span>
                            </p>
                          </div>
                          <div className="sm:col-span-3">
                            <p className="text-muted-foreground">
                              Recommendation Rationale
                            </p>
                            <p className="mt-0.5 text-small text-foreground">
                              {
                                selectedRecommendationResult.outcome
                                  .recommendation.explanation
                              }
                            </p>
                          </div>
                          {selectedRecommendationResult
                            .recommendedDepartment ? (
                            <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/60">
                              <span className="text-muted-foreground">
                                Assignment requires clicking{" "}
                                {selectedIssue.departmentId === null
                                  ? "Assign Department"
                                  : "Reassign Department"}{" "}
                                below.
                              </span>
                              {selectedDepartmentChoice !==
                              selectedRecommendationResult.recommendedDepartment
                                .id ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() =>
                                    setDraftDepartmentSelection({
                                      issueId: selectedIssue.id,
                                      departmentId:
                                        selectedRecommendationResult
                                          .recommendedDepartment?.id ?? "",
                                    })
                                  }
                                >
                                  Select in Assignment Form
                                </Button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      )
                    ) : (
                      <p className="text-caption text-muted-foreground">
                        Click <span className="font-medium text-foreground">Get AI Recommendation</span> to request an on-demand department suggestion without modifying this ticket.
                      </p>
                    )}
                  </div>
                ) : null}

                {/* Admin Department Assignment Panel */}
                {isAdmin ? (
                  <div className="rounded-lg border border-border bg-surface p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-label font-semibold text-foreground">
                          {selectedIssue.departmentId === null
                            ? "Assign Responsible Department"
                            : "Reassign Responsible Department"}
                        </p>
                        <p className="text-caption text-muted-foreground">
                          Routes this complaint to an active campus department without overwriting existing workflow status.
                        </p>
                      </div>
                      <Badge
                        variant={
                          selectedIssue.departmentId === null
                            ? "warning"
                            : "info"
                        }
                      >
                        {selectedIssue.departmentId === null
                          ? "Needs Assignment"
                          : "Currently Assigned"}
                      </Badge>
                    </div>

                    {assignmentFeedback &&
                    assignmentFeedback.issueId === selectedIssue.id ? (
                      <div
                        role={
                          assignmentFeedback.kind === "error"
                            ? "alert"
                            : "status"
                        }
                        aria-live="polite"
                        className={
                          assignmentFeedback.kind === "error"
                            ? "rounded-lg border border-danger/35 bg-danger-soft/75 px-4 py-3 text-caption text-danger-foreground"
                            : "rounded-lg border border-success/35 bg-success-soft/75 px-4 py-3 text-caption text-foreground"
                        }
                      >
                        <p className="font-semibold">
                          {assignmentFeedback.kind === "error"
                            ? "Department assignment failed"
                            : "Department assignment saved"}
                        </p>
                        <p className="mt-0.5">{assignmentFeedback.message}</p>
                      </div>
                    ) : null}

                    {activeDepartments.length === 0 ? (
                      <div
                        role="status"
                        className="rounded-lg border border-warning/35 bg-warning-soft/60 px-4 py-3 text-caption text-foreground"
                      >
                        <p className="font-semibold">
                          No active departments available
                        </p>
                        <p className="mt-0.5 text-muted-foreground">
                          An active department record in{" "}
                          <code className="font-mono">public.departments</code> is
                          required before complaints can be assigned.
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                        <div className="flex-1">
                          <Select
                            id="assign-department-select"
                            label="Target Active Department"
                            options={activeDepartmentSelectOptions}
                            value={selectedDepartmentChoice}
                            disabled={isAssigningSelected}
                            onChange={(event) => {
                              setDraftDepartmentSelection({
                                issueId: selectedIssue.id,
                                departmentId: event.target.value,
                              });
                              if (assignmentFeedback) {
                                setAssignmentFeedback(null);
                              }
                            }}
                          />
                        </div>

                        <Button
                          type="button"
                          variant="primary"
                          size="md"
                          disabled={
                            isAssigningSelected ||
                            !selectedDepartmentChoice ||
                            isUnchangedDepartment ||
                            !activeDepartments.some(
                              (dept) => dept.id === selectedDepartmentChoice,
                            )
                          }
                          onClick={handleAssignDepartment}
                          className="shrink-0"
                        >
                          {isAssigningSelected ? (
                            <span className="inline-flex items-center gap-2">
                              <LoadingIndicator size="sm" inline />
                              <span>
                                {selectedIssue.departmentId === null
                                  ? "Assigning..."
                                  : "Reassigning..."}
                              </span>
                            </span>
                          ) : selectedIssue.departmentId === null ? (
                            "Assign Department"
                          ) : (
                            "Reassign Department"
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg border border-border bg-surface p-4 text-caption text-muted-foreground">
                    <p className="font-semibold text-foreground">
                      Department Staff Workflow Scope
                    </p>
                    <p className="mt-1">
                      This complaint is routed to{" "}
                      <span className="font-semibold text-foreground">
                        {selectedIssue.departmentName ??
                          staffDepartmentName ??
                          "your department"}
                      </span>
                      . You can progress ticket status and record resolution updates below; cross-department reassignment remains restricted to administrators.
                    </p>
                  </div>
                )}

                {/* Admin AI Potential Duplicate Detection Panel (Advisory Only) */}
                {isAdmin ? (
                  <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-label font-semibold text-foreground">
                          AI Potential Duplicate Detection
                        </p>
                        <p className="text-caption text-muted-foreground">
                          AI suggestions are not confirmed duplicates. Please review both complaints before making any decision.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {selectedDuplicateResult ? (
                          !selectedDuplicateResult.ok ? (
                            <Badge variant="neutral">Detection Unavailable</Badge>
                          ) : selectedDuplicateResult.outcome.status ===
                            "unavailable" ? (
                            selectedDuplicateResult.outcome.reason ===
                            "no_candidates" ? (
                              <Badge variant="neutral">
                                No Potential Duplicates Found
                              </Badge>
                            ) : (
                              <Badge variant="neutral">
                                Detection Unavailable
                              </Badge>
                            )
                          ) : selectedDuplicateResult.outcome.result.status ===
                            "no_matches" ? (
                            <Badge variant="neutral">
                              No Potential Duplicates Found
                            </Badge>
                          ) : selectedDuplicateResult.outcome.result.status ===
                            "needs_review" ? (
                            <Badge variant="warning">Needs Human Review</Badge>
                          ) : selectedDuplicateResult.outcome.result.candidates.some(
                              (c) => c.match_tier === "strong_potential_match",
                            ) ? (
                            <Badge variant="warning">Strong Potential Match</Badge>
                          ) : (
                            <Badge variant="info">Possible Match</Badge>
                          )
                        ) : null}

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isCheckingDuplicatesSelected}
                          onClick={handleDetectDuplicates}
                        >
                          {isCheckingDuplicatesSelected ? (
                            <span className="inline-flex items-center gap-2">
                              <LoadingIndicator size="sm" inline />
                              <span>Scanning Recent Tickets...</span>
                            </span>
                          ) : selectedDuplicateResult ? (
                            "Refresh Duplicates"
                          ) : (
                            "Find Potential Duplicates"
                          )}
                        </Button>
                      </div>
                    </div>

                    {selectedDuplicateResult ? (
                      !selectedDuplicateResult.ok ? (
                        <p className="text-caption text-muted-foreground">
                          {selectedDuplicateResult.message}
                        </p>
                      ) : selectedDuplicateResult.outcome.status ===
                        "unavailable" ? (
                        <p className="text-caption text-muted-foreground">
                          {selectedDuplicateResult.outcome.message}
                        </p>
                      ) : selectedDuplicateResult.outcome.result.candidates
                          .length === 0 ? (
                        <p className="text-caption text-muted-foreground">
                          No potential duplicate complaints were identified within recent campus records (last {selectedDuplicateResult.lookbackDays} days).
                        </p>
                      ) : (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-muted-foreground">
                            <span>
                              Potential matches found:{" "}
                              <span className="font-semibold text-foreground">
                                {
                                  selectedDuplicateResult.outcome.result
                                    .candidates.length
                                }
                              </span>{" "}
                              (within {selectedDuplicateResult.lookbackDays}-day bounded pool)
                            </span>
                            <span>
                              Model: {selectedDuplicateResult.outcome.result.model}
                            </span>
                          </div>

                          <div className="space-y-2.5">
                            {selectedDuplicateResult.outcome.result.candidates.map(
                              (candidate) => {
                                const tierLabel =
                                  candidate.match_tier ===
                                  "strong_potential_match"
                                    ? "Strong Potential Match"
                                    : candidate.match_tier === "possible_match"
                                      ? "Possible Match"
                                      : "Needs Human Review";
                                const reasonLabel = candidate.duplicate_reason
                                  .split("_")
                                  .join(" ");

                                return (
                                  <div
                                    key={candidate.issue_id}
                                    className="rounded-md border border-border bg-surface-muted/40 p-3 text-caption space-y-2"
                                  >
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                      <div>
                                        <p className="font-mono text-caption font-semibold text-primary">
                                          {candidate.ticket_number}
                                        </p>
                                        <p className="font-semibold text-foreground">
                                          {candidate.title}
                                        </p>
                                      </div>
                                      <Badge
                                        variant={
                                          candidate.match_tier ===
                                          "strong_potential_match"
                                            ? "warning"
                                            : candidate.match_tier ===
                                                "possible_match"
                                              ? "info"
                                              : "neutral"
                                        }
                                      >
                                        {tierLabel} ·{" "}
                                        {Math.round(candidate.confidence * 100)}% heuristic
                                      </Badge>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                                      <span>Category: {candidate.category}</span>
                                      {candidate.location ? (
                                        <span>Location: {candidate.location}</span>
                                      ) : null}
                                      <span>
                                        Status:{" "}
                                        {isKnownIssueStatus(candidate.status)
                                          ? ISSUE_STATUS_META[candidate.status]
                                              .label
                                          : candidate.status}
                                      </span>
                                      <span>
                                        Submitted:{" "}
                                        {formatManagementDateTime(
                                          candidate.created_at,
                                        )}
                                      </span>
                                      <span className="capitalize">
                                        Reason: {reasonLabel}
                                      </span>
                                    </div>

                                    <p className="text-small text-foreground">
                                      {candidate.explanation}
                                    </p>
                                  </div>
                                );
                              },
                            )}
                          </div>
                        </div>
                      )
                    ) : (
                      <p className="text-caption text-muted-foreground">
                        Click <span className="font-medium text-foreground">Find Potential Duplicates</span> to compare this complaint against bounded recent campus reports without merging or modifying records.
                      </p>
                    )}
                  </div>
                ) : null}

                {/* Admin AI-Assisted Priority Recommendation & Manual Override Panel */}
                {isAdmin ? (
                  <div className="rounded-lg border border-border bg-surface p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-label font-semibold text-foreground">
                          AI-Assisted Priority Recommendation
                        </p>
                        <p className="text-caption text-muted-foreground">
                          Generated by a deterministic rule-based engine (P = 0.35×U + 0.30×I + 0.20×A + 0.15×D), not a trained predictive model. Calculation never modifies priority automatically.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-caption text-muted-foreground">
                          Current:
                        </span>
                        <IssuePriorityBadge priority={selectedIssue.priority} />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={
                            isCalculatingPrioritySelected ||
                            isApplyingPrioritySelected
                          }
                          onClick={handleCalculatePriority}
                        >
                          {isCalculatingPrioritySelected ? (
                            <span className="inline-flex items-center gap-2">
                              <LoadingIndicator size="sm" inline />
                              <span>Scoring...</span>
                            </span>
                          ) : selectedPriorityResult ? (
                            "Recalculate Score"
                          ) : (
                            "Calculate Priority Score"
                          )}
                        </Button>
                      </div>
                    </div>

                    {priorityFeedback &&
                    priorityFeedback.issueId === selectedIssue.id ? (
                      <div
                        role={
                          priorityFeedback.kind === "error" ? "alert" : "status"
                        }
                        aria-live="polite"
                        className={
                          priorityFeedback.kind === "error"
                            ? "rounded-lg border border-danger/35 bg-danger-soft/75 px-4 py-3 text-caption text-danger-foreground"
                            : "rounded-lg border border-success/35 bg-success-soft/75 px-4 py-3 text-caption text-foreground"
                        }
                      >
                        <p className="font-semibold">
                          {priorityFeedback.kind === "error"
                            ? "Priority update failed"
                            : "Priority updated"}
                        </p>
                        <p className="mt-0.5">{priorityFeedback.message}</p>
                      </div>
                    ) : null}

                    {selectedPriorityResult ? (
                      !selectedPriorityResult.ok ? (
                        <p className="text-caption text-muted-foreground">
                          {selectedPriorityResult.message}
                        </p>
                      ) : (
                        <div className="space-y-3 rounded-md border border-border bg-surface-muted/40 p-3 text-caption">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-small font-semibold text-foreground">
                                Score: {selectedPriorityResult.recommendation.score}/100
                              </span>
                              <span className="text-muted-foreground">
                                Recommended priority:
                              </span>
                              <IssuePriorityBadge
                                priority={
                                  selectedPriorityResult.recommendation
                                    .recommendedPriority
                                }
                              />
                            </div>
                            <span className="text-muted-foreground">
                              Calculated{" "}
                              {formatManagementDateTime(
                                selectedPriorityResult.recommendation
                                  .calculatedAt,
                              )}{" "}
                              · Engine v
                              {
                                selectedPriorityResult.recommendation
                                  .engineVersion
                              }
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <div className="rounded border border-border bg-surface p-2">
                              <p className="text-muted-foreground">Urgency (35%)</p>
                              <p className="mt-0.5 font-semibold text-foreground">
                                {
                                  selectedPriorityResult.recommendation.factors
                                    .urgency
                                }
                                /100
                              </p>
                            </div>
                            <div className="rounded border border-border bg-surface p-2">
                              <p className="text-muted-foreground">Impact (30%)</p>
                              <p className="mt-0.5 font-semibold text-foreground">
                                {
                                  selectedPriorityResult.recommendation.factors
                                    .impact
                                }
                                /100
                              </p>
                            </div>
                            <div className="rounded border border-border bg-surface p-2">
                              <p className="text-muted-foreground">
                                Affected (20%)
                              </p>
                              <p className="mt-0.5 font-semibold text-foreground">
                                {
                                  selectedPriorityResult.recommendation.factors
                                    .affectedPopulation
                                }
                                /100
                              </p>
                            </div>
                            <div className="rounded border border-border bg-surface p-2">
                              <p className="text-muted-foreground">
                                Duration (15%)
                              </p>
                              <p className="mt-0.5 font-semibold text-foreground">
                                {
                                  selectedPriorityResult.recommendation.factors
                                    .duration
                                }
                                /100
                              </p>
                            </div>
                          </div>

                          <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                            {selectedPriorityResult.recommendation.explanations.map(
                              (line, idx) => (
                                <li key={idx}>{line}</li>
                              ),
                            )}
                          </ul>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
                            <span className="text-muted-foreground">
                              Server recalculates from current database values before applying.
                            </span>
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              disabled={
                                isApplyingPrioritySelected ||
                                selectedPriorityResult.recommendation
                                  .recommendedPriority === selectedIssue.priority
                              }
                              onClick={handleApplyRecommendedPriority}
                            >
                              {isApplyingPrioritySelected ? (
                                <span className="inline-flex items-center gap-2">
                                  <LoadingIndicator size="sm" inline />
                                  <span>Applying...</span>
                                </span>
                              ) : selectedPriorityResult.recommendation
                                  .recommendedPriority ===
                                selectedIssue.priority ? (
                                "Matches Current Priority"
                              ) : (
                                "Apply Recommended Priority"
                              )}
                            </Button>
                          </div>
                        </div>
                      )
                    ) : (
                      <p className="text-caption text-muted-foreground">
                        Click <span className="font-medium text-foreground">Calculate Priority Score</span> to evaluate urgency, impact, affected count, and unresolved duration without changing stored priority.
                      </p>
                    )}

                    {/* Independent Manual Priority Override */}
                    <div className="flex flex-col gap-3 border-t border-border/60 pt-3 sm:flex-row sm:items-end">
                      <div className="flex-1">
                        <Select
                          id="manual-priority-override-select"
                          label="Manual Priority Override (Administrator Authority)"
                          options={manualPrioritySelectOptions}
                          value={selectedManualPriorityChoice}
                          disabled={isApplyingPrioritySelected}
                          onChange={(event) => {
                            setDraftManualPriority({
                              issueId: selectedIssue.id,
                              priority: event.target
                                .value as DatabaseIssuePriority,
                            });
                            if (priorityFeedback) {
                              setPriorityFeedback(null);
                            }
                          }}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        disabled={
                          isApplyingPrioritySelected ||
                          selectedManualPriorityChoice ===
                            selectedIssue.priority
                        }
                        onClick={handleSaveManualPriorityOverride}
                        className="shrink-0"
                      >
                        Save Manual Priority
                      </Button>
                    </div>
                  </div>
                ) : null}

                {/* Status Transition & Resolution Workflow Panel (Admin & Scoped Staff) */}
                <div className="rounded-lg border border-border bg-surface p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-label font-semibold text-foreground">
                        Status Progression &amp; Resolution Workflow
                      </p>
                      <p className="text-caption text-muted-foreground">
                        Validated workflow transition recorded persistently in PostgreSQL{" "}
                        <code className="font-mono">public.issues</code> and{" "}
                        <code className="font-mono">public.issue_updates</code>.
                      </p>
                    </div>
                    <IssueStatusBadge status={selectedIssue.status} />
                  </div>

                  {statusFeedback && statusFeedback.issueId === selectedIssue.id ? (
                    <div
                      role={statusFeedback.kind === "error" ? "alert" : "status"}
                      aria-live="polite"
                      className={
                        statusFeedback.kind === "error"
                          ? "rounded-lg border border-danger/35 bg-danger-soft/75 px-4 py-3 text-caption text-danger-foreground"
                          : "rounded-lg border border-success/35 bg-success-soft/75 px-4 py-3 text-caption text-foreground"
                      }
                    >
                      <p className="font-semibold">
                        {statusFeedback.kind === "error"
                          ? "Status update could not complete"
                          : "Status update saved"}
                      </p>
                      <p className="mt-0.5">{statusFeedback.message}</p>
                    </div>
                  ) : null}

                  {allowedNextStatuses.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border-strong bg-surface-muted/40 px-4 py-3 text-caption text-muted-foreground">
                      This ticket is marked{" "}
                      <span className="font-semibold text-foreground">
                        {ISSUE_STATUS_META[selectedIssue.status].label}
                      </span>
                      , which is a terminal workflow state. No further transitions are permitted.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <Select
                        id="update-status-select"
                        label="Next Workflow Status"
                        options={nextStatusSelectOptions}
                        value={selectedNextStatus}
                        disabled={isUpdatingStatusSelected}
                        onChange={(event) => {
                          setDraftStatusSelection({
                            issueId: selectedIssue.id,
                            status: event.target.value,
                          });
                          if (statusFeedback) {
                            setStatusFeedback(null);
                          }
                        }}
                      />

                      <Textarea
                        id="update-status-note"
                        label={
                          parsedTargetForUi === "resolved"
                            ? "Resolution Summary (Required)"
                            : parsedTargetForUi === "rejected"
                              ? "Rejection Reason (Required)"
                              : "Coordinator Update Note (Optional)"
                        }
                        rows={3}
                        maxLength={STATUS_UPDATE_NOTE_MAX_LENGTH}
                        placeholder={
                          parsedTargetForUi === "resolved"
                            ? "Explain how the campus issue was resolved for the student and audit trail..."
                            : parsedTargetForUi === "rejected"
                              ? "Explain clearly why this complaint cannot be acted upon or is rejected..."
                              : "Add context for the student and audit log (optional for intermediate steps)..."
                        }
                        hint={
                          parsedTargetForUi === "resolved"
                            ? `Minimum ${RESOLUTION_NOTE_MIN_LENGTH} characters required when resolving.`
                            : parsedTargetForUi === "rejected"
                              ? `Minimum ${REJECTION_REASON_MIN_LENGTH} characters required when rejecting.`
                              : `Optional note stored on issue_updates (up to ${STATUS_UPDATE_NOTE_MAX_LENGTH} characters).`
                        }
                        value={selectedStatusNote}
                        disabled={isUpdatingStatusSelected}
                        onChange={(event) => {
                          const nextVal = event.target.value;
                          setDraftStatusNotes((prev) => ({
                            ...prev,
                            [selectedIssue.id]: nextVal,
                          }));
                          if (statusFeedback) {
                            setStatusFeedback(null);
                          }
                        }}
                      />

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-caption text-muted-foreground">
                          {isExplanationRequired
                            ? "A detailed explanation will be visible to the student on their ticket timeline."
                            : "Student will see this status transition cleanly on /student/my-reports."}
                        </span>

                        <Button
                          type="button"
                          variant={
                            parsedTargetForUi === "rejected"
                              ? "destructive"
                              : "primary"
                          }
                          size="md"
                          disabled={isUpdatingStatusSelected || !parsedTargetForUi}
                          onClick={handleUpdateStatus}
                        >
                          {isUpdatingStatusSelected ? (
                            <span className="inline-flex items-center gap-2">
                              <LoadingIndicator size="sm" inline />
                              <span>Updating Status...</span>
                            </span>
                          ) : parsedTargetForUi === "resolved" ? (
                            "Confirm Resolution"
                          ) : parsedTargetForUi === "rejected" ? (
                            "Confirm Rejection"
                          ) : (
                            "Update Status"
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Persistent Issue Update History Timeline */}
                <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-label font-semibold text-foreground">
                        Status &amp; Resolution Update History
                      </p>
                      <p className="text-caption text-muted-foreground">
                        Chronological audit entries recorded for this ticket.
                      </p>
                    </div>
                    <Badge variant="neutral">
                      {selectedIssueTimeline.length}{" "}
                      {selectedIssueTimeline.length === 1 ? "Entry" : "Entries"}
                    </Badge>
                  </div>

                  {updatesWarning ? (
                    <div
                      role="note"
                      className="rounded-lg border border-warning/35 bg-warning-soft/70 px-3 py-2.5 text-caption text-foreground"
                    >
                      {updatesWarning}
                    </div>
                  ) : null}

                  {selectedIssueTimeline.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border bg-surface-muted/40 px-4 py-4 text-caption text-muted-foreground">
                      No status updates posted yet for this ticket.
                    </p>
                  ) : (
                    <ol className="space-y-2.5">
                      {selectedIssueTimeline.map((entry) => (
                        <li
                          key={entry.id}
                          className="rounded-lg border border-border bg-surface-muted/35 p-3 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-caption">
                              {entry.previousStatus ? (
                                <>
                                  <IssueStatusBadge status={entry.previousStatus} />
                                  <span
                                    aria-hidden="true"
                                    className="text-muted-foreground"
                                  >
                                    &rarr;
                                  </span>
                                </>
                              ) : null}
                              {entry.newStatus ? (
                                <IssueStatusBadge status={entry.newStatus} />
                              ) : (
                                <Badge variant="neutral">Update</Badge>
                              )}
                            </div>
                            <time
                              dateTime={entry.createdAt}
                              className="text-caption text-muted-foreground"
                            >
                              {formatManagementDateTime(entry.createdAt)}
                            </time>
                          </div>

                          {entry.description ? (
                            <p className="text-small text-foreground">
                              {entry.description}
                            </p>
                          ) : null}

                          {entry.actorLabel ? (
                            <p className="text-caption text-muted-foreground">
                              Updated by {entry.actorLabel}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : null}
    </div>
  );
}
