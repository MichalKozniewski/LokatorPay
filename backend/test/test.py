import os
import sys
import time
from decimal import Decimal
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from main import app
from database import Base, get_db
from models import (
    User,
    Apartment,
    ApartmentMember,
    Expense,
    ExpenseShare,
    MeterReading,
)
from security import create_access_token, hash_password

SQLALCHEMY_DATABASE_URL = "sqlite:///./test_nfr.db"
engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False}
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db
client = TestClient(app, base_url="https://testserver")


@pytest.fixture(autouse=True)
def setup_and_teardown_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)
    engine.dispose()
    if os.path.exists("./test_nfr.db"):
        try:
            os.remove("./test_nfr.db")
        except PermissionError:
            pass


def seed_apartment_with_entries(entry_count: int = 1000) -> tuple[str, str, str]:
    db = TestingSessionLocal()
    try:
        user_member = User(
            name="Lokator Uprawniony",
            email="lokator@test.pl",
            password_hash=hash_password("Haslo123!"),
        )
        user_outsider = User(
            name="Osoba Zewnetrzna",
            email="intruz@test.pl",
            password_hash=hash_password("Haslo123!"),
        )
        db.add_all([user_member, user_outsider])
        db.commit()
        db.refresh(user_member)
        db.refresh(user_outsider)

        apartment = Apartment(
            name="Mieszkanie Testowe NFR",
            created_by=user_member.id,
        )
        db.add(apartment)
        db.commit()
        db.refresh(apartment)

        membership = ApartmentMember(
            apartment_id=apartment.id,
            user_id=user_member.id,
            role="admin",
        )
        db.add(membership)
        db.commit()

        pairs_count = entry_count // 2
        for i in range(pairs_count):
            expense = Expense(
                apartment_id=apartment.id,
                description=f"Wydatek testowy #{i + 1}",
                amount=Decimal("40.00"),
                payer_user_id=user_member.id,
                payer_name=user_member.name,
                payer_email=user_member.email,
            )
            db.add(expense)
            db.flush()

            share = ExpenseShare(
                expense_id=expense.id,
                participant_user_id=user_member.id,
                participant_name=user_member.name,
                participant_email=user_member.email,
                amount_owed=Decimal("40.00"),
            )
            db.add(share)

            reading = MeterReading(
                apartment_id=apartment.id,
                meter_name="Licznik energii",
                meter_type="electricity",
                value=Decimal(f"{1000 + i}.250"),
                unit="kWh",
                recorded_by_user_id=user_member.id,
                recorded_by_name=user_member.name,
            )
            db.add(reading)

        db.commit()

        member_token = create_access_token(user_member)
        outsider_token = create_access_token(user_outsider)
        return apartment.id, member_token, outsider_token
    finally:
        db.close()


def test_history_performance_1000_entries_under_500ms():
    """NFR-01: Odpowiedź API dla 1000 wpisów lokalu kończy się w czasie poniżej 500 ms."""
    apartment_id, member_token, _ = seed_apartment_with_entries(entry_count=1000)

    start_time = time.perf_counter()
    response = client.get(
        f"/api/apartments/{apartment_id}/history",
        params={"limit": 1000, "offset": 0},
        headers={"Authorization": f"Bearer {member_token}"},
    )
    elapsed_ms = (time.perf_counter() - start_time) * 1000

    assert response.status_code == 200, (
        f"Oczekiwano statusu 200, otrzymano {response.status_code}: {response.text}"
    )

    events = response.json()["events"]
    assert len(events) == 1000, f"Oczekiwano 1000 wpisów, otrzymano {len(events)}"
    assert elapsed_ms < 500, (
        f"Czas odpowiedzi ({elapsed_ms:.2f} ms) przekroczył limit 500 ms (NFR-01)"
    )


def test_history_access_isolation_nfr02():
    """NFR-02: Lokator ma dostęp wyłącznie do historii swojego lokalu."""
    apartment_id, _, outsider_token = seed_apartment_with_entries(entry_count=10)

    response = client.get(
        f"/api/apartments/{apartment_id}/history",
        headers={"Authorization": f"Bearer {outsider_token}"},
    )

    assert response.status_code == 403, (
        f"Oczekiwano 403 Forbidden dla osoby spoza lokalu, otrzymano {response.status_code}"
    )


def test_health_endpoint_ok():
    """Monitoring: GET /health zwraca 200 OK przy aktywnym połączeniu z bazą."""
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_room_area_validation_nfr03():
    """NFR-03: Walidacja poprawności metrażu pokoju (odrzucenie wartości <= 0)."""
    apartment_id, member_token, _ = seed_apartment_with_entries(entry_count=2)

    invalid_resp = client.post(
        f"/api/apartments/{apartment_id}/rooms",
        json={"name": "Błędny pokój", "area": 0},
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert invalid_resp.status_code == 400

    valid_resp = client.post(
        f"/api/apartments/{apartment_id}/rooms",
        json={"name": "Pokój Słoneczny", "area": 15.5},
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert valid_resp.status_code == 201
    assert valid_resp.json()["totalArea"] == 15.5
