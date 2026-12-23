export type OrgRole = "OWNER" | "ADMIN" | "TREASURER" | "VIEWER";
export type MemberStatus = "ACTIVE" | "INACTIVE" | "INVITED";
export type AccountType = "CASH" | "BANK" | "EWALLET";
export type TransactionType = "INCOME" | "EXPENSE";
export type TransactionStatus = "POSTED" | "VOIDED";
export type TransactionSource = "WEB" | "WHATSAPP" | "CSV_IMPORT";

export interface UserSummary {
  id: string;
  email: string;
  name: string;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  currency: string;
  timezone: string;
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

export interface CashTransactionItem {
  id: string;
  organizationId: string;
  accountId: string;
  categoryId: string | null;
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
  createdBy?: { id: string; name: string; email?: string } | null;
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
  name?: string;
  email?: string;
  createdAt?: string;
  user?: {
    id: string;
    email: string;
    name: string;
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
