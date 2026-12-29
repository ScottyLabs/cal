import datetime
import secrets
from typing import List, Optional
from zoneinfo import ZoneInfo

from sqlalchemy import (
    ARRAY,
    BigInteger,
    Boolean,
    CheckConstraint,
    ColumnElement,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Identity,
    Index,
    Integer,
    LargeBinary,
    PrimaryKeyConstraint,
    SmallInteger,
    Text,
    UniqueConstraint,
    and_,
    case,
    func,
    literal_column,
    or_,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.hybrid import hybrid_property
from sqlalchemy.orm import (
    Mapped,
    mapped_column,
    query_expression,
    relationship,
    validates,
)

from app.models.enums import FrequencyType, RecurrenceType
from app.services.db import Base

# What does not say when it ends is on for so long.
AN_HOUR = datetime.timedelta(hours=1)


class Timed:
    """What has a start and an end. Without a known end that is the start."""

    start_datetime: Mapped[datetime.datetime]
    end_datetime: Mapped[datetime.datetime]

    @hybrid_property
    def over_at(self) -> datetime.datetime:
        """To ask whether it is over. To show, there is only `end_datetime`."""
        start, end = self.start_datetime, self.end_datetime
        return end if end > start else start + AN_HOUR

    @over_at.inplace.expression
    @classmethod
    def _over_at(cls) -> ColumnElement[datetime.datetime]:
        start, end = cls.start_datetime, cls.end_datetime
        return case((end > start, end), else_=start + AN_HOUR)


class AgentRun(Base):
    """One time that a source was read. A run that failed or was killed is taken up again, so a job has at most one that is not finished."""

    __tablename__ = "agent_runs"
    __table_args__ = (
        Index(
            "agent_runs_unfinished_key",
            "agent_version",
            unique=True,
            postgresql_where=text("finished_at IS NULL"),
        ).ddl_if(dialect="postgresql"),
        Index(
            "agent_runs_agent_version_finished_at_idx", "agent_version", "finished_at"
        ),
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )

    # The name of the job.
    agent_version: Mapped[str] = mapped_column(Text)

    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    finished_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    # Nobody else takes it up before this. Whoever works on it keeps moving it.
    claimed_until: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    # Why the last try failed.
    error: Mapped[Optional[str]] = mapped_column(Text)
    # "found", "new", "changed", "gone" and "seconds", or "unchanged".
    numbers: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'"))

    events: Mapped[list["Event"]] = relationship("Event", back_populates="agent_run")

    def count(self, **numbers: int) -> None:
        so_far = self.numbers or {}
        added = {name: so_far.get(name, 0) + n for name, n in numbers.items()}
        self.numbers = {**so_far, **added}


class ScrapePage(Base):
    """The last copy of a page that a job read. With it a run that was killed goes on where it was, and the next one sees that nothing changed."""

    __tablename__ = "scrape_pages"

    job: Mapped[str] = mapped_column(Text, primary_key=True)
    address: Mapped[str] = mapped_column(Text, primary_key=True)
    body: Mapped[bytes] = mapped_column(LargeBinary)
    content_type: Mapped[Optional[str]] = mapped_column(Text)
    etag: Mapped[Optional[str]] = mapped_column(Text)
    last_modified: Mapped[Optional[str]] = mapped_column(Text)
    # Nothing if it has to be asked for again.
    read_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    # When this body was last saved into the other tables, and a hash of the code that did it.
    saved_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    saved_with: Mapped[Optional[str]] = mapped_column(Text)


class Organization(Base):
    __tablename__ = "organizations"
    __table_args__ = (
        # PrimaryKeyConstraint('id', name='organizations_pkey'),
        UniqueConstraint("name", name="organizations_name_key"),
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    # Two people can have the same name, so for a person this is "person 12" and `person_name` is what `name` says.
    unique_name: Mapped[str] = mapped_column("name", Text)
    person_name: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    # What kind of club it is, as TartanConnect names it.
    tags: Mapped[Optional[list]] = mapped_column(ARRAY(Text()))
    description: Mapped[Optional[str]] = mapped_column(Text)
    type: Mapped[Optional[str]] = mapped_column(Text)
    website: Mapped[Optional[str]] = mapped_column(Text)
    # Where someone new joins or gets in touch.
    join_url: Mapped[Optional[str]] = mapped_column(Text)
    logo_url: Mapped[Optional[str]] = mapped_column(Text)
    # Only there with with_managed().
    is_managed: Mapped[Optional[bool]] = query_expression()

    admins: Mapped[List["Admin"]] = relationship("Admin", back_populates="org")
    courses: Mapped[List["Course"]] = relationship("Course", back_populates="org")
    categories: Mapped[List["Category"]] = relationship(
        "Category", back_populates="org"
    )
    events: Mapped[List["Event"]] = relationship("Event", back_populates="org")
    event_occurrences: Mapped[List["EventOccurrence"]] = relationship(
        "EventOccurrence", back_populates="org"
    )
    schedule_orgs: Mapped[List["ScheduleOrg"]] = relationship(
        "ScheduleOrg", back_populates="org"
    )
    calendar_sources: Mapped[List["CalendarSource"]] = relationship(
        "CalendarSource", back_populates="org"
    )

    @hybrid_property
    def name(self) -> str:
        return self.person_name or self.unique_name

    @name.inplace.setter
    def _set_name(self, value: str) -> None:
        self.unique_name = value

    @name.inplace.expression
    @classmethod
    def _name_expression(cls):
        return func.coalesce(cls.person_name, cls.unique_name)


class Course(Base):
    __tablename__ = "courses"
    __table_args__ = (
        UniqueConstraint("course_number", name="courses_course_number_key"),
        ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            ondelete="CASCADE",
            name="courses_org_id_fkey",
        ),
        # PrimaryKeyConstraint('id', name='courses_pkey')
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    course_number: Mapped[str] = mapped_column(Text)
    # Sections whose time is not known yet, with their campus: {"Spring_27": {"B": "Pittsburgh, Pennsylvania"}}
    untimed: Mapped[Optional[dict]] = mapped_column(JSONB(none_as_null=True))
    course_name: Mapped[str] = mapped_column(Text)
    org_id: Mapped[int] = mapped_column(BigInteger)
    semesters: Mapped[Optional[list]] = mapped_column(ARRAY(Text()))
    # From CMU Courses, each empty when it does not say: {"units": "9 or 12 units", "description": "...", "prerequisites": "15-112 or 02-120", "corequisites": "21-127"}
    about: Mapped[Optional[dict]] = mapped_column(JSONB(none_as_null=True))
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )

    org: Mapped["Organization"] = relationship("Organization", back_populates="courses")


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("oidc_sub", name="users_oidc_sub_key"),
        UniqueConstraint("andrew_id", name="users_andrew_id_key"),
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    email: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    # Keycloak `sub` claim, set on the user's first Keycloak login.
    oidc_sub: Mapped[Optional[str]] = mapped_column(Text)
    # Set at sign-in. `email` can be an alias like first.last@cmu.edu.
    andrew_id: Mapped[Optional[str]] = mapped_column(Text)
    fname: Mapped[Optional[str]] = mapped_column(Text)
    lname: Mapped[Optional[str]] = mapped_column(Text)
    calendar_id: Mapped[Optional[str]] = mapped_column(Text)
    # The ids of the calendars in Google whose events they want to see here. Without a choice that is the primary one.
    google_shown: Mapped[Optional[list[str]]] = mapped_column(
        JSONB(none_as_null=True), deferred=True
    )
    # Set while their Google calendar is written, see begin_sync().
    syncing_since: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime(True), deferred=True
    )
    # Something changed since that began, so it goes around once more.
    sync_again: Mapped[bool] = mapped_column(
        Boolean, server_default=text("false"), deferred=True
    )
    # The emails that someone can turn off, see SWITCHES: what they go to tomorrow, their week, and how many come to what they host.
    email_reminders: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    email_week: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    email_counts: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))

    admins: Mapped[List["Admin"]] = relationship("Admin", back_populates="user")
    schedules: Mapped[List["Schedule"]] = relationship(
        "Schedule", back_populates="user"
    )
    synced_events: Mapped[List["SyncedEvent"]] = relationship(
        "SyncedEvent", back_populates="user"
    )
    user_saved_events: Mapped[List["UserSavedEvent"]] = relationship(
        "UserSavedEvent", back_populates="user"
    )


