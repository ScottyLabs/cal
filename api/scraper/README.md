# Updated README

<!-- 1. `cd scraper`
2. Run:
`python exporters/handshake_export_to_excel.py`
`python exporters/tartanconnect_export_to_excel.py`
`python exporters/schedule_of_classes_export_to_excel.py` -->

## Development Environment

1. Work from `api/`.
1. Dry run first: `uv run python -m scraper.scripts.export_soc --semester Fall_26 --dry-run`
   - `--semester` accepts `Spring_xx`, `Fall_xx`, `Summer1_xx`, `Summer2_xx`; it defaults to the semester in session. Each semester needs its dates in `CALENDARS` in `scraper/helpers/semester.py`, copied from the HUB, Qatar and Rwanda calendars linked there.
1. Run without `--dry-run` to write. Needs `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `API_BASE_URL` (e.g. `https://api.cmucal.com`). A rerun updates the stored sections and deletes the ones that left the Schedule of Classes.
1. `uv run python -m scraper.scripts.repair_course_orgs` merges course orgs duplicated by older exports. It needs `SUPABASE_DB_URL` and changes nothing without `--apply`. Run it before the export: a duplicate can hold the name the export wants to give the course.

### Rooms

The public Schedule of Classes no longer lists rooms, so they come from Stellic (https://academicaudit.andrew.cmu.edu), as in [CMU Courses](https://git.cmu.dev/ScottyLabs/courses/src/branch/main/sites/docs/src/courses-scraper/running.md). Run this by hand once or twice a semester, after `export_soc`. Only people who are signed in see the rooms.

1. Use your own session, never that of someone else. Sign in to Stellic, open the Network tab of the developer tools and reload. Click the request `getstudentprofile` and copy the whole value of its `Cookie` request header into `api/stellic-cookie.txt`. Git ignores that name. Whoever has the cookie is signed in as you: do not paste it in a chat or a command, and delete the file when you are done.
1. `export STELLIC_COOKIE_FILE=stellic-cookie.txt`, or pass `--cookie-file`. The run needs `SUPABASE_DB_URL` too.
1. Check one course: `uv run python -m scraper.scripts.export_class_rooms --semester Spring_27 --course 15-122 --dry-run`. It prints what Stellic says and what our classes would get, and writes nothing.
1. Run it without `--course` and `--dry-run`. It waits two seconds before each course, which makes it an hour and a half or more for a semester.

- It stops at the first refusal and says which course to go on with, like `--from 15-122`. After a 429, wait first.
- A class gets a room only if Stellic has its section with the same days and times, in one room. The others stay without one and are counted at the end.
- Of the answers it keeps section, days, times, building and room, and nothing about you. It does not write them to a file.
- `export_soc` keeps the rooms, except that of a class that moved to other days or another time.

### Clubs and tutoring

TartanConnect has two imports, each with `--dry-run`. Run them in this order:

- `scraper.scripts.export_tartanconnect_groups` reads the public group list and makes every group a club or a campus group, with its mission, categories, links and logo. The logo is a link to the image on TartanConnect, not a copy. It needs `SUPABASE_DB_URL`. The list is one page of 3 MB: save it and pass `--page FILE` to try things out. It prints the orgs it found no group for, and skips a group whose name another org has. When a club got a new name before it was ever matched, add its old name to `RENAMED` in `scraper/transforms/tartanconnect_groups.py`.

- `scraper.scripts.export_tartanconnect` reads the events and files each one under the group that hosts it. It needs `SUPABASE_DB_URL` too. An event is known by its link, so one that changes keeps its row, and with it who goes there. Future events that are no longer listed are deleted. An event with `user_edited` or a recurrence rule is a manager's and is not updated.

After the first run of the second one, the API repeats both every day (`app/services/campus_import.py`), so look at a dry run of each before that.

SASC (Student Academic Success Center) has three imports, each with `--dry-run`:

- `scraper.scripts.export_supplemental_instruction` and `scraper.scripts.export_peer_tutoring` (drop-in tutoring) read the semester from the page. After its last day of classes they write nothing, and they fail without writing while the page has no schedule.

- `scraper.scripts.export_sasc_events` reads the feed behind https://www.cmu.edu/student-success/calendar.html.

- If need to delete, run this:

```
curl -X DELETE http://localhost:5001/api/events/batch_delete_events_by_params \
-H "Content-Type: application/json" \
--data-raw '{"semester":"Spring_26","source_url":"https://enr-apps.as.cmu.edu/open/SOC/SOCServlet/completeSchedule"}'
```

## Production Environment

- `.forgejo/workflows/scrape.yml` (manual dispatch) runs `python -m scraper.scripts.export_soc` with secrets from OpenBao. It replaced the Railway cron job.

# Old README

Run it from `api/scraper`.

Then create a file `config.ini` that contains the link to the MONGO database in the format seen in `config.ini.example`.

Then launch the scraper: `uv run python main.py`

______________________________________________________________________

Updates for the future:

- fix peertutoring cause they switched from the login method to SSO one, breaking the whole scraper...
- improve the Handshake/TC mechanisms to automatically update login cookie information cause it is static at the moment
- might need to abstract "resource_source" out of each scraper file so it's not one to one (i.e. one scraper file like OfficeHoursScraper can query 5 different google calendars, and write to 5 different resource sources. this would involve updating the update_database function slightly )
- more office hours
- write a backend in flask that connects with mongo and returns a list of events given filters (will also expand out reoccurring events for whole semester)
