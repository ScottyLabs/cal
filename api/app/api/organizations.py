import logging
from datetime import datetime, time, timedelta, timezone
from itertools import groupby
from zoneinfo import ZoneInfo

from flask import Blueprint, g, jsonify, request
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import selectinload

from app.models.admin import (
    create_admin,
    delete_admin,
    get_admin_by_org_and_user,
    get_admins_by_org,
)
from app.models.category import (
    create_category,
    delete_category,
    get_or_create_categories,
)
from app.models.claim import host_standing, managed_org_ids
from app.models.free_times import free_times
from app.models.going import how_events_repeat
from app.models.models import (
    Admin,
    CalendarSource,
    Category,
    Course,
    Event,
    EventOccurrence,
    Organization,
    RecurrenceRule,
)
from app.models.organization import (
    create_organization,
    get_organization_by_id,
    get_organization_by_name,
    get_orgs_by_type,
)
from app.models.schedule_sections import (
    DAYS,
    SOC_SOURCE_URL,
    current_semester,
    group_sections,
    is_current,
)
from app.models.series import group_series, weekly_hours
from app.models.user import (
    create_placeholder_user,
    get_user_by_email,
    get_user_by_id,
)
from app.services.ical import delete_events_for_calendar_source
from app.utils.about import first_sentence
from app.utils.auth import (
    CMU_EMAIL_DOMAINS,
    ORG_ROLES,
    can_edit_category,
    can_manage_org,
    current_user,
    forbidden,
    is_org_member,
    is_site_admin,
    org_admin_record,
    public,
)
from app.utils.date import DEFAULT_TZ, parse_day
from scraper.monitors.career_club.tartanconnect import BASE_URL as TARTANCONNECT_URL

log = logging.getLogger(__name__)

orgs_bp = Blueprint("orgs", __name__)

# How far back an org's events still say something about it.
RECENT = timedelta(days=180)
# Enough to see that hours are weekly in the last week of a semester.
RECENT_HELP = timedelta(weeks=5)


def event_occurrence_to_dict(occurrence: EventOccurrence):
    """Manually serialize EventOccurrence SQLAlchemy object to a dictionary."""
    return {
        "id": occurrence.id,
        "title": occurrence.title,
        "description": occurrence.description,
        "start_datetime": occurrence.start_datetime.isoformat(),
        "end_datetime": occurrence.end_datetime.isoformat(),
        "location": occurrence.location,
        "is_all_day": occurrence.is_all_day,
        "event_timezone": occurrence.event.event_timezone,
        "source_url": occurrence.source_url,
        "recurrence": occurrence.recurrence.name if occurrence.recurrence else None,
        "event_id": occurrence.event_id,
        "org_id": occurrence.org_id,
        "category_id": occurrence.category_id,
    }