class DeletedAccount(Base):
    """So that a device where someone is still signed in does not make their account again. When they sign in again, this is deleted."""

    __tablename__ = "deleted_accounts"

    # A hash of the `sub` of their Keycloak account.
    who: Mapped[str] = mapped_column(Text, primary_key=True)
    at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=func.now()
    )


class Admin(Base):
    __tablename__ = "admins"
    __table_args__ = (
        ForeignKeyConstraint(
            ["category_id"],
            ["categories.id"],
            ondelete="CASCADE",
            name="admins_category_id_fkey",
        ),
        ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            ondelete="CASCADE",
            name="admins_org_id_fkey",
        ),
        ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE", name="admins_user_id_fkey"
        ),
        PrimaryKeyConstraint("user_id", "org_id", name="admins_pkey"),
    )

    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    org_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    role: Mapped[Optional[str]] = mapped_column(Text)
    category_id: Mapped[Optional[int]] = mapped_column(BigInteger)

    category: Mapped[Optional["Category"]] = relationship(
        "Category", back_populates="admins"
    )
    org: Mapped["Organization"] = relationship("Organization", back_populates="admins")
    user: Mapped["User"] = relationship("User", back_populates="admins")


class Category(Base):
    __tablename__ = "categories"
    __table_args__ = (
        ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            ondelete="CASCADE",
            name="Category_org_id_fkey",
        ),
        # PrimaryKeyConstraint('id', name='Category_pkey')
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    name: Mapped[str] = mapped_column(Text)
    org_id: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )

    org: Mapped["Organization"] = relationship(
        "Organization", back_populates="categories"
    )
    admins: Mapped[List["Admin"]] = relationship("Admin", back_populates="category")
    events: Mapped[List["Event"]] = relationship("Event", back_populates="category")
    event_occurrences: Mapped[List["EventOccurrence"]] = relationship(
        "EventOccurrence", back_populates="category"
    )
    calendar_sources: Mapped[List["CalendarSource"]] = relationship(
        "CalendarSource", back_populates="category"
    )


class CalendarSource(Base):
    __tablename__ = "calendar_sources"
    __table_args__ = (
        UniqueConstraint(
            "category_id", "url", name="calendar_sources_category_url_key"
        ),
        ForeignKeyConstraint(
            ["category_id"],
            ["categories.id"],
            ondelete="CASCADE",
            name="calendar_sources_category_id_fkey",
        ),
        ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            ondelete="CASCADE",
            name="calendar_sources_org_id_fkey",
        ),
        # PrimaryKeyConstraint('id', name='calendar_sources_pkey')
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    # ownership
    category_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    org_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    fetch_interval_seconds: Mapped[int] = mapped_column(
        BigInteger, server_default=text("'21600'::bigint")
    )
    last_fetched_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    last_sync_status: Mapped[Optional[str]] = mapped_column(Text)
    last_error: Mapped[Optional[str]] = mapped_column(Text)
    next_due_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    # Of a web page: the version of its text, and what the AI found in it.
    page: Mapped[Optional[dict]] = mapped_column(JSONB)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    created_by_user_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    events: Mapped[List["Event"]] = relationship(
        "Event",
        back_populates="calendar_source",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    category: Mapped["Category"] = relationship(
        "Category", back_populates="calendar_sources"
    )
    org: Mapped["Organization"] = relationship(
        "Organization", back_populates="calendar_sources"
    )


class Schedule(Base):
    __tablename__ = "schedules"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE", name="schedules_user_id_fkey"
        ),
        # PrimaryKeyConstraint('id', name='schedules_pkey')
        Index("schedules_user_semester_key", "user_id", "semester", unique=True),
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    user_id: Mapped[int] = mapped_column(BigInteger)
    name: Mapped[Optional[str]] = mapped_column(Text)
    # "Spring_27". A person has one for each semester. Those without one are from before that, and nobody sees them.
    semester: Mapped[Optional[str]] = mapped_column(Text)
    # In the address of its feed, for other calendar apps. Whoever has it can read the schedule. It goes on to the schedule of the next semester.
    feed_token: Mapped[Optional[str]] = mapped_column(Text, unique=True)
    # What to ask the person until they finish or skip it: "first" for all of setup, "term" for the courses of a new semester.
    setup: Mapped[Optional[str]] = mapped_column(Text)

    user: Mapped["User"] = relationship("User", back_populates="schedules")
    schedule_orgs: Mapped[List["ScheduleOrg"]] = relationship(
        "ScheduleOrg",
        back_populates="schedule",
        cascade="all, delete-orphan",
        order_by="(ScheduleOrg.created_at, ScheduleOrg.org_id)",
    )


