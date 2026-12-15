import hashlib
import json
import logging
import os
import secrets
import smtplib
import ssl
from email.message import EmailMessage
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal, Optional

import bcrypt
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, create_engine, func, inspect, or_, select, text
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

load_dotenv(Path(__file__).with_name(".env"))
ENVIRONMENT = os.getenv("ENVIRONMENT", "development").lower()
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./alumni_connect.db")
JWT_SECRET = os.getenv("JWT_SECRET", "change-this-before-production")
if ENVIRONMENT in {"production", "preview"} or os.getenv("VERCEL_ENV"):
    if DATABASE_URL.startswith("sqlite:"):
        raise RuntimeError("DATABASE_URL must point to Neon/PostgreSQL outside local development")
    if JWT_SECRET == "change-this-before-production" or len(JWT_SECRET) < 32:
        raise RuntimeError("JWT_SECRET must be a unique value of at least 32 characters")
ALGORITHM = "HS256"
# Plain SMTP (Gmail works: smtp.gmail.com:465 with an app password). No third-party API.
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "465"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "").replace(" ", "")
MAIL_FROM = os.getenv("MAIL_FROM", "") or (f"ISPSC Alumni Connect <{SMTP_USER}>" if SMTP_USER else "")
# Reset links are built from configuration, never from the request Host header: an
# attacker able to set that header could otherwise point the link at their own site.
WEB_BASE_URL = os.getenv("WEB_BASE_URL", "http://localhost:5173").rstrip("/")
RESET_TOKEN_TTL_MINUTES = int(os.getenv("RESET_TOKEN_TTL_MINUTES", "60"))
RESET_REQUESTS_PER_HOUR = int(os.getenv("RESET_REQUESTS_PER_HOUR", "5"))
LOGIN_FAILURES_ALLOWED = int(os.getenv("LOGIN_FAILURES_ALLOWED", "8"))
LOGIN_LOCKOUT_MINUTES = int(os.getenv("LOGIN_LOCKOUT_MINUTES", "15"))
REGISTRATIONS_PER_HOUR = int(os.getenv("REGISTRATIONS_PER_HOUR", "5"))
VISIBILITY_CHOICES = {"alumni", "private"}
EMPLOYMENT_STATUSES = ["employed", "self_employed", "further_study", "seeking", "not_seeking"]
EMPLOYMENT_LABELS = {"employed": "Employed", "self_employed": "Self-employed or business owner",
                     "further_study": "In further study", "seeking": "Looking for work",
                     "not_seeking": "Not looking for work"}
# Counted as "in work" for the employment rate.
IN_WORK = {"employed", "self_employed"}
IS_SERVERLESS = bool(os.getenv("VERCEL_ENV")) or ENVIRONMENT in {"production", "preview"}
logger = logging.getLogger("alumni-connect")
engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
security = HTTPBearer()

def hash_password(password: str) -> str:
    try:
        return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
    except ValueError as error:
        raise HTTPException(422, "Password must be at most 72 bytes long") from error

def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False

