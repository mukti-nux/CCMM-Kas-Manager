import bcrypt from "bcryptjs";
import {
  CashAccountType,
  MemberRole,
  MemberStatus,
  PrismaClient,
  RevisionAction,
  TransactionSource,
  TransactionStatus,
  TransactionType,
} from "@prisma/client";

const prisma = new PrismaClient();

// DEV ONLY: deterministic UUIDs keep seed 100% idempotent across reruns.
const DEV_PASSWORD = "password123";

const IDS = {
  orgPusat: "11111111-1111-4111-8111-111111111101",
  orgCabang: "22222222-2222-4222-8222-222222222202",

  userOwner: "aaaa1111-1111-4111-8111-000000000001",
  userAdmin: "aaaa1111-1111-4111-8111-000000000002",
  userTreasurer: "aaaa1111-1111-4111-8111-000000000003",
  userViewer: "aaaa1111-1111-4111-8111-000000000004",
  userCabangOwner: "bbbb2222-2222-4222-8222-000000000001",

  // CCMM Pusat accounts
  accPusatKas: "c1111111-1111-4111-8111-000000000001",
  accPusatBca: "c1111111-1111-4111-8111-000000000002",

  // CCMM Cabang Timur accounts
  accCabangKas: "c2222222-2222-4222-8222-000000000001",
  accCabangBca: "c2222222-2222-4222-8222-000000000002",

  // CCMM Pusat categories
  catPusatInIuran: "d1111111-1111-4111-8111-000000000001",
  catPusatInDonasi: "d1111111-1111-4111-8111-000000000002",
  catPusatInUsaha: "d1111111-1111-4111-8111-000000000003",
  catPusatExOps: "d1111111-1111-4111-8111-000000000011",
  catPusatExListrik: "d1111111-1111-4111-8111-000000000012",
  catPusatExKonsumsi: "d1111111-1111-4111-8111-000000000013",
  catPusatExEvent: "d1111111-1111-4111-8111-000000000014",

  // CCMM Cabang Timur categories
  catCabangInIuran: "d2222222-2222-4222-8222-000000000001",
  catCabangInSponsor: "d2222222-2222-4222-8222-000000000002",
  catCabangExOps: "d2222222-2222-4222-8222-000000000011",
  catCabangExSewa: "d2222222-2222-4222-8222-000000000012",
} as const;

function daysAgo(days: number, hour = 10): Date {
  const date = new Date();
  date.setUTCHours(hour - 7, 0, 0, 0); // approximate WIB
  date.setUTCDate(date.getUTCDate() - days);
  return date;
}

