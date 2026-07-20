export type SubmissionCheck = {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail?: string;
};

export type Submission = {
  id: string;
  componentId: string;
  version: string;
  status: "draft" | "submitted" | "reviewing" | "approved" | "published" | "rejected";
  submittedAt: string;
  checks: SubmissionCheck[];
  rejectReason?: string;
};

/** 供 v05 只读展示，非完整 v06 审核台 */
export const submissions: Submission[] = [
  {
    id: "sub-001",
    componentId: "sales.trend-chart",
    version: "1.0.2",
    status: "reviewing",
    submittedAt: "2026-07-16T14:22:00+08:00",
    checks: [
      { id: "manifest", label: "manifest 字段完整", status: "pass" },
      { id: "props-schema", label: "propsSchema 校验", status: "pass" },
      { id: "bundle-size", label: "bundle ≤ 120KB", status: "warn", detail: "118KB，接近上限" },
      { id: "security", label: "权限声明", status: "pass" },
    ],
  },
  {
    id: "sub-002",
    componentId: "sales.order-list",
    version: "1.0.1",
    status: "published",
    submittedAt: "2026-07-10T09:00:00+08:00",
    checks: [
      { id: "manifest", label: "manifest 字段完整", status: "pass" },
      { id: "props-schema", label: "propsSchema 校验", status: "pass" },
      { id: "bundle-size", label: "bundle ≤ 120KB", status: "pass" },
      { id: "security", label: "权限声明", status: "pass" },
    ],
  },
];