@orgs_bp.route("/org/<int:org_id>", methods=["GET"])
@public
def get_organization_data(org_id):
    """returns a single organization's data with its categories and event occurrences"""
    db = g.db
    try:
        org = db.query(Organization).filter(Organization.id == org_id).first()
        if not org:
            return jsonify({"error": "Organization not found"}), 404

        org_data = {
            "org_id": org.id,
            "name": org.name,
            "type": org.type,
            "categories": [],
            "events": {},
        }

        # Get all categories for this org
        categories = db.query(Category).filter(Category.org_id == org.id).all()

        # Build set of known category IDs for the uncategorized fallback
        category_ids = [c.id for c in categories]

        # Add categories and their events
        for category in categories:
            org_data["categories"].append({"id": category.id, "name": category.name})

            # Get events for this category (exclude events from inactive sources)
            events = (
                db.query(Event)
                .outerjoin(
                    CalendarSource, Event.calendar_source_id == CalendarSource.id
                )
                .filter(
                    Event.org_id == org.id,
                    Event.category_id == category.id,
                    or_(
                        Event.calendar_source_id == None, CalendarSource.active == True
                    ),  # noqa: E711
                )
                .all()
            )

            # Get event occurrences
            event_ids = [e.id for e in events]
            occurrences = []
            if event_ids:
                occurrences = (
                    db.query(EventOccurrence)
                    .filter(EventOccurrence.event_id.in_(event_ids))
                    .all()
                )

            org_data["events"][category.name] = [
                event_occurrence_to_dict(o) for o in occurrences
            ]

        # Include events with no category (or stale category_id not in known set)
        # Exclude events from inactive calendar sources in all cases
        active_source_filter = or_(
            Event.calendar_source_id == None, CalendarSource.active == True
        )  # noqa: E711
        uncategorized_events = (
            db.query(Event)
            .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
            .filter(
                Event.org_id == org.id,
                Event.category_id == None,  # noqa: E711
                active_source_filter,
            )
            .all()
        )
        if category_ids:
            # Also grab events whose category_id was deleted
            stale_events = (
                db.query(Event)
                .outerjoin(
                    CalendarSource, Event.calendar_source_id == CalendarSource.id
                )
                .filter(
                    Event.org_id == org.id,
                    Event.category_id != None,  # noqa: E711
                    ~Event.category_id.in_(category_ids),
                    active_source_filter,
                )
                .all()
            )
            uncategorized_events = uncategorized_events + stale_events

        if uncategorized_events:
            unc_event_ids = [e.id for e in uncategorized_events]
            unc_occurrences = (
                db.query(EventOccurrence)
                .filter(EventOccurrence.event_id.in_(unc_event_ids))
                .all()
            )
            org_data["events"]["Uncategorized"] = [
                event_occurrence_to_dict(o) for o in unc_occurrences
            ]

        return jsonify(org_data)

    except Exception:
        log.exception("get_organization_data failed")
        return jsonify({"error": "Internal server error"}), 500


@orgs_bp.route("/<int:org_id>/summary", methods=["GET"])
@public
def get_organization_summary(org_id: int):
    """What an org is and what is coming up, or what it held last when nothing is"""
    db = g.db
    try:
        org = db.get(Organization, org_id)
        if not org:
            return jsonify({"error": "Organization not found"}), 404

        now = datetime.now(timezone.utc)
        rows = (
            db.query(
                EventOccurrence.event_id,
                EventOccurrence.org_id,
                EventOccurrence.title,
                EventOccurrence.start_datetime,
                EventOccurrence.end_datetime,
                EventOccurrence.is_all_day,
                EventOccurrence.location,
                Event.event_timezone,
                Event.source_url,
                Event.guest_list,
                Event.poster,
                RecurrenceRule.frequency,
                RecurrenceRule.interval,
            )
            .join(EventOccurrence.event)
            .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
            .outerjoin(RecurrenceRule, RecurrenceRule.event_id == Event.id)
            .filter(
                EventOccurrence.org_id == org_id,
                or_(Event.calendar_source_id.is_(None), CalendarSource.active),
                EventOccurrence.end_datetime >= now - RECENT,
            )
            .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
            .all()
        )
        upcoming, past = group_series(rows, how_events_repeat(db, rows), now)

        return jsonify(
            {
                "org_id": org.id,
                "name": org.name,
                "type": org.type,
                "description": org.description,
                "tags": org.tags or [],
                "website": org.website,
                "join_url": org.join_url,
                **host_standing(
                    db,
                    org_id,
                    "TartanConnect"
                    if (org.join_url or "").startswith(TARTANCONNECT_URL)
                    else None,
                ),
                "logo": org.logo_url,
                "upcoming": upcoming,
                "past": [] if upcoming else past,
            }
        )
    except Exception:
        log.exception("get_organization_summary failed")
        return jsonify({"error": "Internal server error"}), 500