class SyncedEvent(Base):
    __tablename__ = "synced_events"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            onupdate="CASCADE",
            ondelete="CASCADE",
            name="synced_events_user_id_fkey",
        ),
        # PrimaryKeyConstraint('id', name='synced_events_pkey')
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    local_event_id: Mapped[str] = mapped_column(Text)
    google_event_id: Mapped[str] = mapped_column(Text)
    # Of the copy Google has, to see when ours has changed.
    fingerprint: Mapped[Optional[str]] = mapped_column(Text)
    start: Mapped[str] = mapped_column(Text)
    synced_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    user_id: Mapped[int] = mapped_column(BigInteger)
    title: Mapped[Optional[str]] = mapped_column(Text)
    end: Mapped[Optional[str]] = mapped_column(Text)

    user: Mapped["User"] = relationship("User", back_populates="synced_events")


class Event(Timed, Base):
    __tablename__ = "events"
    __table_args__ = (
        ForeignKeyConstraint(
            ["calendar_source_id"],
            ["calendar_sources.id"],
            ondelete="SET NULL",
            name="events_calendar_source_id_fkey",
        ),
        ForeignKeyConstraint(
            ["category_id"],
            ["categories.id"],
            ondelete="CASCADE",
            name="events_category_id_fkey",
        ),
        ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            ondelete="CASCADE",
            name="events_org_id_fkey",
        ),
        ForeignKeyConstraint(
            ["agent_run_id"],
            ["agent_runs.id"],
            ondelete="CASCADE",
            name="events_agent_run_id_fkey",
        ),
        CheckConstraint(
            "kind IN ('class', 'evening', 'exam', 'event')", name="events_kind_check"
        ),
        # Dedupe SOC events only
        UniqueConstraint(
            "org_id",
            "title",
            "semester",
            "start_datetime",
            "end_datetime",
            "location",
            name="events_unique_soc",
        ),
        # Hard guarantee for ICS imports
        UniqueConstraint(
            "calendar_source_id", "ical_uid", name="events_unique_calendar_uid"
        ),
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    title: Mapped[str] = mapped_column(Text)
    start_datetime: Mapped[datetime.datetime] = mapped_column(DateTime(True))
    end_datetime: Mapped[datetime.datetime] = mapped_column(DateTime(True))
    is_all_day: Mapped[bool] = mapped_column(Boolean)
    event_timezone: Mapped[str] = mapped_column(Text, nullable=False)
    location: Mapped[str] = mapped_column(Text)
    # Of a class, whose location is only the campus. Rooms are for people from CMU, so only a signed-in person may get one.
    room: Mapped[Optional[str]] = mapped_column(Text)
    # Can be UNKOWN but not null
    semester: Mapped[str] = mapped_column(Text)
    user_edited: Mapped[Optional[list]] = mapped_column(ARRAY(BigInteger()))
    org_id: Mapped[int] = mapped_column(BigInteger)
    category_id: Mapped[int] = mapped_column(BigInteger)
    calendar_source_id: Mapped[Optional[int]] = mapped_column(
        BigInteger, nullable=True, index=True
    )
    agent_run_id: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)

    description: Mapped[Optional[str]] = mapped_column(Text)
    # As its source says: "Open to all students. No membership required." and ["Music", "Free Food"].
    audience: Mapped[Optional[str]] = mapped_column(Text)
    topics: Mapped[Optional[list[str]]] = mapped_column(ARRAY(Text))
    # The place that its text names, for an event whose source does not say where it is. It is a reading and never a fact, see place_in_text().
    place_in_text: Mapped[Optional[str]] = mapped_column(Text)
    source_url: Mapped[Optional[str]] = mapped_column(Text)
    # Of an online meeting, from a linked calendar. Only for those who go and those who hold it.
    meeting_url: Mapped[Optional[str]] = mapped_column(Text)
    # "class" for a class section, "evening" for one of a lecture that is probably only for exams, "exam" for a final exam, and "event" for all others.
    kind: Mapped[str] = mapped_column(Text, server_default=text("'event'"))
    # When the first list was made that no longer had it. One list can be wrong, the next one decides.
    missing_since: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    # Its link on another site that lists it too, which has it when this one drops it.
    also_at: Mapped[Optional[str]] = mapped_column(Text)
    last_updated_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    ical_uid: Mapped[Optional[str]] = mapped_column(Text)
    # Going is signing up: the people who run the host see who goes.
    guest_list: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    # On each date. Who signs up after them waits for someone to leave.
    spots: Mapped[Optional[int]] = mapped_column(Integer)
    # How many minutes before each date starts, on the clock of the event. None for no deadline, below zero for one after the start.
    signup_minutes: Mapped[Optional[int]] = mapped_column(Integer)
    # Where to sign up, if not here.
    signup_url: Mapped[Optional[str]] = mapped_column(Text)
    # The same as its source says it. What is set here counts more, see signup_link.
    source_signup_url: Mapped[Optional[str]] = mapped_column(Text)
    # What people are asked when they sign up, see models/questions.py.
    questions: Mapped[Optional[list[dict]]] = mapped_column(JSONB(none_as_null=True))
    # Or only for people with the link. listed_for() says who still finds it.
    is_listed: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    # Which of the POSTERS the host picked. Without one it follows from the title.
    poster: Mapped[Optional[int]] = mapped_column(SmallInteger)
    # The first event that this one goes on with, see models/goes_on.py. There may be no such event any more, but links to it are around.
    follows_id: Mapped[Optional[int]] = mapped_column(BigInteger, index=True)
    # In the address of the poster that the host uploaded: "1b3a2f-Xy12Ab_4", the color of its edge and a secret. Another picture has another one, so that each can be kept for good.
    picture: Mapped[Optional[str]] = mapped_column(Text)
    # What makes the link of an event that is not listed impossible to guess. Once made it stays, so that its link works again whenever it is not listed.
    link_key: Mapped[Optional[str]] = mapped_column(Text)

    calendar_source: Mapped[Optional["CalendarSource"]] = relationship(
        "CalendarSource", back_populates="events"
    )
    category: Mapped["Category"] = relationship("Category", back_populates="events")
    org: Mapped["Organization"] = relationship("Organization", back_populates="events")
    # models/hosts.py says who holds it.
    second: Mapped[Optional["EventHost"]] = relationship(
        "EventHost", back_populates="event", passive_deletes=True
    )
    agent_run: Mapped[Optional["AgentRun"]] = relationship(
        "AgentRun", back_populates="events"
    )
    event_occurrences: Mapped[List["EventOccurrence"]] = relationship(
        "EventOccurrence", back_populates="event", passive_deletes=True
    )
    recurrence_rules: Mapped[List["RecurrenceRule"]] = relationship(
        "RecurrenceRule", back_populates="event", passive_deletes=True
    )
    user_saved_events: Mapped[List["UserSavedEvent"]] = relationship(
        "UserSavedEvent", back_populates="event", passive_deletes=True
    )

    @validates("is_listed")
    def _make_key(self, _name: str, is_listed: bool) -> bool:
        if not is_listed and not self.link_key:
            self.link_key = secrets.token_hex(8)
        return is_listed

    @property
    def key(self) -> str | None:
        """What its link needs, see can_open() in utils/auth.py. Only for who may open it."""
        return None if self.is_listed else self.link_key

    @hybrid_property
    def is_class(self) -> bool:
        """Or a final exam. Both come from the university, and nobody changes them here."""
        return self.kind != "event"

    @property
    def signup_link(self) -> str | None:
        """Where people sign up, if that is not here. Someone can say here, with an empty `signup_url`, that they need not."""
        if self.guest_list:
            return None
        link = self.source_signup_url if self.signup_url is None else self.signup_url
        return link or None

    def closes_for(self, start: datetime.datetime) -> datetime.datetime | None:
        """When the sign-ups for the date that starts then close."""
        if self.signup_minutes is None:
            return None
        there = start.astimezone(ZoneInfo(self.event_timezone))
        return there - datetime.timedelta(minutes=self.signup_minutes)

    def as_dict(self):
        """For who can edit it. Without the room, which the public event page must not show, and the kind, which is the same for all that can be changed."""
        columns = {
            c.name: getattr(self, c.name)
            for c in self.__table__.columns
            if c.name not in ("room", "kind", "link_key", "source_signup_url")
        }
        closes = self.closes_for(self.start_datetime)
        return {
            **columns,
            "signup_url": self.signup_link,
            "signup_closes": closes,
            "key": self.key,
        }


