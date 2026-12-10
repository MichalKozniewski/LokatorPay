import { test, expect } from '@playwright/test';

const mockApartmentState = {
  apartment: {
    id: 'apt-1',
    name: 'Mieszkanie Centrum',
    address: 'ul. Słoneczna 12/4',
  },
  role: 'admin',
  members: [
    {
      userId: 'user-1',
      name: 'Anna Nowak',
      email: 'anna@test.pl',
      role: 'admin',
      joinedAt: '2026-01-01T10:00:00Z',
    },
    {
      userId: 'user-2',
      name: 'Jan Kowalski',
      email: 'jan@test.pl',
      role: 'tenant',
      joinedAt: '2026-01-02T10:00:00Z',
    },
  ],
  rooms: [
    { id: 'room-1', apartmentId: 'apt-1', name: 'Pokój 1', area: 18.5, tenantId: 'user-1' },
    { id: 'room-2', apartmentId: 'apt-1', name: 'Pokój 2', area: 14.0, tenantId: 'user-2' },
  ],
  totalArea: 32.5,
  invites: [],
  rent: {
    settings: { rentAmount: 3250, billingStartDay: 1 },
    currentPeriod: {
      startsOn: '2026-12-01',
      endsOn: '2026-12-31',
      rentAmount: 3250,
      allocations: [
        {
          tenantId: 'user-1',
          tenantName: 'Anna Nowak',
          tenantEmail: 'anna@test.pl',
          roomId: 'room-1',
          roomName: 'Pokój 1',
          area: 18.5,
          sharePercent: 56.92,
          amount: 1850,
          isPaid: true,
        },
        {
          tenantId: 'user-2',
          tenantName: 'Jan Kowalski',
          tenantEmail: 'jan@test.pl',
          roomId: 'room-2',
          roomName: 'Pokój 2',
          area: 14.0,
          sharePercent: 43.08,
          amount: 1400,
          isPaid: false,
        },
      ],
      excludedTenants: [],
    },
    unassignedRoomCount: 0,
  },
  expenses: [
    {
      id: 'exp-1',
      description: 'Zakupy spożywcze i chemia',
      amount: 120.5,
      payerId: 'user-1',
      payerName: 'Anna Nowak',
      payerEmail: 'anna@test.pl',
      createdAt: '2026-12-05T14:30:00Z',
      participants: [
        { userId: 'user-1', name: 'Anna Nowak', email: 'anna@test.pl', amountOwed: 60.25 },
        { userId: 'user-2', name: 'Jan Kowalski', email: 'jan@test.pl', amountOwed: 60.25 },
      ],
    },
  ],
  balances: [
    { userId: 'user-1', name: 'Anna Nowak', email: 'anna@test.pl', balance: 1460.25 },
    { userId: 'user-2', name: 'Jan Kowalski', email: 'jan@test.pl', balance: -1460.25 },
  ],
  suggestedTransfers: [
    {
      fromUserId: 'user-2',
      fromName: 'Jan Kowalski',
      toUserId: 'user-1',
      toName: 'Anna Nowak',
      amount: 1460.25,
    },
  ],
  completedTransfers: [],
};

const mockHistoryPayload = {
  events: [
    {
      id: 'expense:exp-1',
      type: 'expense',
      createdAt: '2026-12-05T14:30:00Z',
      title: 'Zakupy spożywcze i chemia',
      amount: 120.5,
      actorName: 'Anna Nowak',
      details: [
        { name: 'Anna Nowak', amount: 60.25 },
        { name: 'Jan Kowalski', amount: 60.25 },
      ],
      myImpact: 60.25,
      affectsBalance: true,
    },
    {
      id: 'meter:m-1',
      type: 'meter_reading',
      createdAt: '2026-12-04T09:15:00Z',
      title: 'Licznik prądu',
      amount: 4521.4,
      unit: 'kWh',
      actorName: 'Jan Kowalski',
      details: [],
      myImpact: null,
      affectsBalance: false,
    },
  ],
  limit: 100,
  offset: 0,
  hasMore: false,
};

async function assertNoHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return doc.scrollWidth - doc.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe('NFR-06 & NFR-08: Responsywność i zgodność między przeglądarkami', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/auth/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'user-1', name: 'Anna Nowak', email: 'anna@test.pl' }),
      })
    );

    await page.route('**/api/apartments', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 'apt-1', name: 'Mieszkanie Centrum', address: 'ul. Słoneczna 12/4', role: 'admin' },
        ]),
      })
    );

    await page.route('**/api/apartments/apt-1', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockApartmentState),
      })
    );

    await page.route('**/api/apartments/apt-1/history*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mockHistoryPayload),
      })
    );

    await page.addInitScript(() => {
      window.localStorage.setItem('lokatorpay_token', 'fake-jwt-token');
      window.localStorage.setItem('token', 'fake-jwt-token');
    });
  });

  test('renderuje główne widoki bez poziomego przewijania na desktopie i mobile', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Sprawdzenie widoku startowego / pulpitu
    await assertNoHorizontalOverflow(page);

    // Weryfikacja, że treść aplikacji jest widoczna
    await expect(page.locator('body')).toContainText(/LokatorPay|Mieszkanie Centrum|Zaloguj/i);

    // Przejście przez dostępne przyciski nawigacji i sprawdzenie braku poziomego scrolla na każdym widoku
    const navButtons = page.locator('nav button, [role="tablist"] button');
    const count = await navButtons.count();

    for (let i = 0; i < count; i++) {
      const btn = navButtons.nth(i);
      if (await btn.isVisible()) {
        await btn.click();
        await page.waitForTimeout(150);
        await assertNoHorizontalOverflow(page);
      }
    }
  });
}); 