@orgs_bp.route("/clubs", methods=["GET"])
@public
def get_club_directory():
    """Every club with what it is and its next event: first those with something scheduled, soonest first, then the rest by name"""
    db = g.db
    try:
        now = datetime.now(timezone.utc)
        today = datetime.combine(now.astimezone(DEFAULT_TZ), time(), DEFAULT_TZ)
        rows = (
            db.query(
                EventOccurrence.event_id,
                EventOccurrence.org_id,
                EventOccurrence.title,
                EventOccurrence.start_datetime,
                EventOccurrence.is_all_day,
                EventOccurrence.location,
                Event.event_timezone,
                Event.guest_list,
                RecurrenceRule.frequency,
                RecurrenceRule.interval,
            )
            .join(EventOccurrence.event)
            .join(Organization, EventOccurrence.org_id == Organization.id)
            .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
            .outerjoin(RecurrenceRule, RecurrenceRule.event_id == Event.id)
            .filter(
                Organization.type == "CLUB",
                or_(Event.calendar_source_id.is_(None), CalendarSource.active),
                # On now counts, but not something that has been going on for weeks.
                EventOccurrence.start_datetime >= today,
                EventOccurrence.end_datetime >= now,
            )
            .order_by(
                EventOccurrence.org_id,
                EventOccurrence.start_datetime,
                EventOccurrence.id,
            )
            .distinct(EventOccurrence.org_id)
            .all()
        )
        repeats = how_events_repeat(db, rows)
        next_events = {
            row.org_id: {
                "title": row.title,
                "start_datetime": row.start_datetime.isoformat(),
                "is_all_day": row.is_all_day,
                "event_timezone": row.event_timezone,
                "location": row.location,
                "repeats": repeats.get(row.event_id),
            }
            for row in rows
        }
        clubs = [
            {
                "id": club.id,
                "name": club.name,
                "logo": club.logo_url,
                "tags": club.tags or [],
                "about": first_sentence(club.description),
                "managed": club.managed,
                "next": next_events.get(club.id),
            }
            for club in db.query(
                Organization.id,
                Organization.name,
                Organization.logo_url,
                Organization.tags,
                Organization.description,
                Organization.id.in_(managed_org_ids()).label("managed"),
            ).filter(Organization.type == "CLUB")
        ]
        clubs.sort(
            key=lambda club: (
                club["next"] is None,
                club["next"]["start_datetime"] if club["next"] else "",
                club["name"].casefold(),
            )
        )
        return jsonify(clubs)
    except Exception:
        log.exception("get_club_directory failed")
        return jsonify({"error": "Internal server error"}), 500


@orgs_bp.route("/counts", methods=["GET"])
@public
def get_counts():
    """How many courses and clubs there are to look through"""
    db = g.db
    try:
        courses = (
            db.query(func.count(Event.org_id.distinct()))
            .filter(
                Event.source_url == SOC_SOURCE_URL,
                Event.semester == current_semester(db),
            )
            .scalar()
        )
        clubs = db.query(Organization).filter(Organization.type == "CLUB").count()
        response = jsonify({"courses": courses, "clubs": clubs})
        response.headers["Cache-Control"] = "public, max-age=600"
        return response
    except Exception:
        log.exception("get_counts failed")
        return jsonify({"error": "Internal server error"}), 500


def _week_of(meeting) -> tuple[str, int, int]:
    """("135", 600, 650) is Monday, Wednesday and Friday from 10:00 to 10:50 on the clock of its campus."""
    tz = ZoneInfo(meeting.event_timezone)
    start, end = (
        at.astimezone(tz) for at in (meeting.start_datetime, meeting.end_datetime)
    )
    days = sorted(DAYS.index(day) for day in meeting.by_day or [])
    return (
        "".join(map(str, days)),
        start.hour * 60 + start.minute,
        end.hour * 60 + end.minute,
    )