class EventHost(Base):
    """The second host of an event. It is asked first, and holds the event together with the first one once it has agreed."""

    __tablename__ = "event_hosts"
    __table_args__ = (
        ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            ondelete="CASCADE",
            name="event_hosts_event_id_fkey",
        ),
        ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            ondelete="CASCADE",
            name="event_hosts_org_id_fkey",
        ),
        Index("event_hosts_org_id_idx", "org_id"),
        Index("event_hosts_andrew_id_idx", "andrew_id"),
        CheckConstraint(
            "org_id IS NOT NULL OR (andrew_id IS NOT NULL AND NOT agreed)",
            name="event_hosts_who_check",
        ),
    )

    event_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    # Of a person only once they agree. Until then there is just what the first host typed.
    org_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    andrew_id: Mapped[Optional[str]] = mapped_column(Text)
    agreed: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))

    event: Mapped["Event"] = relationship("Event", back_populates="second")
    org: Mapped[Optional["Organization"]] = relationship("Organization")


class ScheduleOrg(Base):
    __tablename__ = "schedule_orgs"
    __table_args__ = (
        ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            ondelete="CASCADE",
            name="schedule_orgs_org_id_fkey",
        ),
        ForeignKeyConstraint(
            ["schedule_id"],
            ["schedules.id"],
            ondelete="CASCADE",
            name="schedule_orgs_schedule_id_fkey",
        ),
        PrimaryKeyConstraint("schedule_id", "org_id", name="schedule_orgs_pkey"),
    )

    schedule_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    org_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    # The class sections picked by semester: {"Spring_27": ["Lec 1", "A"]}. An empty list means not taken. Names, because the weekly import can replace the events.
    sections: Mapped[Optional[dict]] = mapped_column(JSONB)

    org: Mapped["Organization"] = relationship(
        "Organization", back_populates="schedule_orgs"
    )
    schedule: Mapped["Schedule"] = relationship(
        "Schedule", back_populates="schedule_orgs"
    )