class Base(DeclarativeBase): pass
class Alumni(Base):
    __tablename__ = "alumni"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(160))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    student_number: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    degree: Mapped[Optional[str]] = mapped_column(String(180), nullable=True)
    major: Mapped[Optional[str]] = mapped_column(String(180), nullable=True)
    batch_year: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, index=True)
    job_title: Mapped[Optional[str]] = mapped_column(String(180), nullable=True)
    company: Mapped[Optional[str]] = mapped_column(String(180), nullable=True)
    location: Mapped[Optional[str]] = mapped_column(String(180), nullable=True)
    bio: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    role: Mapped[str] = mapped_column(String(20), default="user")
    # Incremented on every credential change and carried in the JWT as "cv".
    # A counter rather than a timestamp: issued-at is whole seconds and the API and
    # database clocks differ, so any skew slack wide enough to keep the replacement
    # token valid also leaves a window where the superseded one still works.
    credentials_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    # Without this, employment cannot be measured at all: a blank job_title means
    # "did not say", not "has no job", and counting blanks as unemployed would
    # understate employment by exactly the number of members who skipped the field.
    employment_status: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    # Education history and employment record. Deliberately NOT in public(): a
    # supervisor's phone number and an employer's identity must never appear on
    # directory cards. Visible to the owner and to administrators (the print report).
    hs_year: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    shs_strand: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    shs_year: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    masters_degree: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    masters_year: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    doctorate_degree: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    doctorate_year: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    emp_year: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    emp_nature: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    emp_agency_contact: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    emp_supervisor: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    emp_supervisor_contact: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    # Alumni Membership Form ISPSC-AAF-001. Personal contact details, so none of it is in
    # public(): visible to the member and to administrators only.
    sex: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    last_name: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    given_name: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    middle_name: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    maiden_name: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    street: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    barangay: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    municipality: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    province: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    landline: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    mobile: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    fb_account: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    company_address: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    cp_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    cp_relationship: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    cp_address: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    cp_mobile: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    secondary_college: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    bs_college: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    ms_college: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    phd_college: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    campus: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    masters_major: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    doctorate_major: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    prof_ed_units: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    photo: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # Office-use block of the form. Set only by an administrator; never by the member.
    or_number: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    amount_paid: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    date_paid: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    directory_visible: Mapped[str] = mapped_column(String(20), default="alumni")
    consent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class Connection(Base):
    __tablename__ = "connections"
    __table_args__ = (UniqueConstraint("requester_id", "recipient_id", name="uq_connection_direction"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    requester_id: Mapped[int] = mapped_column(ForeignKey("alumni.id"), index=True)
    recipient_id: Mapped[int] = mapped_column(ForeignKey("alumni.id"), index=True)
    status: Mapped[str] = mapped_column(String(20), default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class Message(Base):
    __tablename__ = "messages"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sender_id: Mapped[int] = mapped_column(ForeignKey("alumni.id"), index=True)
    recipient_id: Mapped[int] = mapped_column(ForeignKey("alumni.id"), index=True)
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class Group(Base):
    __tablename__ = "groups"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    description: Mapped[str] = mapped_column(Text, default="")
    owner_id: Mapped[int] = mapped_column(ForeignKey("alumni.id"))
    program: Mapped[str | None] = mapped_column(String(160), nullable=True)
    batch_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    campus: Mapped[str | None] = mapped_column(String(40), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class GroupMembership(Base):
    __tablename__ = "group_memberships"
    __table_args__ = (UniqueConstraint("group_id", "alumni_id", name="uq_group_member"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id"), index=True)
    alumni_id: Mapped[int] = mapped_column(ForeignKey("alumni.id"), index=True)

class GroupPost(Base):
    __tablename__ = "group_posts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id"), index=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("alumni.id"), index=True)
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class Event(Base):
    __tablename__ = "events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(180))
    details: Mapped[str] = mapped_column(Text, default="")
    location: Mapped[str] = mapped_column(String(180), default="")
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[int] = mapped_column(ForeignKey("alumni.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class EventRsvp(Base):
    __tablename__ = "event_rsvps"
    __table_args__ = (UniqueConstraint("event_id", "alumni_id", name="uq_event_rsvp"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id"), index=True)
    alumni_id: Mapped[int] = mapped_column(ForeignKey("alumni.id"), index=True)

class Opportunity(Base):
    __tablename__ = "opportunities"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(180))
    company: Mapped[str] = mapped_column(String(180))
    description: Mapped[str] = mapped_column(Text, default="")
    location: Mapped[str] = mapped_column(String(180), default="")
    employment_type: Mapped[str] = mapped_column(String(60), default="Full-time")
    created_by: Mapped[int] = mapped_column(ForeignKey("alumni.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class OpportunityApplication(Base):
    __tablename__ = "opportunity_applications"
    __table_args__ = (UniqueConstraint("opportunity_id", "alumni_id", name="uq_opportunity_application"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    opportunity_id: Mapped[int] = mapped_column(ForeignKey("opportunities.id"), index=True)
    alumni_id: Mapped[int] = mapped_column(ForeignKey("alumni.id"), index=True)
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class AuthAttempt(Base):
    """Failed sign-ins and registrations, counted in the database rather than in memory:
    each serverless invocation is a fresh process, so an in-process counter would reset
    itself and enforce nothing."""
    __tablename__ = "auth_attempts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    kind: Mapped[str] = mapped_column(String(20), index=True)
    key: Mapped[str] = mapped_column(String(320), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True)

class ResetRequest(Base):
    """A member asked for a reset while no mail service is configured. The administrator
    sees it on the Administration page and issues a one-time link by hand. At most one
    open request per account, so a script cannot flood the queue."""
    __tablename__ = "reset_requests"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    alumni_id: Mapped[int] = mapped_column(ForeignKey("alumni.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    handled_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

class PasswordReset(Base):
    """Only the SHA-256 of the token is stored. A raw token here would be a bearer
    credential for the account it belongs to. SHA-256 rather than bcrypt is right
    here and only here: the token is 32 random bytes, so there is no guessing
    margin for a slow hash to defend."""
    __tablename__ = "password_resets"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    alumni_id: Mapped[int] = mapped_column(ForeignKey("alumni.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

Base.metadata.create_all(bind=engine)

CAMPUSES = ("Santa Maria Campus", "Narvacan Campus", "Santiago Campus", "Candon Campus", "Tagudin Campus", "Cervantes Campus", "Main Campus")", "Narvacan", "Santiago", "Tagudin", "Candon City", "Cervantes", "Graduate School")

def clean_campus(value):
    """Only the college's own campuses are stored, so reports group cleanly."""
    if value is None or not str(value).strip(): return None
    value = str(value).strip()
    for name in CAMPUSES:
        if value.lower() == name.lower(): return name
    raise ValueError("Choose one of the ISPSC campuses")

def ensure_columns():
    """create_all adds new tables but never new columns, so an existing deployment
    would keep an alumni table without credentials_version. Idempotent."""
    existing = {column["name"] for column in inspect(engine).get_columns("alumni")}
    additions = {
        "credentials_version": "INTEGER NOT NULL DEFAULT 1",
        "employment_status": "VARCHAR(30)",
        "last_name": "VARCHAR(80)",
        "given_name": "VARCHAR(80)",
        "middle_name": "VARCHAR(80)",
        "maiden_name": "VARCHAR(80)",
        "street": "VARCHAR(160)",
        "barangay": "VARCHAR(120)",
        "municipality": "VARCHAR(120)",
        "province": "VARCHAR(120)",
        "landline": "VARCHAR(40)",
        "mobile": "VARCHAR(40)",
        "fb_account": "VARCHAR(200)",
        "company_address": "VARCHAR(200)",
        "cp_name": "VARCHAR(160)",
        "cp_relationship": "VARCHAR(80)",
        "cp_address": "VARCHAR(200)",
        "cp_mobile": "VARCHAR(40)",
        "secondary_college": "VARCHAR(160)",
        "bs_college": "VARCHAR(160)",
        "ms_college": "VARCHAR(160)",
        "phd_college": "VARCHAR(160)",
        "masters_major": "VARCHAR(120)",
        "doctorate_major": "VARCHAR(120)",
        "prof_ed_units": "VARCHAR(60)",
        "or_number": "VARCHAR(60)",
        "amount_paid": "VARCHAR(40)",
        "date_paid": "VARCHAR(20)",
        "sex": "VARCHAR(10)",
        "photo": "TEXT",
        "hs_year": "INTEGER", "shs_strand": "VARCHAR(120)", "shs_year": "INTEGER",
        "campus": "VARCHAR(40)",
        "masters_degree": "VARCHAR(160)", "masters_year": "INTEGER",
        "doctorate_degree": "VARCHAR(160)", "doctorate_year": "INTEGER",
        "emp_year": "VARCHAR(40)", "emp_nature": "VARCHAR(160)",
        "emp_agency_contact": "VARCHAR(160)", "emp_supervisor": "VARCHAR(160)",
        "emp_supervisor_contact": "VARCHAR(120)",
    }
    missing = {name: ddl for name, ddl in additions.items() if name not in existing}
    if missing:
        with engine.begin() as connection:
            for name, ddl in missing.items():
                connection.execute(text(f"ALTER TABLE alumni ADD COLUMN {name} {ddl}"))

ensure_columns()

def ensure_group_columns():
    existing = {column["name"] for column in inspect(engine).get_columns("groups")}
    with engine.begin() as connection:
        if "program" not in existing: connection.execute(text("ALTER TABLE groups ADD COLUMN program VARCHAR(160)"))
        if "batch_year" not in existing: connection.execute(text("ALTER TABLE groups ADD COLUMN batch_year INTEGER"))
        if "campus" not in existing: connection.execute(text("ALTER TABLE groups ADD COLUMN campus VARCHAR(40)"))

ensure_group_columns()

def client_key(request: Request) -> str:
    """The caller's address. Vercel terminates TLS upstream, so the socket peer is the
    platform, not the visitor: the left-most X-Forwarded-For entry is the visitor."""
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded: return forwarded.split(",")[0].strip()[:320]
    return (request.client.host if request.client else "unknown")[:320]

def recent_attempts(db: Session, kind: str, key: str, minutes: int) -> int:
    window = datetime.now(timezone.utc) - timedelta(minutes=minutes)
    return db.scalar(select(func.count(AuthAttempt.id)).where(
        AuthAttempt.kind == kind, AuthAttempt.key == key, AuthAttempt.created_at >= window)) or 0

def record_attempt(db: Session, kind: str, key: str):
    db.add(AuthAttempt(kind=kind, key=key)); db.commit()

def utc(value: datetime) -> datetime:
    """SQLite hands back naive datetimes; PostgreSQL hands back aware ones."""
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)

def mail_unavailable() -> Optional[str]:
    """Why mail cannot be sent, or None. Deliberately address-independent: this is checked
    before any account lookup so a misconfigured server answers every address the same way.
    Answering 503 only for registered addresses would turn the endpoint into a membership
    oracle, which is exactly what the identical replies elsewhere are there to prevent."""
    if not (SMTP_USER and SMTP_PASSWORD) and IS_SERVERLESS:
        return "Password reset email is not configured. Contact the alumni office."
    return None

def send_email(to: str, subject: str, body: str) -> bool:
    """True if handed to the provider. A failure is logged and reported to the caller,
    never surfaced as a different HTTP status for a registered address."""
    if not (SMTP_USER and SMTP_PASSWORD):
        # Silently not sending a password reset in production is worse than failing loudly,
        # which is what mail_unavailable() is for; in development the link goes to the log.
        logger.warning("SMTP not configured - email not sent. To %s | %s\n%s", to, subject, body)
        return False
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = MAIL_FROM, to, subject
    message.set_content(body)
    try:
        if SMTP_PORT == 465:
            server = smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=12, context=ssl.create_default_context())
        else:
            server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=12); server.starttls(context=ssl.create_default_context())
        with server:
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.send_message(message)
        return True
    except (smtplib.SMTPException, OSError) as error:
        logger.error("Reset email to %s failed: %s", to, error)
        return False
class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    degree: Optional[str] = None
    batch: Optional[int] = None
    last_name: Optional[str] = Field(default=None, max_length=80)
    given_name: Optional[str] = Field(default=None, max_length=80)
    middle_name: Optional[str] = Field(default=None, max_length=80)
    campus: Optional[str] = None
    consent: bool = False
    _campus = field_validator("campus")(lambda cls, v: clean_campus(v))
class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)
class ProfileUpdate(BaseModel):
    student_number: Optional[str] = None; degree: Optional[str] = None; major: Optional[str] = None
    batch_year: Optional[int] = Field(default=None, ge=1900, le=2100)
    job_title: Optional[str] = None; company: Optional[str] = None
    location: Optional[str] = None; bio: Optional[str] = None
    # An unrecognised value used to be stored as-is, and because visibility is tested as
    # "not private" it would silently publish a member who meant to hide.
    directory_visible: Optional[Literal["alumni", "private"]] = None
    employment_status: Optional[Literal["employed", "self_employed", "further_study", "seeking", "not_seeking"]] = None
    hs_year: Optional[int] = Field(default=None, ge=1900, le=2100)
    shs_year: Optional[int] = Field(default=None, ge=1900, le=2100)
    masters_year: Optional[int] = Field(default=None, ge=1900, le=2100)
    doctorate_year: Optional[int] = Field(default=None, ge=1900, le=2100)
    shs_strand: Optional[str] = Field(default=None, max_length=120)
    campus: Optional[str] = None
    _campus = field_validator("campus")(lambda cls, v: clean_campus(v))
    masters_degree: Optional[str] = Field(default=None, max_length=160)
    doctorate_degree: Optional[str] = Field(default=None, max_length=160)
    emp_year: Optional[str] = Field(default=None, max_length=40)
    emp_nature: Optional[str] = Field(default=None, max_length=160)
    emp_agency_contact: Optional[str] = Field(default=None, max_length=160)
    emp_supervisor: Optional[str] = Field(default=None, max_length=160)
    emp_supervisor_contact: Optional[str] = Field(default=None, max_length=120)
    sex: Optional[Literal["male", "female"]] = None
    last_name: Optional[str] = Field(default=None, max_length=80)
    given_name: Optional[str] = Field(default=None, max_length=80)
    middle_name: Optional[str] = Field(default=None, max_length=80)
    maiden_name: Optional[str] = Field(default=None, max_length=80)
    street: Optional[str] = Field(default=None, max_length=160)
    barangay: Optional[str] = Field(default=None, max_length=120)
    municipality: Optional[str] = Field(default=None, max_length=120)
    province: Optional[str] = Field(default=None, max_length=120)
    landline: Optional[str] = Field(default=None, max_length=40)
    mobile: Optional[str] = Field(default=None, max_length=40)
    fb_account: Optional[str] = Field(default=None, max_length=200)
    company_address: Optional[str] = Field(default=None, max_length=200)
    cp_name: Optional[str] = Field(default=None, max_length=160)
    cp_relationship: Optional[str] = Field(default=None, max_length=80)
    cp_address: Optional[str] = Field(default=None, max_length=200)
    cp_mobile: Optional[str] = Field(default=None, max_length=40)
    secondary_college: Optional[str] = Field(default=None, max_length=160)
    bs_college: Optional[str] = Field(default=None, max_length=160)
    ms_college: Optional[str] = Field(default=None, max_length=160)
    phd_college: Optional[str] = Field(default=None, max_length=160)
    masters_major: Optional[str] = Field(default=None, max_length=120)
    doctorate_major: Optional[str] = Field(default=None, max_length=120)
    prof_ed_units: Optional[str] = Field(default=None, max_length=60)
    photo: Optional[str] = Field(default=None, max_length=450_000)
    @field_validator("photo")
    @classmethod
    def photo_is_an_image(cls, v):
        if v in (None, ""): return None
        if not v.startswith(("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,")):
            raise ValueError("Photo must be a JPEG, PNG or WebP image")
        return v
class GroupPostIn(BaseModel):
    body: str = Field(min_length=1, max_length=1500)
class MessageIn(BaseModel):
    recipient_id: int; body: str = Field(min_length=1, max_length=2000)
class GroupIn(BaseModel):
    name: str = Field(default="", max_length=120); description: str = Field(default="", max_length=1000)
    program: str = Field(default="", max_length=160); batch_year: int | None = Field(default=None, ge=1900, le=2100)
    campus: Optional[str] = None
    _campus = field_validator("campus")(lambda cls, v: clean_campus(v))
class EventIn(BaseModel):
    title: str = Field(min_length=3, max_length=180); details: str = Field(default="", max_length=2000)
    location: str = Field(default="", max_length=180); starts_at: datetime
class OpportunityIn(BaseModel):
    title: str = Field(min_length=3, max_length=180); company: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=2000); location: str = Field(default="", max_length=180)
    employment_type: str = Field(default="Full-time", max_length=60)
class ApplicationIn(BaseModel):
    note: str = Field(default="", max_length=2000)
class ForgotPasswordIn(BaseModel):
    email: EmailStr
class ResetPasswordIn(BaseModel):
    token: str = Field(min_length=10, max_length=256)
    password: str = Field(min_length=8, max_length=72)
class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=72)
    new_password: str = Field(min_length=8, max_length=72)

app = FastAPI(title="ISPSC Alumni Connect API")
allowed_origins = [origin.strip() for origin in os.getenv("FRONTEND_ORIGIN", "http://localhost:5173").split(",") if origin.strip()]
app.add_middleware(CORSMiddleware, allow_origins=allowed_origins, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
def db_session():
    db = SessionLocal()
    try: yield db
    finally: db.close()
def public(a: Alumni):
    return {"id":a.id,"name":a.name,"degree":a.degree,"major":a.major,"batch_year":a.batch_year,"campus":a.campus,"job_title":a.job_title,"company":a.company,"location":a.location,"bio":a.bio,"role":a.role,"directory_visible":a.directory_visible}
RECORD_FIELDS = ("sex", "photo", "or_number", "amount_paid", "date_paid", "last_name", "given_name", "middle_name", "maiden_name", "street", "barangay", "municipality", "province", "landline", "mobile", "fb_account", "company_address", "cp_name", "cp_relationship", "cp_address", "cp_mobile", "secondary_college", "bs_college", "ms_college", "phd_college", "masters_major", "doctorate_major", "prof_ed_units",
                 "hs_year", "shs_strand", "shs_year", "masters_degree", "masters_year",
                 "doctorate_degree", "doctorate_year", "emp_year", "emp_nature",
                 "emp_agency_contact", "emp_supervisor", "emp_supervisor_contact")
def private(a: Alumni):
    # employment_status stays out of public(): "Looking for work" shown on a directory
    # card could reach a member's current employer. It is visible to its owner and
    # counted only in the aggregate analytics.
    data = public(a); data.update({"email": a.email, "student_number": a.student_number,
                                   "employment_status": a.employment_status,
                                   **{f: getattr(a, f) for f in RECORD_FIELDS}}); return data
def connection_public(connection: Connection, other: Alumni):
    return {"id": connection.id, "status": connection.status, "created_at": connection.created_at, "alumni": public(other)}
def token_for(a: Alumni):
    exp=datetime.now(timezone.utc)+timedelta(days=7)
    return jwt.encode({"sub":str(a.id),"role":a.role,"cv":a.credentials_version,"exp":exp},JWT_SECRET,algorithm=ALGORITHM)
def current_user(credentials: HTTPAuthorizationCredentials=Depends(security), db: Session=Depends(db_session)):
    try: payload=jwt.decode(credentials.credentials,JWT_SECRET,algorithms=[ALGORITHM]); uid=int(payload.get("sub"))
    except (JWTError, TypeError, ValueError): raise HTTPException(401,"Invalid session")
    user=db.get(Alumni,uid)
    if not user: raise HTTPException(401,"Account not found")
    # A token minted before this shipped carries no "cv" and is honoured until it
    # expires, so deploying does not sign out everyone currently signed in.
    version = payload.get("cv")
    if version is not None and version != user.credentials_version:
        raise HTTPException(401,"Your password was changed. Please sign in again.")
    return user
def admin_only(user: Alumni=Depends(current_user)):
    if user.role != "admin": raise HTTPException(403,"Administrator access required")
    return user

@app.get("/api/health")
def health(): return {"status":"ok"}
@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register(data: RegisterIn, request: Request, db: Session=Depends(db_session)):
    """Capped per caller per hour. Registration is open by design - alumni sign
    themselves up - so without a cap one script can fill the directory with profiles
    that look like graduates."""
    caller = client_key(request)
    if recent_attempts(db, "register", caller, 60) >= REGISTRATIONS_PER_HOUR:
        raise HTTPException(429, "Too many accounts created from here. Please try again later.")
    if db.scalar(select(Alumni).where(Alumni.email==data.email)): raise HTTPException(409,"Email is already registered")
    record_attempt(db, "register", caller)
    if not data.consent: raise HTTPException(422, "Please reload this page (Ctrl+F5), then tick the data privacy consent to register.")
    alum=Alumni(name=data.name,last_name=data.last_name,given_name=data.given_name,middle_name=data.middle_name,email=data.email,password_hash=hash_password(data.password),degree=data.degree,batch_year=data.batch,campus=data.campus,consent_at=datetime.now(timezone.utc))
    db.add(alum); db.commit(); db.refresh(alum)
    return {"access_token":token_for(alum),"token_type":"bearer","user":private(alum)}
@app.post("/api/auth/login")
def login(data: LoginIn, request: Request, db: Session=Depends(db_session)):
    """Repeated failures lock the address briefly. Counted per address rather than per
    caller, so rotating through addresses from one machine does not dodge it, and a
    locked address answers the same whether or not it is registered."""
    locked = recent_attempts(db, "login", data.email.lower(), LOGIN_LOCKOUT_MINUTES) >= LOGIN_FAILURES_ALLOWED
    if locked:
        raise HTTPException(429, f"Too many sign-in attempts. Try again in {LOGIN_LOCKOUT_MINUTES} minutes.")
    alum=db.scalar(select(Alumni).where(Alumni.email==data.email))
    if not alum or not verify_password(data.password,alum.password_hash):
        record_attempt(db, "login", data.email.lower())
        raise HTTPException(401,"Incorrect email or password")
    for row in db.scalars(select(AuthAttempt).where(AuthAttempt.kind == "login", AuthAttempt.key == data.email.lower())).all():
        db.delete(row)
    db.commit()
    return {"access_token":token_for(alum),"token_type":"bearer","user":private(alum)}
def hash_token(raw: str) -> str: return hashlib.sha256(raw.encode("utf-8")).hexdigest()

@app.post("/api/auth/password/forgot", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(data: ForgotPasswordIn, db: Session=Depends(db_session)):
    """Always answers the same, whether or not the address is registered: a
    different reply here would turn this endpoint into a membership oracle."""
    reply = {"detail": "If that email belongs to an alumni account, a reset link will be sent to you."}
    alum = db.scalar(select(Alumni).where(Alumni.email == data.email))
    if mail_unavailable():
        # No mail service: queue the request for the administrator instead of failing.
        # The reply is identical whether or not the address is registered.
        if alum and not db.scalar(select(ResetRequest.id).where(ResetRequest.alumni_id == alum.id, ResetRequest.handled_at.is_(None))):
            db.add(ResetRequest(alumni_id=alum.id)); db.commit()
        return reply
    if not alum:
        return reply
    window = datetime.now(timezone.utc) - timedelta(hours=1)
    recent = db.scalar(select(func.count(PasswordReset.id)).where(PasswordReset.alumni_id == alum.id, PasswordReset.created_at >= window)) or 0
    if recent >= RESET_REQUESTS_PER_HOUR:
        return reply
    # A newer link supersedes any older unused one.
    for row in db.scalars(select(PasswordReset).where(PasswordReset.alumni_id == alum.id, PasswordReset.used_at.is_(None))).all():
        row.used_at = datetime.now(timezone.utc)
    raw = secrets.token_urlsafe(32)
    db.add(PasswordReset(alumni_id=alum.id, token_hash=hash_token(raw), expires_at=datetime.now(timezone.utc) + timedelta(minutes=RESET_TOKEN_TTL_MINUTES)))
    db.commit()
    # The root form is used deliberately: /reset-password depends on an SPA rewrite,
    # and a reset link that 404s is a dead end for the member. The app reads the token
    # from the query string on either path.
    link = f"{WEB_BASE_URL}/?token={raw}"
    send_email(alum.email, "Reset your ISPSC Alumni Connect password",
        f"Hello {alum.name},\n\nUse the link below to choose a new password. "
        f"It can be used once and expires in {RESET_TOKEN_TTL_MINUTES} minutes.\n\n{link}\n\n"
        "If you did not ask for this, you can ignore this message - your password stays as it is.\n\n"
        "ISPSC Alumni Connect")
    return reply

@app.post("/api/auth/password/reset")
def reset_password(data: ResetPasswordIn, db: Session=Depends(db_session)):
    row = db.scalar(select(PasswordReset).where(PasswordReset.token_hash == hash_token(data.token)))
    if not row or row.used_at is not None or utc(row.expires_at) < datetime.now(timezone.utc):
        raise HTTPException(400, "That reset link is no longer valid. Please request a new one.")
    alum = db.get(Alumni, row.alumni_id)
    if not alum: raise HTTPException(400, "That reset link is no longer valid. Please request a new one.")
    alum.password_hash = hash_password(data.password)
    alum.credentials_version += 1
    row.used_at = datetime.now(timezone.utc)
    db.commit()
    return {"detail": "Your password has been changed. You can now sign in."}

@app.post("/api/auth/password")
def change_password(data: ChangePasswordIn, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(400, "Your current password is not correct")
    user.password_hash = hash_password(data.new_password)
    user.credentials_version += 1
    db.commit(); db.refresh(user)
    # Every other session is cut; this one is handed a replacement token.
    return {"access_token": token_for(user), "token_type": "bearer", "user": private(user)}

@app.get("/api/me")
def me(user: Alumni=Depends(current_user)): return private(user)
@app.patch("/api/me")
def update_me(data: ProfileUpdate, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    changes = data.model_dump(exclude_unset=True)
    for k,v in changes.items(): setattr(user,k,v)
    if {"given_name", "middle_name", "last_name"} & changes.keys() and (user.given_name or user.last_name):
        # The directory shows one display name; the form asks for the parts.
        mid = f" {user.middle_name.strip()[0]}." if user.middle_name and user.middle_name.strip() else ""
        user.name = f"{(user.given_name or '').strip()}{mid} {(user.last_name or '').strip()}".strip()
    if {"municipality", "province"} & changes.keys():
        user.location = ", ".join(x for x in [(user.municipality or "").strip(), (user.province or "").strip()] if x) or user.location
    db.commit(); db.refresh(user); return private(user)

class MembershipIn(BaseModel):
    or_number: Optional[str] = Field(default=None, max_length=60)
    amount_paid: Optional[str] = Field(default=None, max_length=40)
    date_paid: Optional[str] = Field(default=None, max_length=20)

@app.patch("/api/admin/users/{alumni_id}/membership")
def admin_membership(alumni_id: int, data: MembershipIn, db: Session=Depends(db_session), admin: Alumni=Depends(admin_only)):
    """The office-use block of the membership form: official receipt number, amount and date
    paid. Administrators only; members cannot set their own payment record."""
    member = db.get(Alumni, alumni_id)
    if not member: raise HTTPException(404, "Alumni profile not found")
    for k, v in data.model_dump(exclude_unset=True).items(): setattr(member, k, v or None)
    db.commit(); return {"id": member.id, "or_number": member.or_number, "amount_paid": member.amount_paid, "date_paid": member.date_paid}
def visible_to(user: Alumni):
    """Private profiles stay hidden from everyone except their owner."""
    return or_(Alumni.directory_visible != "private", Alumni.id == user.id)

@app.get("/api/alumni")
def directory(q: str="", batch: Optional[int]=None, degree: str="", campus: str="", db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    stmt=select(Alumni).where(visible_to(user))
    if batch: stmt=stmt.where(Alumni.batch_year==batch)
    if degree: stmt=stmt.where(Alumni.degree.ilike(f"%{degree}%"))
    if campus: stmt=stmt.where(Alumni.campus==campus)
    if q:
        term=f"%{q.lower()}%"
        stmt=stmt.where((Alumni.name.ilike(term)) | (Alumni.degree.ilike(term)) | (Alumni.major.ilike(term)) | (Alumni.job_title.ilike(term)) | (Alumni.company.ilike(term)) | (Alumni.location.ilike(term)) | (Alumni.campus.ilike(term)))
    return [public(a) for a in db.scalars(stmt.order_by(Alumni.name).limit(500)).all()]

@app.get("/api/batches")
def batch_list(db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    """Every graduation year that has members, newest first. Membership is automatic:
    sharing a batch year is what puts two alumni in the same circle."""
    rows = db.execute(
        select(Alumni.batch_year, func.count(Alumni.id))
        .where(visible_to(user), Alumni.batch_year.is_not(None))
        .group_by(Alumni.batch_year).order_by(Alumni.batch_year.desc())
    ).all()
    return [{"year": year, "member_count": count, "mine": year == user.batch_year} for year, count in rows]

@app.get("/api/batches/{year}")
def batch_circle(year: int, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    people = db.scalars(select(Alumni).where(visible_to(user), Alumni.batch_year == year).order_by(Alumni.name)).all()
    return {"year": year, "mine": year == user.batch_year, "member_count": len(people), "members": [public(a) for a in people]}
@app.get("/api/connections")
def connections(db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    rows = db.scalars(select(Connection).where(or_(Connection.requester_id == user.id, Connection.recipient_id == user.id)).order_by(Connection.created_at.desc())).all()
    result = []
    for row in rows:
        other = db.get(Alumni, row.recipient_id if row.requester_id == user.id else row.requester_id)
        if other:
            item = connection_public(row, other)
            item["direction"] = "outgoing" if row.requester_id == user.id else "incoming"
            result.append(item)
    return result
@app.post("/api/connections/{alumni_id}", status_code=status.HTTP_201_CREATED)
def request_connection(alumni_id: int, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    if alumni_id == user.id: raise HTTPException(400, "You cannot connect with your own profile")
    other = db.get(Alumni, alumni_id)
    if not other or other.directory_visible == "private": raise HTTPException(404, "Alumni profile not found")
    existing = db.scalar(select(Connection).where(or_((Connection.requester_id == user.id) & (Connection.recipient_id == alumni_id), (Connection.requester_id == alumni_id) & (Connection.recipient_id == user.id))))
    if existing:
        if existing.requester_id == alumni_id and existing.status == "pending":
            existing.status = "accepted"; db.commit(); db.refresh(existing)
            return connection_public(existing, other)
        raise HTTPException(409, "A connection request already exists")
    row = Connection(requester_id=user.id, recipient_id=alumni_id)
    db.add(row); db.commit(); db.refresh(row)
    return connection_public(row, other)
@app.post("/api/connections/{connection_id}/accept")
def accept_connection(connection_id: int, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    row = db.get(Connection, connection_id)
    if not row: raise HTTPException(404, "Connection request not found")
    if row.recipient_id != user.id: raise HTTPException(403, "Only the recipient can accept this connection request")
    row.status = "accepted"; db.commit(); db.refresh(row)
    other = db.get(Alumni, row.requester_id)
    return connection_public(row, other)

def message_public(row: Message, viewer_id: int, db: Session):
    other = db.get(Alumni, row.recipient_id if row.sender_id == viewer_id else row.sender_id)
    return {"id": row.id, "body": row.body, "created_at": row.created_at, "outgoing": row.sender_id == viewer_id, "other": public(other) if other else None}

@app.get("/api/messages")
def messages(db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    rows = db.scalars(select(Message).where(or_(Message.sender_id == user.id, Message.recipient_id == user.id)).order_by(Message.created_at.desc()).limit(200)).all()
    return [message_public(row, user.id, db) for row in rows]

@app.post("/api/messages", status_code=status.HTTP_201_CREATED)
def send_message(data: MessageIn, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    if data.recipient_id == user.id: raise HTTPException(400, "You cannot send a message to yourself")
    if not db.get(Alumni, data.recipient_id): raise HTTPException(404, "Recipient not found")
    row = Message(sender_id=user.id, recipient_id=data.recipient_id, body=data.body.strip())
    db.add(row); db.commit(); db.refresh(row)
    return message_public(row, user.id, db)

def group_public(row: Group, user_id: int, db: Session):
    members = db.scalars(select(GroupMembership).where(GroupMembership.group_id == row.id)).all()
    return {"id": row.id, "name": row.name, "description": row.description, "created_at": row.created_at, "member_count": len(members), "joined": any(item.alumni_id == user_id for item in members), "program": row.program, "batch_year": row.batch_year, "campus": row.campus}

def group_visible(row: Group, user: Alumni) -> bool:
    """A group made for one batch is private to that batch (and the administrator).
    Groups with no batch year, such as a course or interest group, are open to everyone."""
    return (user.role == "admin" or row.batch_year is None or row.batch_year == user.batch_year
            or row.owner_id == user.id)

@app.get("/api/campuses")
def campus_list(): return list(CAMPUSES)

@app.get("/api/groups")
def groups(db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    rows = db.scalars(select(Group).order_by(Group.created_at.desc())).all()
    return [group_public(row, user.id, db) for row in rows if group_visible(row, user)]

@app.post("/api/groups", status_code=status.HTTP_201_CREATED)
def create_group(data: GroupIn, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    program = data.program.strip() or None
    if data.batch_year and user.role != "admin" and data.batch_year != user.batch_year:
        raise HTTPException(403, "You can only create a group for your own batch")
    name = data.name.strip() or " \u00b7 ".join(part for part in [program, f"Batch {data.batch_year}" if data.batch_year else "", data.campus or ""] if part)
    if len(name) < 3: raise HTTPException(422, "Give the group a name, or choose a course and/or batch year")
    if db.scalar(select(Group).where(Group.name.ilike(name))): raise HTTPException(409, "A group with that name already exists")
    row = Group(name=name[:120], description=data.description.strip(), owner_id=user.id, program=program, batch_year=data.batch_year, campus=data.campus)
    db.add(row); db.flush(); db.add(GroupMembership(group_id=row.id, alumni_id=user.id)); db.commit(); db.refresh(row)
    return group_public(row, user.id, db)

@app.post("/api/groups/{group_id}/join")
def join_group(group_id: int, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    row = db.get(Group, group_id)
    if not row or not group_visible(row, user): raise HTTPException(404, "Group not found")
    if not db.scalar(select(GroupMembership).where(GroupMembership.group_id == group_id, GroupMembership.alumni_id == user.id)):
        db.add(GroupMembership(group_id=group_id, alumni_id=user.id)); db.commit()
    return group_public(row, user.id, db)

def require_group_member(db: Session, group_id: int, user: Alumni) -> Group:
    row = db.get(Group, group_id)
    if not row or not group_visible(row, user): raise HTTPException(404, "Group not found")
    if user.role != "admin" and not db.scalar(select(GroupMembership).where(GroupMembership.group_id == group_id, GroupMembership.alumni_id == user.id)):
        raise HTTPException(403, "Join this group to see its members and discussion")
    return row

@app.get("/api/groups/{group_id}/members")
def group_members(group_id: int, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    require_group_member(db, group_id, user)
    people = db.scalars(select(Alumni).join(GroupMembership, GroupMembership.alumni_id == Alumni.id)
                        .where(GroupMembership.group_id == group_id).order_by(Alumni.name)).all()
    # Same rule as the directory: a member who hid their profile is counted, not listed.
    return [public(a) for a in people if a.directory_visible or a.id == user.id]

@app.post("/api/groups/{group_id}/leave")
def leave_group(group_id: int, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    row = db.get(Group, group_id)
    if not row: raise HTTPException(404, "Group not found")
    if row.owner_id == user.id: raise HTTPException(400, "You created this group, so you cannot leave it")
    for m in db.scalars(select(GroupMembership).where(GroupMembership.group_id == group_id, GroupMembership.alumni_id == user.id)).all(): db.delete(m)
    db.commit()
    return group_public(row, user.id, db)

def post_public(row: GroupPost, viewer_id: int, db: Session):
    author = db.get(Alumni, row.author_id)
    return {"id": row.id, "body": row.body, "created_at": row.created_at, "mine": row.author_id == viewer_id,
            "author": {"id": author.id, "name": author.name, "degree": author.degree, "batch_year": author.batch_year} if author else None}

@app.get("/api/groups/{group_id}/posts")
def group_posts(group_id: int, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    require_group_member(db, group_id, user)
    rows = db.scalars(select(GroupPost).where(GroupPost.group_id == group_id).order_by(GroupPost.created_at.desc()).limit(100)).all()
    return [post_public(r, user.id, db) for r in rows]

@app.post("/api/groups/{group_id}/posts", status_code=status.HTTP_201_CREATED)
def add_group_post(group_id: int, data: GroupPostIn, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    require_group_member(db, group_id, user)
    row = GroupPost(group_id=group_id, author_id=user.id, body=data.body.strip())
    db.add(row); db.commit(); db.refresh(row)
    return post_public(row, user.id, db)

@app.delete("/api/groups/{group_id}/posts/{post_id}")
def delete_group_post(group_id: int, post_id: int, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    row = db.get(GroupPost, post_id)
    if not row or row.group_id != group_id: raise HTTPException(404, "Post not found")
    group = db.get(Group, group_id)
    if row.author_id != user.id and user.role != "admin" and not (group and group.owner_id == user.id):
        raise HTTPException(403, "Only the author, the group owner or an administrator can remove a post")
    db.delete(row); db.commit()
    return {"deleted": True}

def event_public(row: Event, user_id: int, db: Session):
    rsvps = db.scalars(select(EventRsvp).where(EventRsvp.event_id == row.id)).all()
    return {"id": row.id, "title": row.title, "details": row.details, "location": row.location, "starts_at": row.starts_at, "created_at": row.created_at, "rsvp_count": len(rsvps), "rsvped": any(item.alumni_id == user_id for item in rsvps)}

@app.get("/api/events")
def events(db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    return [event_public(row, user.id, db) for row in db.scalars(select(Event).order_by(Event.starts_at.asc())).all()]

@app.post("/api/events", status_code=status.HTTP_201_CREATED)
def create_event(data: EventIn, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    row = Event(title=data.title.strip(), details=data.details.strip(), location=data.location.strip(), starts_at=data.starts_at, created_by=user.id)
    db.add(row); db.commit(); db.refresh(row)
    return event_public(row, user.id, db)

@app.post("/api/events/{event_id}/rsvp")
def rsvp_event(event_id: int, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    row = db.get(Event, event_id)
    if not row: raise HTTPException(404, "Event not found")
    if not db.scalar(select(EventRsvp).where(EventRsvp.event_id == event_id, EventRsvp.alumni_id == user.id)):
        db.add(EventRsvp(event_id=event_id, alumni_id=user.id)); db.commit()
    return event_public(row, user.id, db)

def opportunity_public(row: Opportunity, user_id: int, db: Session):
    applied = db.scalar(select(OpportunityApplication).where(OpportunityApplication.opportunity_id == row.id, OpportunityApplication.alumni_id == user_id)) is not None
    return {"id": row.id, "title": row.title, "company": row.company, "description": row.description, "location": row.location, "employment_type": row.employment_type, "created_at": row.created_at, "applied": applied}

@app.get("/api/opportunities")
def opportunity_list(db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    return [opportunity_public(row, user.id, db) for row in db.scalars(select(Opportunity).order_by(Opportunity.created_at.desc())).all()]

@app.post("/api/opportunities", status_code=status.HTTP_201_CREATED)
def create_opportunity(data: OpportunityIn, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    row = Opportunity(title=data.title.strip(), company=data.company.strip(), description=data.description.strip(), location=data.location.strip(), employment_type=data.employment_type.strip(), created_by=user.id)
    db.add(row); db.commit(); db.refresh(row)
    return opportunity_public(row, user.id, db)

@app.post("/api/opportunities/{opportunity_id}/apply")
def apply_opportunity(opportunity_id: int, data: ApplicationIn, db: Session=Depends(db_session), user: Alumni=Depends(current_user)):
    row = db.get(Opportunity, opportunity_id)
    if not row: raise HTTPException(404, "Opportunity not found")
    if db.scalar(select(OpportunityApplication).where(OpportunityApplication.opportunity_id == opportunity_id, OpportunityApplication.alumni_id == user.id)):
        raise HTTPException(409, "You have already applied for this opportunity")
    db.add(OpportunityApplication(opportunity_id=opportunity_id, alumni_id=user.id, note=data.note.strip()))
    db.commit(); return opportunity_public(row, user.id, db)
@app.post("/api/admin/users/{alumni_id}/password-reset")
def admin_issue_reset(alumni_id: int, db: Session=Depends(db_session), admin: Alumni=Depends(admin_only)):
    """Issues a one-time reset token the administrator hands to the member directly, so a
    forgotten password can be fixed with no mail service at all. The administrator never
    sees or chooses the password: the member sets it from the link. Only the SHA-256 of
    the token is stored, exactly as for an emailed link."""
    member = db.get(Alumni, alumni_id)
    if not member: raise HTTPException(404, "Alumni profile not found")
    for row in db.scalars(select(PasswordReset).where(PasswordReset.alumni_id == member.id, PasswordReset.used_at.is_(None))).all():
        row.used_at = datetime.now(timezone.utc)
    raw = secrets.token_urlsafe(32)
    expires = datetime.now(timezone.utc) + timedelta(minutes=RESET_TOKEN_TTL_MINUTES)
    db.add(PasswordReset(alumni_id=member.id, token_hash=hash_token(raw), expires_at=expires))
    for req in db.scalars(select(ResetRequest).where(ResetRequest.alumni_id == member.id, ResetRequest.handled_at.is_(None))).all():
        req.handled_at = datetime.now(timezone.utc)
    db.commit()
    logger.info("Administrator %s issued a reset link for alumni %s", admin.id, member.id)
    return {"token": raw, "expires_at": expires, "expires_in_minutes": RESET_TOKEN_TTL_MINUTES,
            "member": {"id": member.id, "name": member.name, "email": member.email}}

@app.get("/api/admin/reset-requests")
def admin_reset_requests(db: Session=Depends(db_session), admin: Alumni=Depends(admin_only)):
    rows = db.execute(select(ResetRequest, Alumni).join(Alumni, Alumni.id == ResetRequest.alumni_id)
                      .where(ResetRequest.handled_at.is_(None)).order_by(ResetRequest.created_at)).all()
    return [{"id": r.id, "requested_at": r.created_at,
             "member": {"id": a.id, "name": a.name, "email": a.email, "batch_year": a.batch_year}} for r, a in rows]

@app.post("/api/admin/reset-requests/{request_id}/dismiss")
def admin_dismiss_reset_request(request_id: int, db: Session=Depends(db_session), admin: Alumni=Depends(admin_only)):
    row = db.get(ResetRequest, request_id)
    if not row: raise HTTPException(404, "Request not found")
    row.handled_at = datetime.now(timezone.utc); db.commit()
    return {"ok": True}

def rate(part: int, whole: int) -> Optional[float]:
    return round(100 * part / whole, 1) if whole else None

@app.get("/api/analytics")
def analytics(db: Session=Depends(db_session), admin: Alumni=Depends(admin_only)):
    """Employment figures for the alumni community.

    Two denominators are reported separately and never merged. `respondents` are members
    who answered the employment question; the employment rate is a share of them. Members
    who have not answered are reported as unknown, never folded in as unemployed - doing
    that would report a made-up number as a measurement."""
    people = db.scalars(select(Alumni)).all()
    total = len(people)
    respondents = [a for a in people if a.employment_status in EMPLOYMENT_LABELS]
    in_work = [a for a in respondents if a.employment_status in IN_WORK]

    def group(key):
        buckets = {}
        for a in people:
            label = key(a)
            if label is None: continue
            row = buckets.setdefault(label, {"members": 0, "respondents": 0, "in_work": 0})
            row["members"] += 1
            if a.employment_status in EMPLOYMENT_LABELS:
                row["respondents"] += 1
                if a.employment_status in IN_WORK: row["in_work"] += 1
        return [{"label": str(label), "members": v["members"], "respondents": v["respondents"],
                 "in_work": v["in_work"], "employment_rate": rate(v["in_work"], v["respondents"])}
                for label, v in sorted(buckets.items(), key=lambda kv: str(kv[0]))]

    def tally(key, limit=5):
        counts = {}
        for a in people:
            value = (key(a) or "").strip()
            if value: counts[value] = counts.get(value, 0) + 1
        return [{"label": k, "count": v} for k, v in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:limit]]

    return {
        "members": total,
        "respondents": len(respondents),
        "response_rate": rate(len(respondents), total),
        "in_work": len(in_work),
        "employment_rate": rate(len(in_work), len(respondents)),
        "unknown": total - len(respondents),
        "breakdown": [{"status": key, "label": EMPLOYMENT_LABELS[key],
                       "count": sum(1 for a in respondents if a.employment_status == key),
                       "share": rate(sum(1 for a in respondents if a.employment_status == key), len(respondents))}
                      for key in EMPLOYMENT_STATUSES],
        "by_batch": group(lambda a: a.batch_year),
        "by_program": group(lambda a: a.degree),
        "by_campus": group(lambda a: a.campus),
        "top_employers": tally(lambda a: a.company),
        "top_locations": tally(lambda a: a.location),
        "job_title_recorded": sum(1 for a in people if (a.job_title or "").strip()),
        # Reported so the figures above are not read as more than they are.
        "modelling": {"respondents": len(respondents), "threshold": 100,
                      "ready": len(respondents) >= 100},
    }

@app.get("/api/admin/report")
def admin_report(db: Session=Depends(db_session), admin: Alumni=Depends(admin_only)):
    """Every member's full record for the printable report. Admin only; passwords and
    credentials are never included (private() does not carry them)."""
    people = db.scalars(select(Alumni).order_by(Alumni.batch_year.desc().nulls_last(), Alumni.name)).all()
    return {"generated_at": datetime.now(timezone.utc), "members": [private(a) for a in people]}
@app.get("/api/admin/batches")
def admin_batches(db: Session=Depends(db_session), admin: Alumni=Depends(admin_only)):
    rows = db.execute(
        select(Alumni.batch_year, func.count(Alumni.id))
        .where(Alumni.batch_year.is_not(None))
        .group_by(Alumni.batch_year).order_by(Alumni.batch_year.desc())
    ).all()
    unassigned = db.scalar(select(func.count(Alumni.id)).where(Alumni.batch_year.is_(None))) or 0
    return {"batches": [{"year": year, "member_count": count, "mine": year == admin.batch_year} for year, count in rows],
            "without_batch": unassigned}

@app.delete("/api/admin/batches/{year}")
def admin_delete_batch(year: int, confirm: int = 0, db: Session=Depends(db_session), admin: Alumni=Depends(admin_only)):
    """Removes every member of a graduating year. The acting administrator is never
    deleted, even when they belong to the batch: an administrator who deletes their own
    account locks themselves out, and this app has no way to appoint a new one."""
    if confirm != year:
        raise HTTPException(400, "Confirm the deletion by repeating the batch year")
    ids = list(db.scalars(select(Alumni.id).where(Alumni.batch_year == year, Alumni.id != admin.id)).all())
    if not ids:
        return {"year": year, "deleted": 0, "kept_self": admin.batch_year == year, "names": []}
    names = list(db.scalars(select(Alumni.name).where(Alumni.id.in_(ids))).all())

    # Dependent rows first: the content these members own, then the rows that merely
    # reference them. Postgres would refuse the delete otherwise.
    group_ids = list(db.scalars(select(Group.id).where(Group.owner_id.in_(ids))).all())
    event_ids = list(db.scalars(select(Event.id).where(Event.created_by.in_(ids))).all())
    opp_ids = list(db.scalars(select(Opportunity.id).where(Opportunity.created_by.in_(ids))).all())
    for row in db.scalars(select(GroupPost).where(or_(GroupPost.author_id.in_(ids), GroupPost.group_id.in_(group_ids) if group_ids else False))).all(): db.delete(row)
    for row in db.scalars(select(GroupMembership).where(or_(GroupMembership.alumni_id.in_(ids), GroupMembership.group_id.in_(group_ids) if group_ids else False))).all(): db.delete(row)
    for row in db.scalars(select(EventRsvp).where(or_(EventRsvp.alumni_id.in_(ids), EventRsvp.event_id.in_(event_ids) if event_ids else False))).all(): db.delete(row)
    for row in db.scalars(select(OpportunityApplication).where(or_(OpportunityApplication.alumni_id.in_(ids), OpportunityApplication.opportunity_id.in_(opp_ids) if opp_ids else False))).all(): db.delete(row)
    db.flush()
    for row in db.scalars(select(Group).where(Group.id.in_(group_ids))).all() if group_ids else []: db.delete(row)
    for row in db.scalars(select(Event).where(Event.id.in_(event_ids))).all() if event_ids else []: db.delete(row)
    for row in db.scalars(select(Opportunity).where(Opportunity.id.in_(opp_ids))).all() if opp_ids else []: db.delete(row)
    for row in db.scalars(select(Message).where(or_(Message.sender_id.in_(ids), Message.recipient_id.in_(ids)))).all(): db.delete(row)
    for row in db.scalars(select(Connection).where(or_(Connection.requester_id.in_(ids), Connection.recipient_id.in_(ids)))).all(): db.delete(row)
    for row in db.scalars(select(PasswordReset).where(PasswordReset.alumni_id.in_(ids))).all(): db.delete(row)
    db.flush()
    for row in db.scalars(select(Alumni).where(Alumni.id.in_(ids))).all(): db.delete(row)
    db.commit()
    return {"year": year, "deleted": len(ids), "kept_self": admin.batch_year == year, "names": names}

@app.get("/api/admin/overview")
def admin_overview(db: Session=Depends(db_session), _: Alumni=Depends(admin_only)):
    people=db.scalars(select(Alumni)).all()
    return {"total_profiles":len(people),"employment_confirmed":sum(bool(x.job_title) for x in people),"recent": [public(x) for x in people[-10:]]}