@orgs_bp.route("/courses", methods=["GET"])
@public
def get_course_directory():
    """Every course of the semester that is on or comes next, with the week of each section. Lists instead of objects, because there are thousands:

    [org id, number, name, [[index in `campuses`, 1 for a lecture, [[days, start, end]]]]]
    """
    db = g.db
    try:
        semester = current_semester(db)
        rows = (
            db.query(
                Course.org_id,
                Course.course_number,
                Course.course_name,
                Event.title,
                Event.semester,
                Event.location,
                Event.event_timezone,
                Event.start_datetime,
                Event.end_datetime,
                RecurrenceRule.by_day,
            )
            .join(Event, Event.org_id == Course.org_id)
            .outerjoin(Event.recurrence_rules)
            .filter(Event.source_url == SOC_SOURCE_URL, Event.semester == semester)
            .order_by(Course.course_number, Event.start_datetime, Event.id)
        )
        campuses = {}
        courses = []
        for (org_id, number, name), events in groupby(rows, key=lambda row: row[:3]):
            [sections] = group_sections(events).values()
            courses.append(
                (
                    org_id,
                    f"{number[:2]}-{number[2:]}",
                    name,
                    [
                        (
                            campuses.setdefault(section.location, len(campuses)),
                            int(section.is_lecture),
                            [_week_of(meeting) for meeting in section.events],
                        )
                        for section in sections
                    ],
                )
            )
        response = jsonify(
            {"semester": semester, "campuses": list(campuses), "courses": courses}
        )
        response.headers["Cache-Control"] = "public, max-age=600"
        return response
    except Exception:
        log.exception("get_course_directory failed")
        return jsonify({"error": "Internal server error"}), 500


def _find_help(db, course: Course) -> list[dict]:
    """Office hours of the course, and tutoring for it by an academic center, in a normal week."""
    now = datetime.now(timezone.utc)
    number = course.course_number
    rows = (
        db.query(
            EventOccurrence.title,
            EventOccurrence.start_datetime,
            EventOccurrence.end_datetime,
            EventOccurrence.is_all_day,
            EventOccurrence.location,
            Event.event_timezone,
        )
        .join(EventOccurrence.event)
        .join(Organization, EventOccurrence.org_id == Organization.id)
        .outerjoin(CalendarSource, Event.calendar_source_id == CalendarSource.id)
        .filter(
            or_(
                and_(
                    EventOccurrence.org_id == course.org_id,
                    Event.source_url.is_distinct_from(SOC_SOURCE_URL),
                ),
                and_(
                    Organization.type == "DEPARTMENT",
                    EventOccurrence.title.regexp_match(
                        rf"\y{number[:2]}-?{number[2:]}\y"
                    ),
                ),
            ),
            or_(Event.calendar_source_id.is_(None), CalendarSource.active),
            EventOccurrence.is_all_day.is_(False),
            EventOccurrence.start_datetime >= now - RECENT_HELP,
        )
        .order_by(EventOccurrence.start_datetime, EventOccurrence.id)
    )
    return weekly_hours(rows, now)


@orgs_bp.route("/courses/<course_number>", methods=["GET"])
@public
def get_course(course_number: str):
    """A course, its sections in every semester that has not ended, and when there is help in a normal week. Rooms only for people who are signed in."""
    db = g.db
    with_rooms = current_user() is not None
    try:
        number = course_number.replace("-", "")
        course = db.query(Course).filter(Course.course_number == number).first()
        if not course:
            return jsonify({"error": "Course not found"}), 404

        events = (
            db.query(Event)
            .filter(Event.org_id == course.org_id, Event.source_url == SOC_SOURCE_URL)
            .options(selectinload(Event.recurrence_rules))
            .order_by(Event.start_datetime, Event.id)
            .all()
        )
        terms = group_sections(events)
        current = {
            semester: sections
            for semester, sections in terms.items()
            if is_current(sections)
        }
        return jsonify(
            {
                "org_id": course.org_id,
                "number": f"{number[:2]}-{number[2:]}",
                "name": course.course_name,
                **host_standing(
                    db, course.org_id, "Schedule of Classes" if events else None
                ),
                "last_offered": None if current else next(reversed(terms), None),
                "terms": [
                    {
                        "semester": semester,
                        "sections": [s.to_dict(with_rooms) for s in sections],
                    }
                    for semester, sections in current.items()
                ],
                "help": _find_help(db, course),
            }
        )
    except Exception:
        log.exception("get_course failed")
        return jsonify({"error": "Internal server error"}), 500


