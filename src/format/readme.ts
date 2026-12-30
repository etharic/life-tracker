import { FEELINGS } from '../domain/feelings';

/** README.txt: the plain-English key to the folder, for any future reader. */
export function readmeText(noteToReaders: string): string {
  const scale = FEELINGS.map((f) => `    ${String(f.score).padStart(2)}  ${f.name.padEnd(15)} ${f.color}`).join('\n');
  const note = noteToReaders.trim()
    ? `\nA NOTE TO WHOEVER READS THIS\n\n${noteToReaders.trim().replace(/^/gm, '    ')}\n`
    : '';
  return `JOURNAL
=======

This folder is a personal journal, kept day by day with the Life Tracker app.
Everything is plain text. You do not need the app to read it: viewer.html (if
present) shows it in a web browser, and any text editor opens the files.
${note}
HOW THE FOLDER IS ORGANISED

    README.txt          this file
    viewer.html         open in a browser to read the journal without the app
    bank.json           ideas for daily goals and monthly hobbies, by category
    achievements.json   earned achievements, with the date they were earned
    challenges/         the Rejection list and the Bucket list: each item, its date, whether it
                        was started, how it ended, and notes
    settings.json       app settings (when a new day starts, last backup)
    2026/               one folder per year
      year.json         the defining moment of that year, next year's misogi
      2026-11/          one folder per month
        month.json      the month's plan and how it went
        2026-11-19.json one file per day
        health.json     from Apple Health, one value per day: sleep, heart, steps ...
        places.json     where the days were spent: coordinates, arriving, leaving
        media/          the documents of the month, and photos, videos and voice
                        notes for as long as they wait for Google Photos
        thumbs/         a small picture of every photo and video, which stays
    Archive/            the files as they were before version 1.39 (Markdown)
    Readable/           (in an exported ZIP) each month as one Markdown page

WHERE THE PHOTOS, VIDEOS AND VOICE NOTES ARE

In Google Photos, in full quality, in the album of this journal. A day names
each file under "google_photos": LifeTracker_2026-11-19_14-32-05.jpg. Typing that name
into the search there finds it. Voice notes are kept there as videos with a
still picture. With the album downloaded next to viewer.html, in a folder
called Photos, everything opens from there, without the internet.

Every file is JSON: named fields, one per line. "format": "journal-v2" names
the version of this layout. A day's (or year's) own writing is in "text", in
Markdown. Its "attachments" list each file in media/: its kind, the file, when
it was taken ("taken_at") and added ("added_at"), its original name, size,
pixels and length. Dates are written YYYY-MM-DD, times YYYY-MM-DDTHH:MM:SS, as
the clock on the phone showed them. "time_zone" says where that clock was.

A year's "name" is what its owner called it, if anything.

HOW THINGS ARE LINKED

Days, months and years are known by their dates, attachments by their file
names, and everything else by an "id" that never changes, also when the words
do. Each link is written down once, on one side:

    a month's goals and hobbies     "bank_id" is the "id" of an idea in bank.json;
                                    ideas taken off the lists stay under "deleted"
    a day's ticked goals, hobbies   belong to the month's choice of that category
    a day's commitments             "priorities_done_ids" are ids in its week, in
                                    month.json; one that carries over keeps its id
    Kevin's Rule, the misogi        "bucket_id" or "rejection_id" is an item in
                                    challenges/
    a visit                         "place_id" is the same for every visit to a place;
                                    its times say which day it belongs to
    a week's, month's, year's       "week_highlight_from", "highlight_from_week"
    highlight                       and "defining_from" name the day, week or month
    an achievement                  "bank_id", and the months it was earned in

THE METHOD

The month is the unit. At the start of each month four daily goals are chosen
(Healthy, Wealthy, Wise, Versatile), one of them the priority goal, which is
either being built or broken. Four hobbies are chosen (Intellectual, Physical,
Creative, Social), one of them the skill being built. Three other commitments
get one box per week. The outlook lists what the month is for, one item per
line; Kevin's Rule is the most extreme thing planned for it.

Each day: tick the goals and hobbies done, give the day a one-line title and
a feeling from 0 to 10, and write anything else. A ticked hobby counts as one
hour; more time is kept under hobby_hours.

Weeks run Monday to Sunday and belong to the month their Sunday falls in.
Each week has commitments (its priorities, marked as such, and the month's three weekly checks) and, at its end, a highlight.

At the end of a month the most memorable day is chosen as the extreme
incident (positive or negative). At the end of a year one moment is chosen as
the defining moment.

WORDS USED

    Kevin's Rule        what was planned as the month's most extreme thing
                        (extreme_thing in the files)
    extreme incident    the day that turned out most memorable that month
    Defining moment     what defined the year (defining_incident in the files)
    Misogi              the challenge set at a year's review for the next year (next_misogi)
    Sealed note         a voice note locked in the app until next 25 December (sealed_note)
    achievement         the same priority goal or skill for 3 months in a row,
                        done on more than 80% of the days; or 100, 250, 500
                        and 1000 hours on one hobby, across every month it
                        was chosen

HOW THE DAY FELT (0 TO 10)

${scale}
`;
}
