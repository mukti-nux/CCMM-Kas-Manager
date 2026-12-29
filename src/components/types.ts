export type OrgRole = "OWNER" | "ADMIN" | "TREASURER" | "VIEWER";
export type MemberStatus = "ACTIVE" | "INACTIVE" | "INVITED";
export type AccountType = "CASH" | "BANK" | "EWALLET";
export type TransactionType = "INCOME" | "EXPENSE";
export type TransactionStatus = "POSTED" | "VOIDED";
export type TransactionSource = "WEB" | "WHATSAPP" | "CSV_IMPORT";
export type EventStatus = "ACTIVE" | "COMPLETED" | "ARCHIVED";
export type AttachmentKind = "RECEIPT" | "ITEM";
export type PublicReportScope = "EVENT" | "DATE_RANGE";

export interface UserSummary {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  jobTitle?: string | null;
  bio?: string | null;
  avatarStorageKey?: string | null;
  avatarFileName?: string | null;
  avatarVersion?: string | null;
  avatarUrl?: string | null;
  hasAvatar?: boolean;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  currency: string;
  timezone: string;
  logoStorageKey?: string | null;
  faviconStorageKey?: string | null;
  logoFileName?: string | null;
  faviconFileName?: string | null;
  logoVersion?: string | null;
  faviconVersion?: string | null;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  hasLogo?: boolean;
  hasFavicon?: boolean;
  role?: OrgRole;
  status?: MemberStatus;
}

export interface MembershipItem {
  id: string;
  organizationId: string;
  role: OrgRole;
  status: MemberStatus;
  organization: OrganizationSummary;
}

export interface MeData {
  user: UserSummary;
  memberships: MembershipItem[];
}

export interface DevAccount {
  id?: string;
  email: string;
  name: string;
  role?: OrgRole;
  organizationName?: string;
  organizationSlug?: string;
  description?: string;
  memberships?: Array<{
    role: OrgRole;
    organizationId: string;
    organizationName: string;
    organizationSlug: string;
  }>;
}

