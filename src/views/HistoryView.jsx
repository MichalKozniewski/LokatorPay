import React, { useEffect, useState } from 'react';
import { Button, Card, Input } from '../components/ui';

const PAGE_SIZE = 50;

const EVENT_LABELS = {
  expense: 'Wydatek',
  rent_due: 'Naliczony czynsz',
  rent_paid: 'Opłacony czynsz',
  transfer: 'Rozliczenie',
  meter_reading: 'Odczyt licznika',
};

function formatDate(value) {
  return new Date(value).toLocaleString('pl-PL', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatAmount(value) {
  return Number(value).toLocaleString('pl-PL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
function renderImpact(item) {
  if (item.type === 'meter_reading') {
    return <span className="text-slate-600">Odczyt informacyjny, nie wpływa na saldo</span>;
  }
  if (!item.affectsBalance) {
    return <span className="text-slate-600">Poprzedni okres, nie wpływa na bieżące saldo</span>;
  }
  const value = Number(item.myImpact || 0);
  if (value === 0) {
    return <span className="text-slate-600">Twoje saldo: bez zmian</span>;
  }
  return (
    <span className={value > 0 ? 'text-emerald-800' : 'text-rose-800'}>
      Twoje saldo: {value > 0 ? '+' : ''}{formatAmount(value)} zł
    </span>
  );
}
function formatReading(value) {
  return Number(value).toLocaleString('pl-PL', {
    maximumFractionDigits: 3,
  });
}

export function HistoryView({ store }) {
  const apartmentId = store.scopedData.apartment?.id;
  const [events, setEvents] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [meterName, setMeterName] = useState('');
  const [meterType, setMeterType] = useState('electricity');
  const [meterValue, setMeterValue] = useState('');
  const [readingSaving, setReadingSaving] = useState(false);
  const [readingError, setReadingError] = useState('');

  const fetchFirstPage = async (targetApartmentId = apartmentId) => {
    if (!targetApartmentId) return;
    setLoading(true);
    setError('');
    try {
      const page = await store.loadApartmentHistory({
        apartmentId: targetApartmentId,
        limit: PAGE_SIZE,
        offset: 0,
      });
      setEvents(page.events);
      setHasMore(page.hasMore);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (!apartmentId) return undefined;
    setEvents([]);
    setLoading(true);
    setError('');
    store.loadApartmentHistory({
      apartmentId,
      limit: PAGE_SIZE,
      offset: 0,
    }).then((page) => {
      if (!cancelled) {
        setEvents(page.events);
        setHasMore(page.hasMore);
      }
    }).catch((err) => {
      if (!cancelled) setError(err.message);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [
    apartmentId,
    store.loadApartmentHistory,
    store.scopedData.expenses,
    store.scopedData.completedTransfers,
    store.scopedData.rent,
  ]);

  const handleAddReading = async (event) => {
    event.preventDefault();
    setReadingError('');
    setReadingSaving(true);
    try {
      await store.addMeterReading({ meterName, meterType, value: meterValue });
      setMeterName('');
      setMeterValue('');
      await fetchFirstPage();
    } catch (err) {
      setReadingError(err.message);
    } finally {
      setReadingSaving(false);
    }
  };

  const handleLoadMore = async () => {
    setLoadingMore(true);
    setError('');
    try {
      const page = await store.loadApartmentHistory({
        apartmentId,
        limit: PAGE_SIZE,
        offset: events.length,
      });
      setEvents((current) => [...current, ...page.events]);
      setHasMore(page.hasMore);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <Card>
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Historia lokalu</h2>
          <p className="mt-1 text-sm text-slate-700">
            Chronologiczny rejestr wydatków, naliczeń czynszu, opłat, przelewów i odczytów.
            Odczyty liczników są zapisywane informacyjnie i nie zmieniają salda.
          </p>
        </div>

        <form
          onSubmit={handleAddReading}
          className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
        >
          <Input
            id="history-meter-name"
            label="Nazwa licznika"
            placeholder="np. Prąd – lokal"
            value={meterName}
            onChange={(event) => setMeterName(event.target.value)}
            maxLength="120"
            required
          />
          <div className="space-y-1.5">
            <label
              htmlFor="history-meter-type"
              className="block text-sm font-semibold text-slate-900"
            >
              Typ licznika
            </label>
            <select
              id="history-meter-type"
              value={meterType}
              onChange={(event) => setMeterType(event.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="electricity">Energia elektryczna (kWh)</option>
              <option value="water">Woda (m³)</option>
              <option value="gas">Gaz (m³)</option>
            </select>
          </div>
          <Input
            id="history-meter-value"
            label="Stan licznika"
            type="number"
            min="0"
            step="0.001"
            value={meterValue}
            onChange={(event) => setMeterValue(event.target.value)}
            required
          />
          <div className="flex items-end">
            <Button type="submit" className="w-full" disabled={readingSaving}>
              {readingSaving ? 'Zapisywanie...' : 'Zapisz odczyt'}
            </Button>
          </div>
          {readingError && (
            <p role="alert" className="text-sm font-semibold text-rose-700 sm:col-span-2 lg:col-span-4">
              {readingError}
            </p>
          )}
        </form>

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-900">
            <span>{error}</span>
            <Button type="button" variant="secondary" onClick={() => fetchFirstPage()}>
              Spróbuj ponownie
            </Button>
          </div>
        )}

        {loading && events.length === 0 ? (
          <p role="status" className="text-sm text-slate-700">Wczytywanie historii...</p>
        ) : events.length ? (
          <>
            <ol className="divide-y divide-slate-200">
              {events.map((item) => (
                <li key={item.id} className="py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                      <p className="mt-0.5 text-xs text-slate-700">
                        {EVENT_LABELS[item.type]} · {formatDate(item.createdAt)}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-700">{item.actorName}</p>
                    </div>
                    <span className="shrink-0 text-sm font-bold text-slate-900">
                      {item.type === 'meter_reading'
                        ? `${formatReading(item.amount)} ${item.unit}`
                        : `${formatAmount(item.amount)} zł`}
                    </span>
                  </div>
                  {item.type === 'expense' && item.details.length > 0 && (
                    <p className="mt-2 text-xs text-slate-700">
                      Udziały: {item.details.map((detail) => `${detail.name} ${formatAmount(detail.amount)} zł`).join(', ')}
                    </p>
                  )}
                  {item.type === 'rent_due' && (
                    <p className={`mt-2 text-xs font-medium ${item.isPaid ? 'text-emerald-800' : 'text-amber-900'}`}>
                      {item.isPaid ? 'Status: opłacono' : 'Status: oczekuje na opłacenie'}
                    </p>
                  )}
                  {item.type === 'transfer' && (
                    <p className="mt-2 text-xs text-slate-700">
                      W tym czynsz: {formatAmount(item.rentAmount)} zł · pozostałe rozliczenia: {formatAmount(item.expenseAmount)} zł
                    </p>
                  )}
                  <p className="mt-2 text-xs font-semibold">{renderImpact(item)}</p>
                </li>
              ))}
            </ol>
            {hasMore && (
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={handleLoadMore}
                disabled={loadingMore}
              >
                {loadingMore ? 'Wczytywanie...' : 'Pokaż starsze wpisy'}
              </Button>
            )}
          </>
        ) : (
          !loading && <p className="text-sm text-slate-700">Brak wpisów w historii tego lokalu.</p>
        )}
      </div>
    </Card>
  );
}