class EventOccurrence(Timed, Base):
    __tablename__ = "event_occurrences"
    __table_args__ = (
        ForeignKeyConstraint(
            ["category_id"],
            ["categories.id"],
            ondelete="CASCADE",
            name="event_occurrences_category_id_fkey",
        ),
        ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            ondelete="CASCADE",
            name="event_occurrences_event_id_fkey",
        ),
        Index("event_occurrences_event_id_idx", "event_id"),
        Index(
            "event_occurrences_org_id_start_datetime_idx", "org_id", "start_datetime"
        ),
        # For is_on().
        Index(
            "event_occurrences_during_idx",
            text(
                "tstzrange(start_datetime, greatest(start_datetime, end_datetime), '[]')"
            ),
            postgresql_using="gist",
        ).ddl_if(dialect="postgresql"),
        ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            ondelete="CASCADE",
            name="event_occurrences_org_id_fkey",
        ),
        # PrimaryKeyConstraint('id', name='event_occurrences_pkey')
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    start_datetime: Mapped[datetime.datetime] = mapped_column(DateTime(True))
    end_datetime: Mapped[datetime.datetime] = mapped_column(DateTime(True))
    # When it would have been, for people who wanted to go before it moved.
    moved_from: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    # What the host said about that.
    moved_message: Mapped[Optional[str]] = mapped_column(Text)
    location: Mapped[str] = mapped_column(Text)
    is_all_day: Mapped[bool] = mapped_column(Boolean)
    user_edited: Mapped[Optional[list]] = mapped_column(ARRAY(BigInteger()))
    event_id: Mapped[int] = mapped_column(BigInteger)
    event_saved_at: Mapped[datetime.datetime] = mapped_column(DateTime(True))
    title: Mapped[str] = mapped_column(Text)
    org_id: Mapped[int] = mapped_column(BigInteger)
    category_id: Mapped[int] = mapped_column(BigInteger)
    recurrence: Mapped[RecurrenceType] = mapped_column(
        Enum(RecurrenceType, name="recurrence_type", create_type=False)
    )
    description: Mapped[Optional[str]] = mapped_column(Text)
    source_url: Mapped[Optional[str]] = mapped_column(Text)

    category: Mapped["Category"] = relationship(
        "Category", back_populates="event_occurrences"
    )
    event: Mapped["Event"] = relationship("Event", back_populates="event_occurrences")
    org: Mapped["Organization"] = relationship(
        "Organization", back_populates="event_occurrences"
    )

    @classmethod
    def is_on(cls, first: datetime.datetime, last: datetime.datetime):
        """Whether it is on at some time from `first` up to `last`."""
        start, end = cls.start_datetime, cls.end_datetime
        during = func.tstzrange(
            start, func.greatest(start, end), literal_column("'[]'")
        )
        return and_(
            # Found with the index. It has what ends just when `first` begins too.
            during.op("&&")(func.tstzrange(first, last)),
            # An event with no length is on the day it starts.
            or_(start >= first, end > first),
        )


class RecurrenceRule(Base):
    __tablename__ = "recurrence_rules"
    __table_args__ = (
        ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            ondelete="CASCADE",
            name="recurrence_rules_event_id_fkey",
        ),
        Index("recurrence_rules_event_id_idx", "event_id"),
        # PrimaryKeyConstraint('id', name='recurrence_rules_pkey')
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    event_id: Mapped[int] = mapped_column(BigInteger)
    # Without one it has no pattern, and its dates are the recurrence_rdates.
    frequency: Mapped[Optional[FrequencyType]] = mapped_column(
        Enum(FrequencyType, name="frequency_type", create_type=False)
    )
    interval: Mapped[int] = mapped_column(BigInteger)
    start_datetime: Mapped[datetime.datetime] = mapped_column(DateTime(timezone=True))
    count: Mapped[Optional[int]] = mapped_column(BigInteger)
    until: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(timezone=True))
    by_month: Mapped[Optional[int]] = mapped_column(SmallInteger)
    by_month_day: Mapped[Optional[int]] = mapped_column(SmallInteger)
    by_day: Mapped[Optional[list]] = mapped_column(ARRAY(Text()))
    last_generated_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    event: Mapped["Event"] = relationship("Event", back_populates="recurrence_rules")
    event_overrides: Mapped[List["EventOverride"]] = relationship(
        "EventOverride", back_populates="rrule"
    )
    recurrence_exdates: Mapped[List["RecurrenceExdate"]] = relationship(
        "RecurrenceExdate", back_populates="rrule"
    )
    recurrence_rdates: Mapped[List["RecurrenceRdate"]] = relationship(
        "RecurrenceRdate", back_populates="rrule"
    )


class RecurrenceExdate(Base):
    __tablename__ = "recurrence_exdates"
    __table_args__ = (
        ForeignKeyConstraint(
            ["rrule_id"],
            ["recurrence_rules.id"],
            ondelete="CASCADE",
            name="recurrence_exdates_rrule_id_fkey",
        ),
        # PrimaryKeyConstraint('id', name='recurrence_exdates_pkey')
        Index("recurrence_exdates_rrule_id_idx", "rrule_id"),
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    rrule_id: Mapped[int] = mapped_column(BigInteger)
    exdate: Mapped[datetime.datetime] = mapped_column(DateTime(True))

    rrule: Mapped["RecurrenceRule"] = relationship(
        "RecurrenceRule", back_populates="recurrence_exdates"
    )


class RecurrenceRdate(Base):
    __tablename__ = "recurrence_rdates"
    __table_args__ = (
        ForeignKeyConstraint(
            ["rrule_id"],
            ["recurrence_rules.id"],
            ondelete="CASCADE",
            name="recurrence_rdates_rrule_id_fkey",
        ),
        # PrimaryKeyConstraint('id', name='recurrence_rdates_pkey')
        Index("recurrence_rdates_rrule_id_idx", "rrule_id"),
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    rrule_id: Mapped[int] = mapped_column(BigInteger)
    rdate: Mapped[datetime.datetime] = mapped_column(DateTime(True))

    rrule: Mapped["RecurrenceRule"] = relationship(
        "RecurrenceRule", back_populates="recurrence_rdates"
    )


class EventOverride(Base):
    __tablename__ = "event_overrides"
    __table_args__ = (
        ForeignKeyConstraint(
            ["rrule_id"],
            ["recurrence_rules.id"],
            ondelete="CASCADE",
            name="event_overrides_rrule_id_fkey",
        ),
        # PrimaryKeyConstraint('id', name='event_overrides_pkey')
        Index("event_overrides_rrule_id_idx", "rrule_id"),
    )

    id: Mapped[int] = mapped_column(
        BigInteger,
        Identity(
            start=1,
            increment=1,
            minvalue=1,
            maxvalue=9223372036854775807,
            cycle=False,
            cache=1,
        ),
        primary_key=True,
    )
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    rrule_id: Mapped[int] = mapped_column(BigInteger)
    recurrence_date: Mapped[datetime.datetime] = mapped_column(DateTime(True))
    new_start: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    new_end: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    new_title: Mapped[Optional[str]] = mapped_column(Text)
    new_description: Mapped[Optional[str]] = mapped_column(Text)
    new_location: Mapped[Optional[str]] = mapped_column(Text)

    rrule: Mapped["RecurrenceRule"] = relationship(
        "RecurrenceRule", back_populates="event_overrides"
    )


class UserSavedEvent(Base):
    __tablename__ = "user_saved_events"
    __table_args__ = (
        ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            ondelete="CASCADE",
            name="user_saved_events_event_id_fkey",
        ),
        ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="CASCADE",
            name="user_saved_events_user_id_fkey",
        ),
        PrimaryKeyConstraint("user_id", "event_id", name="user_saved_events_pkey"),
        Index("user_saved_events_event_id_idx", "event_id"),
    )

    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    event_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    saved_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    # To the questions of the host, for all dates. Only its people read them.
    answers: Mapped[Optional[dict]] = mapped_column(JSONB(none_as_null=True))

    event: Mapped["Event"] = relationship("Event", back_populates="user_saved_events")
    user: Mapped["User"] = relationship("User", back_populates="user_saved_events")