export interface CashAccountItem {
  id: string;
  organizationId: string;
  name: string;
  type: AccountType;
  openingBalance: string;
  openingDate: string;
  isActive: boolean;
  currentBalance?: string;
  balance?: string;
  currency?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CategoryItem {
  id: string;
  organizationId: string;
  name: string;
  type: TransactionType;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface TransactionRevisionItem {
  id: string;
  action: "CREATED" | "METADATA_UPDATED" | "VOIDED" | "REVERSED";
  actorUserId: string;
  actor?: { id: string; name: string; email: string } | null;
  reason?: string | null;
  beforeJson?: Record<string, unknown> | null;
  afterJson?: Record<string, unknown> | null;
  createdAt: string;
}

export interface TransactionAttachmentItem {
  id: string;
  transactionId: string;
  kind: AttachmentKind;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url?: string;
  createdAt: string;
}

export interface EventItem {
  id: string;
  organizationId: string;
  name: string;
  description?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  budget?: string | null;
  status: EventStatus;
  totalExpense?: string;
  totalIncome?: string;
  remainingBudget?: string | null;
  transactionCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface EventDetail extends EventItem {
  summary?: {
    totalExpense: string;
    totalIncome: string;
    netCashflow?: string;
    budget?: string | null;
    remainingBudget?: string | null;
    transactionCount: number;
  };
  transactions?: CashTransactionItem[];
}

export interface PublicReportLinkItem {
  id: string;
  organizationId: string;
  title: string;
  codeDisplay: string;
  scope: PublicReportScope;
  eventId?: string | null;
  event?: { id: string; name: string } | null;
  fromDate?: string | null;
  toDate?: string | null;
  isActive: boolean;
  expiresAt?: string | null;
  revokedAt?: string | null;
  createdAt: string;
}

export interface PublicShareReportData {
  link: {
    id: string;
    title: string;
    codeDisplay: string;
    scope: PublicReportScope;
    fromDate?: string | null;
    toDate?: string | null;
    expiresAt?: string | null;
  };
  organization: {
    name: string;
    slug: string;
    currency: string;
    timezone: string;
    logoUrl?: string | null;
    hasLogo?: boolean;
  };
  event?: {
    id: string;
    name: string;
    description?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    budget?: string | null;
    status: EventStatus;
  } | null;
  summary: {
    totalExpense: string;
    totalIncome?: string;
    budget?: string | null;
    remainingBudget?: string | null;
    transactionCount: number;
    currency: string;
  };
  items: Array<{
    id: string;
    occurredAt: string;
    type: TransactionType;
    amount: string;
    description: string;
    quantity?: string | null;
    unit?: string | null;
    accountName?: string | null;
    categoryName?: string | null;
    attachments?: TransactionAttachmentItem[];
  }>;
  attachments?: TransactionAttachmentItem[];
}

export interface CashTransactionItem {
  id: string;
  organizationId: string;
  accountId: string;
  categoryId: string | null;
  eventId?: string | null;
  quantity?: string | null;
  unit?: string | null;
  type: TransactionType;
  amount: string;
  description: string;
  occurredAt: string;
  status: TransactionStatus;
  source: TransactionSource;
  createdByUserId: string;
  voidedAt?: string | null;
  voidReason?: string | null;
  voidedByUserId?: string | null;
  reversalOfTransactionId?: string | null;
  reversedByTransaction?: { id: string; occurredAt?: string; amount?: string } | null;
  reversalOfTransaction?: { id: string; description?: string; amount?: string } | null;
  account?: { id: string; name: string; type?: AccountType } | null;
  category?: { id: string; name: string; type?: TransactionType } | null;
  event?: { id: string; name: string; status?: EventStatus } | null;
  attachments?: TransactionAttachmentItem[];
  createdBy?: { id: string; name: string; email?: string; hasAvatar?: boolean } | null;
  revisions?: TransactionRevisionItem[];
  createdAt?: string;
  updatedAt?: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface TransactionListData {
  items: CashTransactionItem[];
  pagination?: PaginationMeta;
  total?: number;
  page?: number;
  limit?: number;
  totalPages?: number;
}

export interface DashboardData {
  organization?: {
    id: string;
    name: string;
    currency: string;
    timezone: string;
  };
  selectedAccountId?: string | null;
  currency?: string;
  timezone?: string;
  totalBalance: string;
  periodSummary?: {
    period?: { from: string; to: string; timezone: string };
    openingBalance: string;
    totalIncome: string;
    totalExpense: string;
    netCashflow: string;
    closingBalance: string;
    currency: string;
  };
  monthlyIncome?: string;
  monthlyExpense?: string;
  netCashflow?: string;
  accounts: Array<{
    id: string;
    name: string;
    type: AccountType;
    currentBalance?: string;
    balance?: string;
    isActive?: boolean;
  }>;
  cashflow: Array<{
    label: string;
    date?: string;
    income: string;
    expense: string;
    net?: string;
  }>;
  expenseByCategory: Array<{
    categoryId: string | null;
    name?: string;
    categoryName?: string;
    amount: string;
    count?: number;
    percentage?: number | string;
  }>;
  recentTransactions: CashTransactionItem[];
}

export interface ReportSummaryData {
  period: {
    from: string;
    to: string;
    timezone: string;
  };
  openingBalance: string;
  totalIncome: string;
  totalExpense: string;
  closingBalance: string;
  netCashflow?: string;
  currency: string;
}

export interface ReportSeriesItem {
  period?: string;
  date?: string;
  month?: string;
  label?: string;
  income: string;
  expense: string;
  net?: string;
  count?: number;
}

export interface ReportCategoryItem {
  categoryId: string | null;
  name?: string;
  categoryName?: string;
  type?: TransactionType;
  total?: string;
  amount?: string;
  count?: number;
  percentage?: number | string;
}

export interface MemberItem {
  id: string;
  userId: string;
  organizationId?: string;
  role: OrgRole;
  status: MemberStatus;
  displayTitle?: string | null;
  division?: string | null;
  name?: string;
  email?: string;
  hasAvatar?: boolean;
  avatarUrl?: string | null;
  createdAt?: string;
  user?: {
    id: string;
    email: string;
    name: string;
    jobTitle?: string | null;
    phone?: string | null;
    hasAvatar?: boolean;
  };
}

export interface AuditLogItem {
  id: string;
  organizationId: string;
  actorType: "USER" | "SYSTEM";
  actorUserId?: string | null;
  actor?: { id: string; name: string; email: string } | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown> | null;
  requestId?: string | null;
  createdAt: string;
}

export interface AuditLogListData {
  items: AuditLogItem[];
  pagination?: PaginationMeta;
  total?: number;
  page?: number;
  limit?: number;
  totalPages?: number;
}

export interface OrganizationSettingsData {
  organization: OrganizationSummary;
  settings?: Record<string, unknown>;
}
