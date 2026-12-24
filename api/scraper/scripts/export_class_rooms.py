# scraper/scripts/export_class_rooms.py
"""Give the classes of a semester their rooms, from Stellic.

    python -m scraper.scripts.export_class_rooms --semester Spring_27
        [--course 15-122 | --from 15-122] [--dry-run]

Needs SUPABASE_DB_URL and a file with your own Stellic session, see the README.
Each course is saved before the next one is asked for, so a run that stopped can
go on with --from.
"""

import argparse
import os
import re
import sys
from collections import Counter
from zoneinfo import ZoneInfo

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.env import load_env
from app.models.models import Event
from app.models.schedule_sections import DAYS, SOC_SOURCE_URL, section_of
from scraper.monitors.academic.class_rooms import (
    ClassRoomsScraper,
    Meeting,
    StellicError,
)

NO_COURSE = "Stellic does not list the course"
NO_MATCH = "Stellic has no section with this name, days and times"
NOT_SET = "Stellic has no room yet"
SEVERAL = "Stellic has several rooms"
EDITED = "a person edited it"


def find_room(event: Event, meetings: list[Meeting]) -> tuple[str | None, str | None]:
    """The room of a class, or why it has none."""
    tz = ZoneInfo(event.event_timezone)
    name_and_times = (
        # "Lec 2" is "2" there, and the only lecture "1".
        re.sub(r"^Lec ?", "", section_of(event.title)) or "1",
        event.start_datetime.astimezone(tz).time(),
        event.end_datetime.astimezone(tz).time(),
    )
    same = [m for m in meetings if (m.section, m.start, m.end) == name_and_times]
    [rule] = event.recurrence_rules
    if set(rule.by_day) != {day for meeting in same for day in meeting.days}:
        return None, NO_MATCH
    rooms = {meeting.room for meeting in same}
    if len(rooms) > 1:
        return None, SEVERAL
    [room] = rooms
    return room, None if room else NOT_SET


def import_course(
    db: Session, semester: str, number: str, meetings: list[Meeting]
) -> list[tuple[Event, str | None]]:
    """Every class of a course like "15-122", each with why it did not get a room."""
    results = []
    for event in db.scalars(
        select(Event)
        .where(*of_semester(semester))
        .where(Event.title.startswith(number.replace("-", "") + " "))
        .order_by(Event.title, Event.start_datetime)
    ):
        if event.user_edited:
            reason = EDITED
        elif not meetings:
            reason = NO_COURSE
        else:
            event.room, reason = find_room(event, meetings)
        results.append((event, reason))
    return results


def of_semester(semester: str):
    return Event.semester == semester, Event.source_url == SOC_SOURCE_URL


def course_numbers(db: Session, semester: str) -> list[str]:
    titles = db.scalars(select(Event.title).where(*of_semester(semester)))
    return sorted({course_number(title.split(" ")[0]) for title in titles})


def print_course(
    meetings: list[Meeting], results: list[tuple[Event, str | None]]
) -> None:
    print("Stellic:")
    for section, days, start, end, room in meetings:
        in_order = " ".join(sorted(days, key=DAYS.index))
        print(f"   {section}, {in_order} {start:%H:%M}-{end:%H:%M}: {room}")
    print("Our classes:")
    for event, reason in results:
        tz = ZoneInfo(event.event_timezone)
        start, end = (
            time.astimezone(tz) for time in (event.start_datetime, event.end_datetime)
        )
        days = " ".join(day for rule in event.recurrence_rules for day in rule.by_day)
        print(
            f"   {event.title}, {days} {start:%H:%M}-{end:%H:%M}: "
            f"{reason or event.room}"
        )


def course_number(text: str) -> str:
    """ "15-122", also from "15122"."""
    digits = text.replace("-", "")
    return f"{digits[:2]}-{digits[2:]}"


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--semester", required=True, help="Like Spring_27")
    parser.add_argument(
        "--cookie-file",
        help="File with the Cookie header. Default: STELLIC_COOKIE_FILE",
    )
    which = parser.add_mutually_exclusive_group()
    which.add_argument(
        "--course",
        type=course_number,
        help="Only this one, and print what was found",
    )
    which.add_argument(
        "--from", dest="first", type=course_number, help="Go on with this one"
    )
    parser.add_argument("--dry-run", action="store_true", help="Write nothing")
    args = parser.parse_args(argv)
    load_env()

    try:
        scraper = ClassRoomsScraper(
            None, args.semester, args.cookie_file or os.getenv("STELLIC_COOKIE_FILE")
        )
        with Session(create_engine(os.environ["SUPABASE_DB_URL"])) as db:
            run(db, scraper, args)
    except StellicError as error:
        return str(error)


def run(db: Session, scraper: ClassRoomsScraper, args) -> None:
    numbers = course_numbers(db, args.semester)
    if args.course:
        numbers = [number for number in numbers if number == args.course]
    elif args.first:
        numbers = [number for number in numbers if number >= args.first]
    # Nothing is open in the database while waiting for Stellic.
    db.rollback()
    if not numbers:
        raise StellicError(f"There are no such classes in {args.semester}.")
    scraper.log_in()

    counts = Counter()
    try:
        for done, number in enumerate(numbers):
            try:
                meetings = scraper.scrape_course(number)
            except (StellicError, KeyboardInterrupt) as error:
                raise StellicError(
                    f"{str(error) or 'Interrupted.'} {done} of {len(numbers)} courses are done, go on with --from {number}"
                ) from None
            results = import_course(db, args.semester, number, meetings)
            counts.update(reason for _, reason in results)
            if args.course:
                print_course(meetings, results)
            if args.dry_run:
                db.rollback()
            else:
                db.commit()
            if done % 100 == 99:
                print(f"{done + 1} of {len(numbers)} courses")
    finally:
        print(f"[{'dry-run' if args.dry_run else 'ok'}] {counts.pop(None, 0)} rooms")
        for reason, count in counts.most_common():
            print(f"   {count} without: {reason}")


if __name__ == "__main__":
    sys.exit(main())