@orgs_bp.route("/<int:org_id>/free-times", methods=["GET"])
def get_free_times(org_id: int):
    """When the followers of a host are free in the seven days from `start`, for something of `minutes`. Only for those who run it, and null with too few followers."""
    start = parse_day(request.args.get("start"))
    minutes = request.args.get("minutes", type=int)
    if not start or not minutes or not 0 < minutes <= 24 * 60:
        return jsonify({"error": "start must be a date, minutes 1 to 1440"}), 400
    admin = org_admin_record(g.db, org_id)
    if admin is None or admin.role not in ORG_ROLES:
        return forbidden()
    return jsonify(free_times(g.db, org_id, start, minutes))


@orgs_bp.route("/get_all_orgs", methods=["GET"])
@public
def get_all_orgs():
    db = g.db
    try:
        orgs = db.query(Organization).filter(
            Organization.type.is_distinct_from("PERSON")
        )
        orgs_list = []
        for org in orgs:
            orgs_list.append(
                {
                    "id": org.id,
                    "name": org.name,
                    "description": org.description,
                    "type": org.type,
                    "tags": org.tags,
                    "logo": org.logo_url,
                }
            )

        return jsonify(orgs_list), 200
    except Exception:
        log.exception("get_all_orgs failed")
        return jsonify({"error": "Internal server error"}), 500


@orgs_bp.route("/get_course_orgs", methods=["GET"])
@public
def get_course_orgs():
    db = g.db
    try:
        orgs = get_orgs_by_type(db, org_type="COURSE")
        log.debug("Found %d COURSE organizations", len(orgs))
        orgs_list = []
        for org in orgs:
            parts = org.name.split(" ")
            course_num = parts[0]
            course_title = " ".join(parts[1:])
            orgs_list.append(
                {
                    "id": org.id,
                    "number": course_num,
                    "title": course_title,
                    "label": org.name,
                }
            )

        return jsonify(orgs_list), 200
    except Exception:
        log.exception("get_course_orgs failed")
        return jsonify({"error": "Internal server error"}), 500


@orgs_bp.route("/create_category", methods=["POST"])
def create_category_record():
    db = g.db
    try:
        data = request.get_json()
        org_id = data.get("org_id")
        if not org_id:
            return jsonify({"error": "Missing org_id"}), 400
        if not can_manage_org(db, org_id):
            return forbidden()
        name = data.get("name")
        if not name:
            return jsonify({"error": "Missing category name"}), 400

        category = create_category(db, org_id=org_id, name=name)
        db.commit()
        return jsonify({"status": "category created", "category_id": category.id}), 201
    except Exception:
        log.exception("create_category_record failed")
        return jsonify({"error": "Internal server error"}), 500


@orgs_bp.route("/<int:org_id>/categories/<int:cat_id>", methods=["DELETE"])
def delete_category_record(org_id: int, cat_id: int):
    """Delete a category. Fails if the org doesn't own it."""
    db = g.db
    if not can_manage_org(db, org_id):
        return forbidden()
    try:
        from app.models.models import Category as CategoryModel

        category = (
            db.query(CategoryModel)
            .filter(
                CategoryModel.id == cat_id,
                CategoryModel.org_id == org_id,
            )
            .first()
        )
        if not category:
            return jsonify({"error": "Category not found"}), 404
        deleted = delete_category(db, category_id=cat_id)
        if not deleted:
            return jsonify({"error": "Category not found"}), 404
        db.commit()
        return jsonify({"status": "category deleted", "category_id": cat_id}), 200
    except Exception:
        log.exception("delete_category_record failed")
        return jsonify({"error": "Internal server error"}), 500