class GoingDate(Base):
    """One date of an event that someone goes to although they do not go every time, or skips although they do."""

    __tablename__ = "going_dates"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="CASCADE",
            name="going_dates_user_id_fkey",
        ),
        ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            ondelete="CASCADE",
            name="going_dates_event_id_fkey",
        ),
        PrimaryKeyConstraint("user_id", "event_id", "day", name="going_dates_pkey"),
        Index("going_dates_event_id_idx", "event_id"),
    )

    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    event_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    # In the timezone of the event, so that a meeting that moves by an hour keeps its answer.
    day: Mapped[datetime.date] = mapped_column(Date, primary_key=True)
    going: Mapped[bool] = mapped_column(Boolean)
    # Their place in line. A yes to a whole event has `saved_at` for that.
    answered_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    # As in UserSavedEvent, for this date.
    answers: Mapped[Optional[dict]] = mapped_column(JSONB(none_as_null=True))


class CheckIn(Base):
    """Someone was at one date of an event, see models/check_in.py."""

    __tablename__ = "check_ins"
    __table_args__ = (
        ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            ondelete="CASCADE",
            name="check_ins_event_id_fkey",
        ),
        ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="CASCADE",
            name="check_ins_user_id_fkey",
        ),
        ForeignKeyConstraint(
            ["by_id"],
            ["users.id"],
            ondelete="SET NULL",
            name="check_ins_by_id_fkey",
        ),
        PrimaryKeyConstraint("event_id", "day", "user_id", name="check_ins_pkey"),
        Index("check_ins_user_id_idx", "user_id"),
    )

    event_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    # As in GoingDate.
    day: Mapped[datetime.date] = mapped_column(Date, primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    # The host who did it by hand.
    by_id: Mapped[Optional[int]] = mapped_column(BigInteger)


class GoingTitle(Base):
    """A meeting someone goes to every time, whose host posts each date as an event of its own with the same title."""

    __tablename__ = "going_titles"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="CASCADE",
            name="going_titles_user_id_fkey",
        ),
        ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            ondelete="CASCADE",
            name="going_titles_org_id_fkey",
        ),
        PrimaryKeyConstraint("user_id", "org_id", "title", name="going_titles_pkey"),
    )

    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    org_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    title: Mapped[str] = mapped_column(Text, primary_key=True)
    saved_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )


class AcademicDate(Base):
    """What the university says about a day, like "Spring Break" or "Drop deadline". A break has one for each of its days."""

    __tablename__ = "academic_dates"

    day: Mapped[datetime.date] = mapped_column(Date, primary_key=True)
    name: Mapped[str] = mapped_column(Text, primary_key=True)
    note: Mapped[Optional[str]] = mapped_column(Text)


class ClassDays(Base):
    """When a campus has classes in a semester, see AcademicCalendar in scraper/semester.py."""

    __tablename__ = "class_days"

    semester: Mapped[str] = mapped_column(Text, primary_key=True)
    campus: Mapped[str] = mapped_column(Text, primary_key=True)
    first_day: Mapped[datetime.date] = mapped_column(Date)
    last_day: Mapped[datetime.date] = mapped_column(Date)
    early_mini_end: Mapped[datetime.date] = mapped_column(Date)
    late_mini_start: Mapped[datetime.date] = mapped_column(Date)
    no_class: Mapped[list[datetime.date]] = mapped_column(ARRAY(Date))
    no_daytime_class: Mapped[list[datetime.date]] = mapped_column(ARRAY(Date))
    heinz_no_class: Mapped[list[datetime.date]] = mapped_column(ARRAY(Date))


class Place(Base):
    """Where on campus an event can be: a building, a room or a lawn. From CMU Maps."""

    __tablename__ = "places"

    # "DH", "DH-1212" or "CUT".
    code: Mapped[str] = mapped_column(Text, primary_key=True)
    # "building", "room" or "outdoor".
    kind: Mapped[str] = mapped_column(Text)
    # What people call it. Most rooms only have a number.
    name: Mapped[Optional[str]] = mapped_column(Text)
    # What a room is for, like "Classroom". CMU Maps does not say it for most.
    type: Mapped[Optional[str]] = mapped_column(Text)
    building: Mapped[Optional[str]] = mapped_column(Text)
    floor: Mapped[Optional[str]] = mapped_column(Text)
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    # "40.4422973,-79.943899", or nothing where CMU Maps knows no way out.
    door: Mapped[Optional[str]] = mapped_column(Text)


class Walk(Base):
    """How far it is between two buildings or outdoor places. `start` is the one that comes first in the alphabet."""

    __tablename__ = "walks"

    start: Mapped[str] = mapped_column(Text, primary_key=True)
    end: Mapped[str] = mapped_column(Text, primary_key=True)
    # Nothing if CMU Maps knows no way.
    meters: Mapped[Optional[int]] = mapped_column(BigInteger)
    asked_at: Mapped[datetime.datetime] = mapped_column(DateTime(True))


