# mac-habits

How do Macs take the clicks and keys that a program sends? Tests of user interfaces are full of guessed pauses: 50 ms here, half a second there. This tool measures instead of guessing. It clicks and types on a real macOS again and again, with many different pauses, and counts what arrived.

There is a second tool in here, [the atlas](#the-atlas): how do the apps of macOS look to a program that reads the accessibility tree?

## What it measures

It opens two small windows of its own (one made with AppKit, one with SwiftUI) and a few apps that come with every Mac: Calculator, TextEdit, Finder, Safari with a page from the same machine, and System Settings, where it only looks and presses nothing.

| name in the table | question |
|---|---|
| `click.hold` | How long must a click be held so that it arrives? |
| `click.gap.other`, `click.gap.same` | How soon may the next click follow, on another button or on the same one? |
| `calculator.row.hold...` | Six keys in a row: which hold and which pause does the Calculator take? |
| `click.arrives` | How long after the end of the click does the app act on it? |
| `click.behind` | Does a button take the first click into a window that isn't in front? "From 1 click" means that it always did. "From 2 clicks" means that macOS used the first one up to bring the window forward. The bare view (`raw`) asks macOS for the first click and stands there for comparison. |
| `double.*` | When are two clicks a double click, by time and by distance? |
| `keys.after.window`, `keys.every` | Are letters lost right after a window was asked for, or when they come very fast? |
| `sheet.click`, `menu.opens`, `menu.click` | From when on do sheets and menus take a click? |
| `late.tree`, `late.picture` | How long after a click do the accessibility tree and the picture on the screen show what happened? |
| `look.tree`, `look.picture` | How long does one look take, in the same place where `late.*` was measured? In the tool's own windows a look at the tree reads one label, in the Calculator and on the web page the whole window. |
| `start.first.*`, `start.again.*`, `window.opens`, `pane.*`, `rows.tree` | How long until a window is there, is in the accessibility tree, and stands still? |

## Start it

**On GitHub.** Open Actions, choose Measure, press Run workflow. It never starts by itself.

- `kinds`: which kind of Mac. `macos-15`, `macos-26` and `xcode-27` (macOS 27) have Apple chips, `macos-15-intel` and `macos-26-intel` have Intel chips. `all` takes the five of them, one job each.
- `minutes`: how long each one measures. Every run plays every part once, however short it is, so 2 can become 5 or 6. The parts that matter most come first: Calculator, holding, pauses between clicks, double clicks, keys. In this first round each part gets as much time as it should need to try all its values once. If the time is over earlier, some values are missing, and `notes.txt` names them. From 8 minutes on, the second half is measured with all cores busy.

Begin with `macos-26` and 2 minutes. That run shows whether anything is missing.

**On a Mac of your own**, only if it is there for tests: the tool moves the pointer, types, and quits the apps named above (the Finder goes on, only the window that was opened is closed).

    ./run.sh build && ./run.sh check
    ./run.sh measure 7 --this-mac-is-only-for-tests
    ./run.sh report

The terminal needs the rights Accessibility and Screen Recording (System Settings, Privacy & Security). `./run.sh check` needs none: it plays only in the tool's own windows, and for about three seconds it keeps all cores busy to see whether the tool still waits exactly. Each run overwrites the one before in `results/`.

## What comes out

The page of the run shows the table. The artifact holds:

- `rights.txt`: which rights the tool had, and which one is missing.
- `notes.txt`: what could not be measured and why, how many tries came later than meant, which values are missing, what hung, and how long each part took.
- `table.md`: the table.
- `quiet-1.json`, `busy-1.json` and so on: all numbers, and every single try with what it was meant to be (`x`) and what it really was (`real`). `node report.js <folder>` joins the artifacts of several runs in one table.

All of this is also there when a right is missing. Without Accessibility, only the start times of the apps can be measured; without Screen Recording, everything except `late.picture` and `look.picture`. The run is then red, and says what was missing. A part that hangs is ended after its own time limit and left out, and the rest goes on.

The files name the version and build of macOS, the chip, the number of cores, the memory, the size of the screen, the double-click time that is set, the date, the rights and the program that holds them. They hold no name of a person or a Mac, no serial number, and nothing that stood on the screen.

## What the numbers mean

**Nothing lost from 30 ms** means: at 30 ms and at every longer value that was tried, all tries arrived. For double clicks it is the other way round, because two clicks far apart are none: **up to 450 ms** means that at 450 and at every smaller value all pairs counted as a double click. **At no value** means that even the longest value lost something (for double clicks, the smallest).

**Could still be lost** says how far to trust that. If 20 tries out of 20 arrived, up to 17 in 100 could still get lost without this run having shown it. More runs make this number smaller. A value with only a few tries says little.

**p10, p50, p90**: one in ten was quicker than p10, half were quicker than p50, nine in ten were quicker than p90.

From when on the times count:

- `late.*`: in the tool's own windows from the moment the app acted, in the Calculator from the end of the click, on the web page from the moment the page's word of the change arrived.
- `click.arrives`, `click.gap.*`, `double.gap.*`, `calculator.row.*`, `menu.click`, `keys.after.window`: from the end of the click or key press before. The first click of a double click is held for 30 ms, in the Finder for 40. `menu.opens`: from the press of the button.
- `sheet.click`, and `window.opens` in the tool's own window: from the moment the app was asked for it.
- `start.*`, `pane.*`, `rows.tree`, and `window.opens` in other apps: from the order to open.

**How exact the pauses are.** macOS wakes a waiting program late: in this tool's first run on GitHub 20 ms became 56. So the clicks and keys come from a thread that macOS lets go before all others, and it doesn't sleep through the last 60 ms of a pause, or through a short pause at all. The check of the tool waits 5, 20 and 100 ms, twenty times each, first quietly and then with all cores busy, and says how long it really took in the middle and at worst.

**A try counts under the time that it really was.** When each click and key was given to macOS is written down for every try. If one came later than meant, the try counts under the largest planned value that its real pause reaches: a click that was held for 55 ms instead of 20 stands under 50, because it was held for at least 50. The table then says what it really was, as in `50: 1/1 (really 55 to 55 ms)`. And if no try came near a value (4 ms more, or a tenth more for a long pause), the limit is the shortest pause that was really tried: **from 55 ms**, not from 50. For double clicks the value itself stays, because there the shorter pause is the easier one.

A row of keys counts for a value only when all its pauses lie near this one value, and in the Calculator all the times the keys were held, too. For `keys.after.window` the pauses between the letters have to be right, for `double.far.*` the pause between the clicks has to be far below the limit. Rows and pairs that are not like that count for no value, but stay in the numbers, and `notes.txt` lists them with their shortest and longest pause. Only a try whose real time is not known is left out, with a note.

**How exact `late.*` is.** A change is seen only by the next look after it, and looks at the tree and at the picture take turns. So a `late.*` time can be too long by about two looks of its own kind and one of the other. `look.*` for the same place says how long those are. On the web page it can also be a little too short, because the page's word takes a moment to arrive.

**These are virtual machines, not laptops.** GitHub's Macs are virtual machines on Apple hardware. What macOS and the apps do with a click is the same as on any Mac. The times are not: expect others on a laptop on a desk. Each file says so with `virtual`.

## The atlas

Whoever writes tests of user interfaces works with the accessibility tree: it says which buttons, fields and lists a window has. But what does it say about the save sheet of TextEdit, about the Finder in its four views, about System Settings? Which buttons have no name there? How late does a sheet come into the tree? The atlas goes through about thirty apps and places that come with macOS and need no account, brings each into its few telling states with harmless steps, and writes down what is there.

### Start it

**On GitHub.** Open Actions, choose Atlas, press Run workflow. It never starts by itself.

- `kinds`: which kind of Mac, as above.
- `part`: the places are shared out among 6 parts, one job each, so that every job has the time it needs. `node atlas/places.js` says what is in each. `all` takes them all; five jobs run at a time.

A job ends after 20 minutes at the latest; the visit itself has 12 of them. `all` with `all` are 30 jobs.

The atlas is new. Its limits are planned, not measured, and the names of menus and pages were looked up on macOS 27, so expect some states marked "not reached" on the others. Begin with `macos-26` and one part.

**On a Mac of your own**, only if it is there for tests: the atlas opens apps and ends them, also those that were open before, and types. It leaves behind what it made: a note, a sticky note, a reminder, an event, a contact, a playlist, a shortcut, a board, perhaps a small file in Downloads, and other settings of some views.

    ./run.sh build atlas
    ./run.sh atlas 2 --this-mac-is-only-for-tests
    ./run.sh atlas finder,safari --this-mac-is-only-for-tests
    ./run.sh index

It needs the same two rights as above. Each run overwrites the one before in `atlas-results/`.

### What it does in each place

It opens the app, passes the page that welcomes (and writes it down), unless that page speaks of terms, and then goes from state to state: a new document, the save sheet, the settings, a menu that is open. Which steps lead to which state stands in [atlas/places.js](atlas/places.js), and only there. For each state it waits until the tree stands still, reads all of it, reads the menus without opening them, takes a small picture, and says what is new since the state before.

Then it tries a few controls, but only kinds that harm nobody and only where the way back is known: tabs, disclosure triangles, segmented controls in a toolbar, steppers, pop-up menus that are closed again, and, on its own page in Safari, switches and check boxes. Each is clicked with the mouse, put back, and then asked for its own action (`AXPress`). [atlas/tries.js](atlas/tries.js) has the list.

System Settings, Disk Utility, Mail, Messages, the menu bar, Control Center and the Dock are only looked at. Nothing that is called Delete, Send, Buy, Sign In, Agree, Allow or the like is ever pressed. A place that asks for an account, a password or an agreement is written down once, answered with Escape and left (in System Settings only that page); one that hangs is ended and left, and the next one goes on. The keys of a step are only sent while the app they are meant for is in front.

### What the files hold

- `index.md`: everything in one readable page, which also stands on the page of the run: each state with its steps, how many of its controls have no name, and its times; what clicks did; all controls without a name.
- `run.json`: what was visited, what was not and why, which Mac it was.
- `states/<place>-<number>-<state>.json`: one state.
- `pictures/`: a small picture of most states. Pages that are known to show the name or the number of the Mac have none.

A state has:

| key | what |
|---|---|
| `how` | the steps from the state before to this one |
| `reached` | whether what belongs to this state was there. If not, the file shows what was there instead |
| `ms` | `first`: from the last step until the tree was another one. `still`: until its last change, after which nothing came for 400 ms. `look`: how long one look took; both times can be too long by that. `opened`, in the first state: the start of the app until it had a window, until the window was in the tree, and until it stood still. `read`: how long reading everything took |
| `windows` | windows, sheets and open menus |
| `elements` | everything that somebody could use or read, in the order of the tree. `i` is its number, `in` the number of the next one that holds it, then `role`, `sub` (the subrole), `name`, `id`, `value`, `at` and `size` in points, `does` (the actions it offers), and, only if so, `off`, `focused`, `chosen`, `open`, `modal`. `kids`: so many children it really has, where not all were read |
| `from` | where the name comes from: `title`, `description`, `value`, `label` (another element is its title), `placeholder`, `help`, `text inside` (it has no name, but the first words in it), `kind` (it has none, but its subrole says it) |
| `counts` | how many elements of each role there are, also the empty groups that `elements` leaves out |
| `menus` | every menu item with its shortcut, whether it can be used (`off`) and whether it is ticked. Later states only have `menuNews` |
| `news`, `came`, `went`, `changed` | the difference to the state before: numbers and lists. Elements are the same when role, identifier, name and what holds them are the same |
| `tries` | what clicks did: whether the state of the control changed or a menu opened, after how many ms the tree had it, what macOS found under the mouse if not the control itself (`under`), whether one control of this role and name was there afterwards (`again`), and on the own page what the page got (`told`) |
| `asks`, `others`, `notes`, `cut` | what asked for an account, a password or an agreement, whose other windows lay there, what went wrong, and whether something was left out for its number or its time |

`node atlas/index.js <folder>` joins the artifacts of several runs in one index.

### What it can't say

- It sees new, empty Macs without an account, in English. With an account, with content or in another language apps look different, and names of elements change with macOS.
- The Macs are virtual, so the times are not those of a laptop, as above. A `first` below the time of a `look` means only "at once".
- It says what the accessibility tree says. What can only be seen in the picture isn't in it, and that is often the interesting part: compare the two.
- A menu item can be gray in a closed menu and not in an open one: some apps decide it only when the menu opens.
- Long lists are cut after 80 children, a state after 1,800 elements or 6 seconds. `kids`, `cut` and `notes` say where.
- "Worked" means that the control or the menu said so. Whether the app did the right thing by it, the atlas knows only on its own page.
- "Not reached" often only means that macOS calls something by another name. The picture shows it, and `atlas/places.js` is the place to put it right.

In all texts the names of the Mac and its user, the serial number and addresses of networks are replaced before anything is written. **Pictures can't be cleaned like that.** Pages that are known to show the name or the number of the Mac have none, but others may show what is on that Mac: on GitHub an empty one, on your own whatever is there. Look through them before you pass them on.

## Tests

`./run.sh test` runs all tests that need no screen. The atlas's walk is played there against a pretended Mac.

## Licence

See [LICENSE](LICENSE).