@orgs_bp.route("/update_admin", methods=["PATCH"])
def update_admin_record():
    """Update an admin's role and/or category assignment."""
    db = g.db
    try:
        data = request.get_json()
        user_id = data.get("user_id")
        if not user_id:
            return jsonify({"error": "Missing user_id"}), 400
        org_id = data.get("org_id")
        if not org_id:
            return jsonify({"error": "Missing org_id"}), 400
        if not can_manage_org(db, org_id):
            return forbidden()

        role = data.get("role", None)
        if role is not None and role not in ORG_ROLES:
            return jsonify({"error": f"role must be one of {list(ORG_ROLES)}"}), 400

        admin = get_admin_by_org_and_user(db, org_id=org_id, user_id=user_id)
        if not admin:
            return jsonify({"error": "Admin not found"}), 404
        role = role or admin.role
        # An explicit null means the whole org.
        category_id = data.get("category_id", admin.category_id)
        if (
            category_id is not None
            and not db.query(Category).filter_by(id=category_id, org_id=org_id).first()
        ):
            return jsonify({"error": "Category does not belong to that org"}), 400
        if (role != "admin" or category_id is not None) and _is_last_admin(
            db, org_id, user_id
        ):
            return _last_admin_error()
        admin.role = role
        admin.category_id = category_id

        db.commit()
        return jsonify(
            {
                "status": "admin updated",
                "user": admin.user_id,
                "org": admin.org_id,
                "role": admin.role,
                "category_id": admin.category_id,
            }
        ), 200
    except Exception:
        log.exception("update_admin_record failed")
        return jsonify({"error": "Internal server error"}), 500


@orgs_bp.route("/delete_admin", methods=["DELETE"])
def delete_admin_record():
    db = g.db
    try:
        data = request.get_json()
        user_id = data.get("user_id")
        if not user_id:
            return jsonify({"error": "Missing user_id"}), 400
        org_id = data.get("org_id")
        if not org_id:
            return jsonify({"error": "Missing org_id"}), 400
        if not can_manage_org(db, org_id):
            return forbidden()

        if _is_last_admin(db, org_id, user_id):
            return _last_admin_error()
        deleted = delete_admin(db, org_id=org_id, user_id=user_id)
        if not deleted:
            return jsonify({"error": "Admin not found"}), 404
        db.commit()
        return jsonify({"status": "admin deleted", "user": user_id, "org": org_id}), 200
    except Exception:
        log.exception("delete_admin_record failed")
        return jsonify({"error": "Internal server error"}), 500