class Feedback(Base):
    __tablename__ = "feedback"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE", name="feedback_user_id_fkey"
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger)
    message: Mapped[str] = mapped_column(Text)
    page: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    # It says that an event is inappropriate or unsafe, so its hosts never hear of it.
    is_unsafe: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    # A site admin has dealt with it.
    done_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))


class EventPicture(Base):
    """The poster of an event, as its host uploaded it."""

    __tablename__ = "event_pictures"
    __table_args__ = (
        ForeignKeyConstraint(
            ["event_id"],
            ["events.id"],
            ondelete="CASCADE",
            name="event_pictures_event_id_fkey",
        ),
    )

    event_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    jpeg: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)


class Logo(Base):
    """The logo of a club, as its people uploaded it, or a copy of the one on TartanConnect. `Organization.logo_url` is where it is, or that of one that was not copied."""

    __tablename__ = "logos"
    __table_args__ = (
        ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            ondelete="CASCADE",
            name="logos_org_id_fkey",
        ),
    )

    org_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    # A copy can also be a PNG or a GIF.
    jpeg: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)


class Cancellation(Timed, Base):
    """A date that someone wanted to go to, and that was canceled since. They still see that it does not happen."""

    __tablename__ = "cancellations"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="CASCADE",
            name="cancellations_user_id_fkey",
        ),
        Index("cancellations_user_id_idx", "user_id", "start_datetime"),
        Index("cancellations_event_id_idx", "event_id"),
        Index("cancellations_follows_id_idx", "follows_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # There may be no such event any more, but links to it are around.
    event_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # The first event of its series, as in Event.follows_id, so that a link to another part of it finds this one.
    follows_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    org_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    host: Mapped[str] = mapped_column(Text, nullable=False)
    title: Mapped[str] = mapped_column(Text, nullable=False)
    location: Mapped[str] = mapped_column(Text, nullable=False)
    start_datetime: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), nullable=False
    )
    end_datetime: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), nullable=False
    )
    is_all_day: Mapped[bool] = mapped_column(Boolean, nullable=False)
    event_timezone: Mapped[str] = mapped_column(Text, nullable=False)
    # What the host said about it.
    message: Mapped[Optional[str]] = mapped_column(Text)
    # The key of the event, if it was not listed.
    link_key: Mapped[Optional[str]] = mapped_column(Text)
    # Which of our posters it had, and the one that its host uploaded, see CanceledPicture.
    poster: Mapped[Optional[int]] = mapped_column(SmallInteger)
    picture: Mapped[Optional[str]] = mapped_column(Text)


class CanceledPicture(Base):
    """An uploaded poster of what was canceled, once for all who have a Cancellation with it. That of the event goes with the event."""

    __tablename__ = "canceled_pictures"

    picture: Mapped[str] = mapped_column(Text, primary_key=True)
    jpeg: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)


class ImportBlock(Base):
    """Keeps a canceled event from coming back, see services/import_blocks.py: what its source says of it, or what it was when a person canceled it. What the people who wanted to go still see is a Cancellation."""

    __tablename__ = "import_blocks"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    # The name of the job or the calendar. None for an event that was only here.
    source: Mapped[Optional[str]] = mapped_column(Text)
    # The source itself says that it is canceled.
    says_so: Mapped[bool] = mapped_column(Boolean, nullable=False)
    # Someone had changed it here, so its source says something else.
    is_edited: Mapped[bool] = mapped_column(Boolean, nullable=False)
    said_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    org_id: Mapped[int] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(Text)
    semester: Mapped[str] = mapped_column(Text)
    start_datetime: Mapped[datetime.datetime] = mapped_column(DateTime(True))
    end_datetime: Mapped[datetime.datetime] = mapped_column(DateTime(True))
    event_timezone: Mapped[str] = mapped_column(Text)
    location: Mapped[str] = mapped_column(Text)
    source_url: Mapped[Optional[str]] = mapped_column(Text)
    ical_uid: Mapped[Optional[str]] = mapped_column(Text)


class Plan(Base):
    """An event that has no time yet. Whoever has its link says when they are free."""

    __tablename__ = "plans"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE", name="plans_user_id_fkey"
        ),
        ForeignKeyConstraint(
            ["category_id"],
            ["categories.id"],
            ondelete="CASCADE",
            name="plans_category_id_fkey",
        ),
        UniqueConstraint("token", name="plans_token_key"),
        Index("plans_user_id_idx", "user_id"),
        Index("plans_category_id_idx", "category_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    # In its link, which is all that anyone needs to see it.
    token: Mapped[str] = mapped_column(Text)
    # Who made it, and chooses the time.
    user_id: Mapped[int] = mapped_column(BigInteger)
    # Of the club or course that will hold the event. Without one, whoever made it does.
    category_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    title: Mapped[str] = mapped_column(Text)
    location: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text)
    poster: Mapped[Optional[int]] = mapped_column(SmallInteger)
    # How long the event will be.
    minutes: Mapped[int] = mapped_column(SmallInteger)
    # The days and hours that are asked about, on the clock of `event_timezone`. The hours are in minutes from midnight.
    first_day: Mapped[datetime.date] = mapped_column(Date)
    last_day: Mapped[datetime.date] = mapped_column(Date)
    day_start: Mapped[int] = mapped_column(SmallInteger)
    day_end: Mapped[int] = mapped_column(SmallInteger)
    # How it repeats, without the days, because those come with the time: {"frequency": "WEEKLY", "interval": 1, "count": null, "until": "2027-05-01T03:59:59Z", "skips_days_off": true}.
    repeats: Mapped[Optional[dict]] = mapped_column(JSONB(none_as_null=True))
    event_timezone: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    # What it became. That can be deleted since, and its page says so.
    event_id: Mapped[Optional[int]] = mapped_column(BigInteger)