async function main() {
  const passwordHash = await bcrypt.hash(DEV_PASSWORD, 10);

  // 1. Organizations
  const orgPusat = await prisma.organization.upsert({
    where: { slug: "ccmm-pusat" },
    update: { name: "CCMM Pusat", currency: "IDR", timezone: "Asia/Jakarta" },
    create: {
      id: IDS.orgPusat,
      name: "CCMM Pusat",
      slug: "ccmm-pusat",
      currency: "IDR",
      timezone: "Asia/Jakarta",
    },
  });

  const orgCabang = await prisma.organization.upsert({
    where: { slug: "ccmm-cabang-timur" },
    update: {
      name: "CCMM Cabang Timur",
      currency: "IDR",
      timezone: "Asia/Jakarta",
    },
    create: {
      id: IDS.orgCabang,
      name: "CCMM Cabang Timur",
      slug: "ccmm-cabang-timur",
      currency: "IDR",
      timezone: "Asia/Jakarta",
    },
  });

  // 2. DEV ONLY Users (password: password123)
  const usersSpec = [
    {
      id: IDS.userOwner,
      email: "owner@ccmm.local",
      name: "Hasan (Owner Pusat)",
    },
    {
      id: IDS.userAdmin,
      email: "admin@ccmm.local",
      name: "Siti (Admin Pusat)",
    },
    {
      id: IDS.userTreasurer,
      email: "treasurer@ccmm.local",
      name: "Budi (Bendahara Pusat)",
    },
    {
      id: IDS.userViewer,
      email: "viewer@ccmm.local",
      name: "Rina (Viewer Pusat)",
    },
    {
      id: IDS.userCabangOwner,
      email: "cabang@ccmm.local",
      name: "Andi (Owner Cabang Timur)",
    },
  ];

  const userByEmail = new Map<string, string>();
  for (const u of usersSpec) {
    const record = await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, passwordHash },
      create: {
        id: u.id,
        email: u.email,
        name: u.name,
        passwordHash,
      },
    });
    userByEmail.set(u.email, record.id);
  }

  // 3. Memberships (strictly isolated between CCMM Pusat and CCMM Cabang Timur)
  const membershipsSpec = [
    {
      organizationId: orgPusat.id,
      userId: userByEmail.get("owner@ccmm.local")!,
      role: MemberRole.OWNER,
    },
    {
      organizationId: orgPusat.id,
      userId: userByEmail.get("admin@ccmm.local")!,
      role: MemberRole.ADMIN,
    },
    {
      organizationId: orgPusat.id,
      userId: userByEmail.get("treasurer@ccmm.local")!,
      role: MemberRole.TREASURER,
    },
    {
      organizationId: orgPusat.id,
      userId: userByEmail.get("viewer@ccmm.local")!,
      role: MemberRole.VIEWER,
    },
    {
      organizationId: orgCabang.id,
      userId: userByEmail.get("cabang@ccmm.local")!,
      role: MemberRole.OWNER,
    },
  ];

  for (const m of membershipsSpec) {
    await prisma.organizationMember.upsert({
      where: {
        organizationId_userId: {
          organizationId: m.organizationId,
          userId: m.userId,
        },
      },
      update: { role: m.role, status: MemberStatus.ACTIVE },
      create: {
        organizationId: m.organizationId,
        userId: m.userId,
        role: m.role,
        status: MemberStatus.ACTIVE,
      },
    });
  }

  // 4. Cash Accounts
  const openingDate = daysAgo(45, 8);
  const accountsSpec = [
    {
      id: IDS.accPusatKas,
      organizationId: orgPusat.id,
      name: "Kas Utama",
      type: CashAccountType.CASH,
      openingBalance: "2500000.00",
    },
    {
      id: IDS.accPusatBca,
      organizationId: orgPusat.id,
      name: "BCA Organisasi",
      type: CashAccountType.BANK,
      openingBalance: "15000000.00",
    },
    {
      id: IDS.accCabangKas,
      organizationId: orgCabang.id,
      name: "Kas Utama",
      type: CashAccountType.CASH,
      openingBalance: "1200000.00",
    },
    {
      id: IDS.accCabangBca,
      organizationId: orgCabang.id,
      name: "BCA Organisasi",
      type: CashAccountType.BANK,
      openingBalance: "6000000.00",
    },
  ];

  for (const acc of accountsSpec) {
    await prisma.cashAccount.upsert({
      where: {
        organizationId_id: {
          organizationId: acc.organizationId,
          id: acc.id,
        },
      },
      update: {
        name: acc.name,
        type: acc.type,
        openingBalance: acc.openingBalance,
        isActive: true,
      },
      create: {
        id: acc.id,
        organizationId: acc.organizationId,
        name: acc.name,
        type: acc.type,
        openingBalance: acc.openingBalance,
        openingDate,
        isActive: true,
      },
    });
  }

  // 5. Categories
  const categoriesSpec = [
    // Pusat
    {
      id: IDS.catPusatInIuran,
      organizationId: orgPusat.id,
      name: "Iuran Anggota",
      type: TransactionType.INCOME,
    },
    {
      id: IDS.catPusatInDonasi,
      organizationId: orgPusat.id,
      name: "Donasi & Infaq",
      type: TransactionType.INCOME,
    },
    {
      id: IDS.catPusatInUsaha,
      organizationId: orgPusat.id,
      name: "Hasil Usaha / Merchandise",
      type: TransactionType.INCOME,
    },
    {
      id: IDS.catPusatExOps,
      organizationId: orgPusat.id,
      name: "Operasional Kantor",
      type: TransactionType.EXPENSE,
    },
    {
      id: IDS.catPusatExListrik,
      organizationId: orgPusat.id,
      name: "Listrik & Internet",
      type: TransactionType.EXPENSE,
    },
    {
      id: IDS.catPusatExKonsumsi,
      organizationId: orgPusat.id,
      name: "Konsumsi Rapat",
      type: TransactionType.EXPENSE,
    },
    {
      id: IDS.catPusatExEvent,
      organizationId: orgPusat.id,
      name: "Kegiatan & Event",
      type: TransactionType.EXPENSE,
    },
    // Cabang Timur
    {
      id: IDS.catCabangInIuran,
      organizationId: orgCabang.id,
      name: "Iuran Anggota",
      type: TransactionType.INCOME,
    },
    {
      id: IDS.catCabangInSponsor,
      organizationId: orgCabang.id,
      name: "Sponsor Kegiatan",
      type: TransactionType.INCOME,
    },
    {
      id: IDS.catCabangExOps,
      organizationId: orgCabang.id,
      name: "Operasional Cabang",
      type: TransactionType.EXPENSE,
    },
    {
      id: IDS.catCabangExSewa,
      organizationId: orgCabang.id,
      name: "Sewa Sekretariat",
      type: TransactionType.EXPENSE,
    },
  ];

  for (const cat of categoriesSpec) {
    await prisma.category.upsert({
      where: {
        organizationId_id: {
          organizationId: cat.organizationId,
          id: cat.id,
        },
      },
      update: { name: cat.name, type: cat.type, isActive: true },
      create: {
        id: cat.id,
        organizationId: cat.organizationId,
        name: cat.name,
        type: cat.type,
        isActive: true,
      },
    });
  }

  // 6. Realistic Transactions across the last 7-30 days
  const pusatOwnerId = userByEmail.get("owner@ccmm.local")!;
  const pusatTreasurerId = userByEmail.get("treasurer@ccmm.local")!;
  const cabangOwnerId = userByEmail.get("cabang@ccmm.local")!;

  const transactionsSpec = [
    // CCMM Pusat
    {
      id: "e1111111-1111-4111-8111-000000000001",
      organizationId: orgPusat.id,
      accountId: IDS.accPusatBca,
      categoryId: IDS.catPusatInIuran,
      type: TransactionType.INCOME,
      amount: "4500000.00",
      description: "Iuran anggota periode awal bulan",
      occurredAt: daysAgo(28, 9),
      status: TransactionStatus.POSTED,
      createdByUserId: pusatTreasurerId,
    },
    {
      id: "e1111111-1111-4111-8111-000000000002",
      organizationId: orgPusat.id,
      accountId: IDS.accPusatBca,
      categoryId: IDS.catPusatExListrik,
      type: TransactionType.EXPENSE,
      amount: "850000.00",
      description: "Tagihan listrik dan internet sekretariat",
      occurredAt: daysAgo(24, 14),
      status: TransactionStatus.POSTED,
      createdByUserId: pusatTreasurerId,
    },
    {
      id: "e1111111-1111-4111-8111-000000000003",
      organizationId: orgPusat.id,
      accountId: IDS.accPusatKas,
      categoryId: IDS.catPusatExKonsumsi,
      type: TransactionType.EXPENSE,
      amount: "325000.00",
      description: "Konsumsi rapat koordinasi bulanan",
      occurredAt: daysAgo(19, 11),
      status: TransactionStatus.POSTED,
      createdByUserId: pusatTreasurerId,
    },
    {
      id: "e1111111-1111-4111-8111-000000000004",
      organizationId: orgPusat.id,
      accountId: IDS.accPusatBca,
      categoryId: IDS.catPusatInDonasi,
      type: TransactionType.INCOME,
      amount: "2000000.00",
      description: "Donasi pembinaan komunitas",
      occurredAt: daysAgo(15, 16),
      status: TransactionStatus.POSTED,
      createdByUserId: pusatOwnerId,
    },
    {
      id: "e1111111-1111-4111-8111-000000000005",
      organizationId: orgPusat.id,
      accountId: IDS.accPusatKas,
      categoryId: IDS.catPusatExOps,
      type: TransactionType.EXPENSE,
      amount: "450000.00",
      description: "Pembelian ATK dan perlengkapan cetak",
      occurredAt: daysAgo(11, 13),
      status: TransactionStatus.POSTED,
      createdByUserId: pusatTreasurerId,
    },
    {
      id: "e1111111-1111-4111-8111-000000000006",
      organizationId: orgPusat.id,
      accountId: IDS.accPusatBca,
      categoryId: IDS.catPusatExEvent,
      type: TransactionType.EXPENSE,
      amount: "1750000.00",
      description: "DP venue workshop teknologi",
      occurredAt: daysAgo(7, 10),
      status: TransactionStatus.POSTED,
      createdByUserId: pusatTreasurerId,
    },
    {
      id: "e1111111-1111-4111-8111-000000000007",
      organizationId: orgPusat.id,
      accountId: IDS.accPusatKas,
      categoryId: IDS.catPusatInUsaha,
      type: TransactionType.INCOME,
      amount: "1250000.00",
      description: "Penjualan merchandise kaos CCMM",
      occurredAt: daysAgo(4, 15),
      status: TransactionStatus.POSTED,
      createdByUserId: pusatTreasurerId,
    },
    {
      id: "e1111111-1111-4111-8111-000000000008",
      organizationId: orgPusat.id,
      accountId: IDS.accPusatKas,
      categoryId: IDS.catPusatExKonsumsi,
      type: TransactionType.EXPENSE,
      amount: "180000.00",
      description: "Snack rapat evaluasi teknis",
      occurredAt: daysAgo(1, 17),
      status: TransactionStatus.POSTED,
      createdByUserId: pusatTreasurerId,
    },
    {
      id: "e1111111-1111-4111-8111-000000000009",
      organizationId: orgPusat.id,
      accountId: IDS.accPusatBca,
      categoryId: IDS.catPusatExOps,
      type: TransactionType.EXPENSE,
      amount: "500000.00",
      description: "Input ganda pembelian perlengkapan (dibatalkan)",
      occurredAt: daysAgo(10, 12),
      status: TransactionStatus.VOIDED,
      createdByUserId: pusatTreasurerId,
      voidedAt: daysAgo(10, 13),
      voidReason: "Duplikat pencatatan dengan transaksi sebelumnya",
      voidedByUserId: pusatOwnerId,
    },

    // CCMM Cabang Timur (separate tenant data)
    {
      id: "e2222222-2222-4222-8222-000000000001",
      organizationId: orgCabang.id,
      accountId: IDS.accCabangBca,
      categoryId: IDS.catCabangInIuran,
      type: TransactionType.INCOME,
      amount: "2200000.00",
      description: "Iuran anggota Cabang Timur",
      occurredAt: daysAgo(21, 9),
      status: TransactionStatus.POSTED,
      createdByUserId: cabangOwnerId,
    },
    {
      id: "e2222222-2222-4222-8222-000000000002",
      organizationId: orgCabang.id,
      accountId: IDS.accCabangBca,
      categoryId: IDS.catCabangExSewa,
      type: TransactionType.EXPENSE,
      amount: "1500000.00",
      description: "Sewa ruang rapat Cabang Timur",
      occurredAt: daysAgo(14, 10),
      status: TransactionStatus.POSTED,
      createdByUserId: cabangOwnerId,
    },
    {
      id: "e2222222-2222-4222-8222-000000000003",
      organizationId: orgCabang.id,
      accountId: IDS.accCabangKas,
      categoryId: IDS.catCabangInSponsor,
      type: TransactionType.INCOME,
      amount: "3000000.00",
      description: "Sponsor acara komunitas timur",
      occurredAt: daysAgo(6, 14),
      status: TransactionStatus.POSTED,
      createdByUserId: cabangOwnerId,
    },
    {
      id: "e2222222-2222-4222-8222-000000000004",
      organizationId: orgCabang.id,
      accountId: IDS.accCabangKas,
      categoryId: IDS.catCabangExOps,
      type: TransactionType.EXPENSE,
      amount: "375000.00",
      description: "Operasional dan transportasi lapangan",
      occurredAt: daysAgo(2, 16),
      status: TransactionStatus.POSTED,
      createdByUserId: cabangOwnerId,
    },
  ];

  for (const tx of transactionsSpec) {
    const existing = await prisma.cashTransaction.findUnique({
      where: { id: tx.id },
      select: { id: true },
    });
    if (!existing) {
      await prisma.cashTransaction.create({
        data: {
          id: tx.id,
          organizationId: tx.organizationId,
          accountId: tx.accountId,
          categoryId: tx.categoryId,
          type: tx.type,
          amount: tx.amount,
          description: tx.description,
          occurredAt: tx.occurredAt,
          status: tx.status,
          source: TransactionSource.WEB,
          createdByUserId: tx.createdByUserId,
          voidedAt: tx.voidedAt ?? null,
          voidReason: tx.voidReason ?? null,
          voidedByUserId: tx.voidedByUserId ?? null,
        },
      });

      await prisma.transactionRevision.create({
        data: {
          organizationId: tx.organizationId,
          transactionId: tx.id,
          action: RevisionAction.CREATED,
          actorUserId: tx.createdByUserId,
          reason: "Seed initial transaction (DEV ONLY)",
          afterJson: {
            type: tx.type,
            amount: tx.amount,
            description: tx.description,
            status: TransactionStatus.POSTED,
          },
        },
      });
    }
  }

  console.log("Seed completed successfully:");
  console.log("- Organizations: CCMM Pusat (ccmm-pusat), CCMM Cabang Timur (ccmm-cabang-timur)");
  console.log("- DEV ONLY password for all seeded users:", DEV_PASSWORD);
  console.log("  * owner@ccmm.local (OWNER - CCMM Pusat)");
  console.log("  * admin@ccmm.local (ADMIN - CCMM Pusat)");
  console.log("  * treasurer@ccmm.local (TREASURER - CCMM Pusat)");
  console.log("  * viewer@ccmm.local (VIEWER - CCMM Pusat)");
  console.log("  * cabang@ccmm.local (OWNER - CCMM Cabang Timur)");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