@orgs_bp.route("/bulk_create_admins", methods=["POST"])
def bulk_create_admins():
    """
    Create multiple users and assign them as admins to organizations.

    Expected payload:
    {
        "user_emails": "email1@example.com,email2@example.com,email3@example.com",
        "organization_name": "ScottyLabs"
    }
    """
    db = g.db
    try:
        data = request.get_json()
        user_emails_str = data.get("user_emails")
        organization_name = data.get("organization_name")

        role = data.get("role", "admin")
        if role not in ORG_ROLES:
            return jsonify({"error": f"role must be one of {list(ORG_ROLES)}"}), 400

        if not user_emails_str or not organization_name:
            return jsonify({"error": "Missing user_emails or organization_name"}), 400

        # Adding admins to an existing org is an org-level action; creating the org as a side effect is a global one.
        existing_org = get_organization_by_name(db, organization_name)
        if existing_org is None:
            if not is_site_admin():
                return forbidden("Only CMUCal site admins can create organizations")
        elif not can_manage_org(db, existing_org.id):
            return forbidden()

        # Parse comma-separated emails
        user_emails = [
            email.strip().lower()
            for email in user_emails_str.split(",")
            if email.strip()
        ]

        if not user_emails:
            return jsonify({"error": "No valid emails provided"}), 400

        # Only a CMU address can ever sign in and claim the row
        invalid = [
            email
            for email in user_emails
            if email.partition("@")[2] not in CMU_EMAIL_DOMAINS
        ]
        if invalid:
            return jsonify({"error": f"Not a CMU email: {', '.join(invalid)}"}), 400

        organization = existing_org
        if not organization:
            organization = create_organization(db, name=organization_name, type="CLUB")
            db.flush()

        categories = get_or_create_categories(db, organization.id)
        category_id = categories[0].id

        created_users = []
        created_admins = []
        existing_admins = []
        errors = []

        for email in user_emails:
            try:
                # The user and admin rows are saved together or not at all
                with db.begin_nested():
                    user = get_user_by_email(db, email)
                    is_new_user = user is None
                    if is_new_user:
                        # Placeholder row; its owner claims it on first login
                        user = create_placeholder_user(db, email=email)
                        db.flush()
                    is_admin = get_admin_by_org_and_user(db, organization.id, user.id)
                    if not is_admin:
                        create_admin(
                            db,
                            org_id=organization.id,
                            user_id=user.id,
                            role=role,
                            category_id=category_id,
                        )
            except Exception:
                log.exception("bulk_create_admins could not add one email")
                errors.append(f"Could not add {email}")
                continue

            if is_admin:
                existing_admins.append(user.email)
                continue
            if is_new_user:
                created_users.append(user.email)
            created_admins.append(
                {
                    "user_email": user.email,
                    "user_id": user.id,
                    "org_id": organization.id,
                    "category_id": category_id,
                }
            )

        if not created_admins and not existing_admins:
            db.rollback()
            return jsonify({"error": "No admins were added", "errors": errors}), 500

        response_data = {
            "status": "success",
            "organization": {"id": organization.id, "name": organization.name},
            "categories": [{"id": cat.id, "name": cat.name} for cat in categories],
            "created_users": created_users,
            "created_admins": created_admins,
            "existing_admins": existing_admins,
            "errors": errors,
        }

        db.commit()
        return jsonify(response_data), 201

    except Exception:
        log.exception("bulk_create_admins failed")
        return jsonify({"error": "Internal server error"}), 500


def _is_last_admin(db, org_id: int, user_id: int) -> bool:
    """Whether the org would be left without anyone who can manage its people."""
    admins = (
        db.query(Admin.user_id)
        .filter(
            Admin.org_id == org_id,
            Admin.role == "admin",
            Admin.category_id.is_(None),
        )
        .with_for_update()
        .all()
    )
    return [admin.user_id for admin in admins] == [user_id]


def _last_admin_error():
    return jsonify({"error": "The org needs at least one admin of the whole org"}), 409


def _bad_org_id():
    if request.args.get("org_id"):
        return jsonify({"error": "org_id must be an integer"}), 400
    return jsonify({"error": "Missing org_id"}), 400


@orgs_bp.route("/get_admins_in_org", methods=["GET"])
def get_admins_in_org():
    db = g.db
    try:
        org_id = request.args.get("org_id", type=int)
        if org_id is None:
            return _bad_org_id()
        if not is_org_member(db, org_id):
            return forbidden()

        admins = get_admins_by_org(db, org_id=org_id)

        admins_list = []
        for admin in admins:
            user = get_user_by_id(db, admin.user_id)
            org = get_organization_by_id(db, admin.org_id)
            andrew_id = user.email.split("@")[0] if user.email else "N/A"
            admins_list.append(
                {
                    "user_id": user.id,
                    "andrew_id": andrew_id,
                    "user_email": user.email,
                    "org_id": org.id,
                    "org_name": org.name,
                    "role": admin.role,
                    "category_id": admin.category_id,
                }
            )

        return jsonify(admins_list), 200
    except Exception:
        log.exception("get_admins_in_org failed")
        return jsonify({"error": "Internal server error"}), 500