class PlanAnswer(Base):
    __tablename__ = "plan_answers"
    __table_args__ = (
        ForeignKeyConstraint(
            ["plan_id"],
            ["plans.id"],
            ondelete="CASCADE",
            name="plan_answers_plan_id_fkey",
        ),
        ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="CASCADE",
            name="plan_answers_user_id_fkey",
        ),
        PrimaryKeyConstraint("plan_id", "user_id", name="plan_answers_pkey"),
        Index("plan_answers_user_id_idx", "user_id"),
    )

    plan_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    # Only what they marked: {"2027-01-19": [[540, 660]]}, in minutes from midnight. Their classes and events are read from their schedule each time.
    busy: Mapped[dict] = mapped_column(JSONB)
    # In the same form, when they are free although something of theirs is on.
    skips: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'"))
    # The days and hours that they answered about: {"2027-01-19": [540, 1320]}. Of any other time nobody learns whether they are free.
    asked: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'"))
    answered_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )


class Claim(Base):
    """Someone asks to run a host. Without an org_id the host is not here yet, and approving creates it."""

    __tablename__ = "claims"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE", name="claims_user_id_fkey"
        ),
        ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            ondelete="CASCADE",
            name="claims_org_id_fkey",
        ),
        ForeignKeyConstraint(
            ["decided_by"],
            ["users.id"],
            ondelete="SET NULL",
            name="claims_decided_by_fkey",
        ),
        Index(
            "claims_pending_org_key",
            "org_id",
            "user_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
        Index(
            "claims_pending_name_key",
            text("lower(name)"),
            "user_id",
            unique=True,
            postgresql_where=text("status = 'pending' AND org_id IS NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger)
    org_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    # Of a host that is not here yet.
    name: Mapped[Optional[str]] = mapped_column(Text)
    kind: Mapped[Optional[str]] = mapped_column(Text)
    # Who they are to the host, in their words: "president", "TA".
    note: Mapped[str] = mapped_column(Text)
    # "pending", "approved" or "declined"
    status: Mapped[str] = mapped_column(Text, server_default=text("'pending'"))
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=text("now()")
    )
    decided_by: Mapped[Optional[int]] = mapped_column(BigInteger)
    decided_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))


class Action(Base):
    """That someone did what others hear of, for the limits in models/limits.py. It stays when they delete what they made."""

    __tablename__ = "actions"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE", name="actions_user_id_fkey"
        ),
        Index("actions_user_id_idx", "user_id", "kind", "at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger)
    kind: Mapped[str] = mapped_column(Text)
    # The id of what it was about, where that matters.
    about: Mapped[Optional[int]] = mapped_column(BigInteger)
    at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=func.now()
    )


class Update(Base):
    """Something that changed for one person, written in the same transaction as the change. It has what they knew before, and models/update.py finds what is true now. The app shows it above their day, and an email is one way to deliver it."""

    __tablename__ = "updates"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE", name="updates_user_id_fkey"
        ),
        ForeignKeyConstraint(
            ["org_id"],
            ["organizations.id"],
            ondelete="CASCADE",
            name="updates_org_id_fkey",
        ),
        ForeignKeyConstraint(
            ["claim_id"],
            ["claims.id"],
            ondelete="CASCADE",
            name="updates_claim_id_fkey",
        ),
        Index("updates_user_id_idx", "user_id"),
        Index("updates_event_id_idx", "event_id"),
        Index("updates_org_id_idx", "org_id"),
        Index("updates_claim_id_idx", "claim_id"),
        Index(
            "updates_to_mail_idx",
            "ready_at",
            postgresql_where=text(
                "by_email AND emailed_at IS NULL AND seen_at IS NULL"
            ),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(BigInteger)
    # "moved", "canceled", "in" and "waiting" for a spot, "time", "message", "cohost" for a second host that joined, "answered" for the first one when it did or did not, "gone" for the hosts of an event that its source no longer has, "problem" for them when someone reports one, "host" and "claim" for what they are asked, "decided" for what they asked, "added" for the host that someone lets them run, "removed" for the guest list that a host took them off.
    kind: Mapped[str] = mapped_column(Text)
    # There may be no such event any more.
    event_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    # The date of the event, which it follows when that moves. Nothing for a request to host all of it.
    start_datetime: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    # Who is asked, or joined as a host. Not the host of a canceled event, because this is deleted with it.
    org_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    claim_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    facts: Mapped[dict] = mapped_column(JSONB, server_default=literal_column("'{}'"))
    # Until then it can be taken back, and nobody hears of it.
    ready_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=func.now()
    )
    seen_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    # Not one from before email was set up.
    by_email: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    emailed_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))


class Email(Base):
    """One email to one person, ready to be sent. services/email.py does that."""

    __tablename__ = "emails"
    __table_args__ = (
        ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE", name="emails_user_id_fkey"
        ),
        UniqueConstraint("key", name="emails_key_key"),
        Index("emails_next_try_idx", "next_try"),
        Index("emails_event_id_idx", "event_id"),
        Index("emails_user_id_idx", "user_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    # What it says and to whom, so that nothing goes twice: "claim:12:approved".
    key: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(Text)
    # Only ever a person: nothing goes to a mailbox of the team.
    user_id: Mapped[int] = mapped_column(BigInteger)
    subject: Mapped[str] = mapped_column(Text)
    # Empty once it is sent or given up.
    text: Mapped[str] = mapped_column(Text)
    html: Mapped[str] = mapped_column(Text)
    ics: Mapped[Optional[str]] = mapped_column(Text)
    event_id: Mapped[Optional[int]] = mapped_column(BigInteger)
    # What is still asked about it: the "day" of a sign-up, who gets the answer ("reply_to"), and what was "suggested".
    facts: Mapped[dict] = mapped_column(JSONB, server_default=literal_column("'{}'"))
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(True), server_default=func.now()
    )
    # Nothing when it is sent or given up.
    next_try: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    attempts: Mapped[int] = mapped_column(Integer, server_default=literal_column("0"))
    sent_at: Mapped[Optional[datetime.datetime]] = mapped_column(DateTime(True))
    error: Mapped[Optional[str]] = mapped_column(Text)