@orgs_bp.route("/<int:org_id>/calendar_sources", methods=["GET"])
def list_calendar_sources(org_id: int):
    db = g.db
    # iCal URLs are often secret "private address" feeds.
    if not is_org_member(db, org_id):
        return forbidden()
    calendar_sources = (
        db.query(CalendarSource, func.count(Event.id))
        .outerjoin(Event, Event.calendar_source_id == CalendarSource.id)
        .filter(CalendarSource.org_id == org_id)
        .group_by(CalendarSource.id)
        .order_by(CalendarSource.id)
        .all()
    )

    def iso(value):
        return value.isoformat() if value else None

    def cs_to_dict(cs, event_count):
        return {
            "id": cs.id,
            "url": cs.url,
            "active": cs.active,
            "category_id": cs.category_id,
            "notes": cs.notes,
            "default_event_type": cs.default_event_type,
            "created_by_user_id": cs.created_by_user_id,
            "event_count": event_count,
            "last_sync_status": cs.last_sync_status,
            "last_error": cs.last_error if cs.last_sync_status == "error" else None,
            "last_fetched_at": iso(cs.last_fetched_at),
            "created_at": iso(cs.created_at),
            "updated_at": iso(cs.updated_at),
        }

    return jsonify(
        {"calendar_sources": [cs_to_dict(cs, count) for cs, count in calendar_sources]}
    ), 200


@orgs_bp.route("/<int:org_id>/calendar_sources/<int:cs_id>", methods=["PATCH"])
def toggle_calendar_source_active(org_id: int, cs_id: int):
    db = g.db
    # Acquire row lock to avoid races
    calendar_source = (
        db.query(CalendarSource)
        .filter(CalendarSource.id == cs_id, CalendarSource.org_id == org_id)
        .with_for_update()
        .one_or_none()
    )

    if not calendar_source:
        return jsonify({"error": "CalendarSource not found"}), 404
    if not can_edit_category(db, org_id, calendar_source.category_id):
        return forbidden()

    # Toggle active flag
    calendar_source.active = not bool(calendar_source.active)
    calendar_source.updated_at = datetime.now(timezone.utc)
    db.commit()

    return (
        jsonify(
            {
                "id": calendar_source.id,
                "active": calendar_source.active,
                "updated_at": calendar_source.updated_at.isoformat(),
            }
        ),
        200,
    )


@orgs_bp.route("/<int:org_id>/calendar_sources/<int:cs_id>", methods=["DELETE"])
def delete_calendar_source(org_id: int, cs_id: int):
    """Delete a CalendarSource and all its events."""
    db = g.db
    try:
        calendar_source = (
            db.query(CalendarSource)
            .filter(CalendarSource.id == cs_id, CalendarSource.org_id == org_id)
            .one_or_none()
        )
        if not calendar_source:
            return jsonify({"error": "CalendarSource not found"}), 404
        if not can_edit_category(db, org_id, calendar_source.category_id):
            return forbidden()

        # Delete all events attached to this source first
        delete_events_for_calendar_source(db=db, calendar_source_id=cs_id)

        # Now delete the CalendarSource record itself
        db.query(CalendarSource).filter(CalendarSource.id == cs_id).delete()
        db.commit()

        return jsonify({"status": "ok", "deleted_calendar_source_id": cs_id}), 200

    except Exception:
        log.exception("delete_calendar_source failed")
        return jsonify({"error": "Internal server error"}), 500


@orgs_bp.route("/<int:org_id>", methods=["DELETE"])
def delete_organization(org_id: int):
    db = g.db
    if not can_manage_org(db, org_id):
        return forbidden()
    # The database cascades to everything in the org; the session would try to null its keys instead.
    if not db.query(Organization).filter(Organization.id == org_id).delete():
        return jsonify({"error": "Organization not found"}), 404
    db.commit()
    return "", 204
