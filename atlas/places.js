"use strict";
/* What the atlas visits: apps and places that come with macOS and need no account, and the harmless steps that bring each into its few telling states.

   A place: { name, app: bundle id, limit: seconds it may take, states }, and if needed
     files      what it is opened with ($files is the folder with the examples that walk.js makes, $page the tool's own page)
     look       true: only looked at. Nothing in it is clicked, and no control is tried
     own        true: the tool's own page, where every control may be tried
     first      true: only its first page, whatever it asks
     of         where its elements are: "AXWindows" unless said otherwise
     each       true: every state stands for itself; if one asks for a password, the others are still visited
     over       true: it lies over the other apps (Spotlight, the Dock ...) and is not brought to the front
   A state: { name, do: steps }, and if needed
     need       what has to be there afterwards. If it isn't, the steps in `or` are tried, and then the state is written down as "not reached"
     menus      true: also looks into the menus that are open
     picture    false: no picture, because the page shows what belongs to this one Mac (its name, its serial number)
     tries      false: no control is tried here
   Steps: ["keys", "cmd+n"]  ["type", "words"]  ["menu", /^View$/, /^as List$/]  ["press", what]  ["click", what]  ["right", what]  ["twice", what]
          ["open", files...]  ["url", address]  ["wait", ms]  ["front"]
   `what` names an element: { role, sub, name, id, value, text (name or value), in: what, nth }, words exactly (large and small letters are the same) or as an expression.
   Names are in English, as on GitHub's Macs. */

// The first start of an app often shows a page that says what is new. These lead on, the most private one first. Nothing here agrees to anything or signs in.
const WAYS_ON = ["Don't Allow", "Not Now", "Skip", "Later", "Maybe Later", "Continue", "Get Started", "Start Using Freeform", "Close", "Done"];
// No step and no try ever presses anything that is called like this. A test holds the plan against it.
const NEVER = /\b(?:delete|erase|remove|send|buy|pay|subscribe|agree|accept|sign ?in|log ?in|sign ?up|log ?out|sign ?out|restart|shut ?down|sleep|reset|install|update now|upgrade|enable|turn (?:on|off)|unlock|format|partition|restore|empty trash|start listening|allow)\b/i;
/** The name of a menu in the menu bar ("Format") only opens it. */
const never = (name, role) => role !== "AXMenuBarItem" && NEVER.test(name) && !/^don['’]t allow$/i.test(name);

const named = (role, name) => ({ role, name }), window = { role: "AXWindow" };
const escape = ["keys", "escape"], close = ["keys", "cmd+w"], settings = { name: "settings", do: [["keys", "cmd+,"], ["wait", 300]], need: window };

/* System Settings: one state for each page, only looked at. The address is the page's own name, as macOS has it on the disk. */
const pane = (name, id, more) => ({ name, do: [["url", "x-apple.systempreferences:" + id]], tries: false, ...more }), hidden = { picture: false };
const PANES = [
  pane("wi-fi", "com.apple.wifi-settings-extension", hidden), pane("bluetooth", "com.apple.BluetoothSettings", hidden), pane("network", "com.apple.Network-Settings.extension", hidden),
  pane("battery", "com.apple.Battery-Settings.extension"), pane("general", "com.apple.systempreferences.GeneralSettings"), pane("about", "com.apple.SystemProfiler.AboutExtension", hidden),
  pane("software update", "com.apple.Software-Update-Settings.extension"), pane("storage", "com.apple.settings.Storage"), pane("airdrop and handoff", "com.apple.AirDrop-Handoff-Settings.extension"),
  pane("login items", "com.apple.LoginItems-Settings.extension"), pane("language and region", "com.apple.Localization-Settings.extension"), pane("date and time", "com.apple.Date-Time-Settings.extension"),
  pane("sharing", "com.apple.Sharing-Settings.extension", hidden), pane("time machine", "com.apple.Time-Machine-Settings.extension"), pane("startup disk", "com.apple.Startup-Disk-Settings.extension"),
  pane("accessibility", "com.apple.Accessibility-Settings.extension"), pane("appearance", "com.apple.Appearance-Settings.extension"), pane("control center", "com.apple.ControlCenter-Settings.extension"),
  pane("desktop and dock", "com.apple.Desktop-Settings.extension"), pane("displays", "com.apple.Displays-Settings.extension"), pane("screen saver", "com.apple.ScreenSaver-Settings.extension"),
  pane("siri", "com.apple.Siri-Settings.extension"), pane("spotlight", "com.apple.Spotlight-Settings.extension"), pane("wallpaper", "com.apple.Wallpaper-Settings.extension"),
  pane("notifications", "com.apple.Notifications-Settings.extension"), pane("sound", "com.apple.Sound-Settings.extension"), pane("focus", "com.apple.Focus-Settings.extension"),
  pane("screen time", "com.apple.Screen-Time-Settings.extension"), pane("lock screen", "com.apple.Lock-Screen-Settings.extension"), pane("privacy and security", "com.apple.settings.PrivacySecurity.extension"),
  pane("users and groups", "com.apple.Users-Groups-Settings.extension", hidden), pane("internet accounts", "com.apple.Internet-Accounts-Settings.extension"), pane("game center", "com.apple.Game-Center-Settings.extension"),
  pane("wallet", "com.apple.WalletSettingsExtension"), pane("keyboard", "com.apple.Keyboard-Settings.extension"), pane("mouse", "com.apple.Mouse-Settings.extension"), pane("trackpad", "com.apple.Trackpad-Settings.extension"),
  pane("printers", "com.apple.Print-Scan-Settings.extension", hidden),
];
const settingsPlace = (name, panes) => ({ name, app: "com.apple.systempreferences", look: true, each: true, limit: 300, states: [{ name: "first page", do: [], need: window, tries: false }, ...panes] });

const PLACES = [
  { name: "finder", app: "com.apple.finder", files: ["$files"], limit: 210, states: [
    { name: "icons", do: [["menu", /^View$/, /^as Icons$/]], need: { role: /^AX(?:Image|Group|Button|TextField|StaticText)$/, text: /^letter/ },
      or: [["menu", /^File$/, /^New Finder Window$/], ["wait", 800], ["keys", "cmd+shift+g"], ["wait", 900], ["type", "$files\n"], ["wait", 900], ["menu", /^View$/, /^as Icons$/]] },
    { name: "list", do: [["menu", /^View$/, /^as List$/]], need: { role: "AXOutline" } },
    { name: "columns", do: [["menu", /^View$/, /^as Columns$/]], need: { role: "AXBrowser" } },
    { name: "gallery", do: [["menu", /^View$/, /^as Gallery$/]] },
    { name: "one file chosen", do: [["menu", /^View$/, /^as List$/], ["wait", 400], ["click", { text: /^letter/, role: /^AX(?:TextField|StaticText)$/ }]] },
    { name: "get info", do: [["keys", "cmd+i"]], need: { role: "AXWindow", name: /Info$/ } },
    { name: "menu of a file", do: [close, ["wait", 300], ["right", { text: /^letter/, role: /^AX(?:TextField|StaticText)$/ }]], menus: true, need: { role: "AXMenuItem" }, tries: false },
    { name: "renaming", do: [escape, ["wait", 300], ["click", { text: /^letter/, role: /^AX(?:TextField|StaticText)$/ }], ["wait", 700], ["keys", "return"]], tries: false },
    { name: "new folder", do: [escape, ["keys", "cmd+shift+n"]], tries: false },
    { name: "folder named", do: [["type", "Named by the atlas\n"]], need: { text: "Named by the atlas" }, tries: false },
    { name: "search", do: [["keys", "cmd+f"], ["wait", 500], ["type", "apples"]], need: { role: /^AX(?:TextField|ComboBox)$/, value: /^apples$/ }, tries: false },
    { name: "trash", do: [escape, ["wait", 200], escape, ["open", "$home/.Trash"]], need: { role: "AXWindow", name: /^(?:Trash|Bin)$/ }, or: [["press", { app: "com.apple.dock", role: "AXDockItem", name: /^(?:Trash|Bin)$/ }]], tries: false },
    settings ] },
  { name: "textedit", app: "com.apple.TextEdit", files: ["$files/letter.txt"], limit: 190, states: [
    { name: "a text file", do: [], need: { role: "AXTextArea" } },
    { name: "new document", do: [["menu", /^File$/, /^New$/]], need: { role: "AXWindow", name: /^Untitled/ } },
    { name: "with words", do: [["type", "Apples and pears, and apples again.\nA second line."]], need: { role: "AXTextArea", value: /second line/ }, tries: false },
    { name: "words chosen", do: [["keys", "cmd+a"]], tries: false },
    { name: "find", do: [["keys", "cmd+f"], ["wait", 300], ["type", "apples"]], tries: false },
    { name: "find and replace", do: [["keys", "cmd+alt+f"]], tries: false },
    { name: "save sheet", do: [escape, ["keys", "cmd+s"]], need: { role: "AXSheet" } },
    { name: "open panel", do: [escape, ["wait", 500], ["keys", "cmd+o"]], need: { name: "Open", role: /^AX(?:Window|Button|Sheet)$/ } },
    { name: "print sheet", do: [escape, ["wait", 500], ["keys", "cmd+p"]], need: { role: "AXSheet" } },
    { name: "fonts", do: [escape, ["wait", 500], ["keys", "cmd+t"]] },
    { name: "closing asks", do: [["keys", "cmd+t"], ["wait", 400], close], need: { role: "AXSheet" }, tries: false },
    { name: "settings", do: [escape, ["wait", 400], ["keys", "cmd+,"]], need: { role: "AXWindow", name: /settings|preferences|new document/i } } ] },
  { name: "menus", app: "com.apple.TextEdit", files: ["$files/letter.txt"], limit: 60, apple: true, states: [
    { name: "closed", do: [], tries: false },
    ...["Apple", "File", "Edit", "Format", "View", "Window", "Help"].map((name) => ({ name: "menu " + name, do: [...(name === "Apple" ? [] : [escape, ["wait", 250]]), ["click", { app: "com.apple.TextEdit", of: "AXMenuBar", role: "AXMenuBarItem", name }]], menus: true, need: { role: "AXMenuItem" }, tries: false })),
    { name: "a menu in a menu", do: [escape, ["wait", 250], ["click", { app: "com.apple.TextEdit", of: "AXMenuBar", role: "AXMenuBarItem", name: "Edit" }], ["wait", 400], ["click", { of: "menus", role: "AXMenuItem", name: "Find" }]], menus: true, tries: false } ] },
  { name: "safari", app: "com.apple.Safari", files: ["$page"], own: true, limit: 260, states: [
    { name: "own page", do: [["wait", 1500]], need: { role: "AXHeading", name: "Atlas page" }, or: [["keys", "cmd+l"], ["wait", 500], ["type", "$page\n"], ["wait", 2500]] },
    { name: "filled in", do: [["click", { role: "AXTextField", name: "First name" }], ["type", "Ada\tLovelace\tada@example.com"]], need: { role: "AXTextField", name: "Last name", value: /Lovelace/ } },
    { name: "suggestions", do: [["click", { role: /^AX(?:ComboBox|TextField)$/, name: "City" }], ["type", "ro"]], tries: false },
    { name: "dialog of the page", do: [escape, ["press", named("AXButton", "Open dialog")]], need: { name: "Keep this example?" }, tries: false },
    { name: "alert", do: [["press", named("AXButton", "Keep it")], ["wait", 300], ["click", named("AXButton", "Say something")]], tries: false },
    { name: "long list", do: [["keys", "return"], ["wait", 400], ["press", named("AXLink", "To the long list")]], tries: false },
    { name: "late part", do: [["press", named("AXLink", "To the top")], ["wait", 300], ["press", named("AXButton", "Bring more")], ["wait", 1200]], need: { name: "Here is more" }, tries: false },
    { name: "find on the page", do: [["keys", "cmd+f"], ["wait", 400], ["type", "apples"]], tries: false },
    { name: "second tab", do: [escape, ["keys", "cmd+t"], ["wait", 800], ["type", "$page/second\n"], ["wait", 1500]], need: { role: "AXHeading", name: "Second page" }, tries: false },
    { name: "tab overview", do: [["menu", /^View$/, /^Show Tab Overview$/]], tries: false },
    { name: "sidebar", do: [escape, ["wait", 500], ["menu", /^View$/, /^Show Sidebar$/]], tries: false },
    { name: "download asks", do: [["menu", /^View$/, /^Hide Sidebar$/], ["wait", 300], ["click", named("AXLink", "A small file")]], tries: false },
    { name: "downloads", do: [escape, ["wait", 300], ["menu", /^View$/, /^Show Downloads$/]], tries: false },
    { name: "history", do: [escape, ["wait", 300], ["menu", /^History$/, /^Show (?:All )?History$/]], tries: false },
    { name: "private window", do: [["menu", /^File$/, /^New Private Window$/]], tries: false },
    { name: "settings", do: [close, ["wait", 400], ["keys", "cmd+,"]], tries: false },
    ...["Tabs", "AutoFill", "Search", "Privacy", "Websites", "Advanced"].map((name) => ({ name: "settings " + name, do: [["click", { role: /^AX(?:Button|RadioButton)$/, name, in: { role: "AXToolbar" } }]], tries: false })) ] },
  settingsPlace("settings 1", PANES.slice(0, 19)),
  settingsPlace("settings 2", PANES.slice(19)),
  { name: "notes", app: "com.apple.Notes", limit: 90, states: [
    { name: "first page", do: [], need: window },
    { name: "new note", do: [["menu", /^File$/, /^New Note$/], ["wait", 500], ["type", "Atlas note\nApples, pears"]], need: { role: "AXTextArea", value: /pears/ } },
    { name: "checklist", do: [["type", "\n"], ["keys", "cmd+shift+l"], ["type", "first\nsecond"]], tries: false },
    { name: "table", do: [["type", "\n\n"], ["keys", "cmd+alt+t"]], tries: false },
    { name: "gallery", do: [["menu", /^View$/, /^as Gallery$/]], tries: false },
    { name: "search", do: [["menu", /^View$/, /^as List$/], ["keys", "cmd+alt+f"], ["wait", 300], ["type", "apples"]], tries: false } ] },
  { name: "reminders", app: "com.apple.reminders", limit: 80, states: [
    { name: "first page", do: [], need: window },
    { name: "new reminder", do: [["menu", /^File$/, /^New Reminder$/], ["wait", 400], ["type", "Buy apples"]] },
    { name: "details", do: [["keys", "cmd+i"]], tries: true },
    { name: "new list", do: [escape, ["wait", 300], ["menu", /^File$/, /^New List/]], tries: false },
    { name: "search", do: [escape, ["wait", 300], ["keys", "cmd+f"], ["type", "apples"]], tries: false } ] },
  { name: "calendar", app: "com.apple.iCal", limit: 110, states: [
    { name: "first page", do: [], need: window },
    ...["Day", "Week", "Month", "Year"].map((name) => ({ name: name.toLowerCase(), do: [["menu", /^View$/, new RegExp(`^(?:By |as )?${name}$`)]], tries: name === "Month" })),
    { name: "new event", do: [["menu", /^View$/, /^(?:By |as )?Week$/], ["wait", 400], ["menu", /^File$/, /^New Event$/]], tries: false },
    { name: "event named", do: [["type", "Atlas\n"], ["wait", 300], ["keys", "cmd+e"]] },
    { name: "search", do: [escape, ["keys", "cmd+f"], ["wait", 300], ["type", "Atlas\n"]], tries: false } ] },
  { name: "contacts", app: "com.apple.AddressBook", limit: 70, states: [
    { name: "first page", do: [], need: window },
    { name: "new contact", do: [["menu", /^File$/, /^New Contact$/], ["wait", 400], ["type", "Ada\tLovelace"]] },
    { name: "contact saved", do: [["press", named("AXButton", "Done")]], tries: false },
    { name: "search", do: [["keys", "cmd+f"], ["type", "ada"]], tries: false } ] },
  { name: "calculator", app: "com.apple.calculator", limit: 90, states: [
    { name: "basic", do: [["menu", /^View$/, /^Basic$/]], need: { role: "AXButton", name: /^(?:5|five)$/i } },
    { name: "with a result", do: [["keys", "1"], ["keys", "2"], ["keys", "shift+8"], ["keys", "3"], ["keys", "="]], tries: false },
    { name: "scientific", do: [["menu", /^View$/, /^Scientific$/]] },
    { name: "programmer", do: [["menu", /^View$/, /^Programmer$/]] },
    { name: "math notes", do: [["menu", /^View$/, /^Math Notes/]], tries: false },
    { name: "convert", do: [["menu", /^View$/, /^Basic$/], ["wait", 400], ["menu", /^View$/, /^Convert$/]] },
    { name: "history", do: [["menu", /^View$/, /^Convert$/], ["wait", 300], ["menu", /^View$/, /^Show (?:History|Paper Tape)$/]], tries: false } ] },
  { name: "preview", app: "com.apple.Preview", files: ["$files/picture.png"], limit: 120, states: [
    { name: "picture", do: [], need: window },
    { name: "markup", do: [["menu", /^View$/, /^Show Markup Toolbar$/]] },
    { name: "adjust size", do: [["menu", /^Tools$/, /^Adjust Size/]], need: { role: "AXSheet" } },
    { name: "export", do: [escape, ["wait", 400], ["menu", /^File$/, /^Export…$/]], need: { role: "AXSheet" }, tries: false },
    { name: "pdf", do: [escape, ["wait", 400], ["open", "$files/paper.pdf"]], need: { role: "AXWindow", name: /^paper/ } },
    { name: "pdf with thumbnails", do: [["menu", /^View$/, /^Thumbnails$/]] },
    { name: "find in pdf", do: [["keys", "cmd+f"], ["wait", 300], ["type", "apples"]], tries: false },
    { name: "inspector", do: [["keys", "cmd+i"]] } ] },
  { name: "clock", app: "com.apple.clock", limit: 80, states: [
    { name: "first page", do: [], need: window },
    ...["World Clock", "Alarms", "Stopwatch", "Timers"].map((name) => ({ name: name.toLowerCase(), do: [["click", { role: /^AX(?:RadioButton|Button)$/, name }]], tries: name === "Timers" })),
    { name: "new alarm", do: [["click", { role: /^AX(?:RadioButton|Button)$/, name: "Alarms" }], ["wait", 300], ["press", { role: "AXButton", name: /^Add(?: Alarm)?$/ }]] } ] },
  { name: "weather", app: "com.apple.weather", limit: 60, states: [
    { name: "first page", do: [["wait", 1500]], need: window },
    { name: "search", do: [["keys", "cmd+f"], ["wait", 300], ["type", "Rome"], ["wait", 1200]], tries: false } ] },
  { name: "maps", app: "com.apple.Maps", limit: 80, states: [
    { name: "first page", do: [["wait", 1500]], need: window },
    { name: "satellite", do: [["menu", /^View$/, /^Satellite$/]], tries: false },
    { name: "search", do: [["keys", "cmd+f"], ["wait", 300], ["type", "Colosseum"], ["wait", 1500]], tries: false },
    { name: "a place", do: [["keys", "return"], ["wait", 1500]], tries: false } ] },
  { name: "music", app: "com.apple.Music", limit: 70, states: [
    { name: "first page", do: [["wait", 1500]], need: window },
    { name: "songs", do: [["click", { name: "Songs", role: /^AX(?:StaticText|Row|Cell|Button)$/ }]], tries: false },
    { name: "new playlist", do: [["menu", /^File$/, /^New$/, /^Playlist$/]], tries: false } ] },
  { name: "photos", app: "com.apple.Photos", limit: 70, states: [
    { name: "first page", do: [["wait", 1500]], need: window },
    { name: "search", do: [["keys", "cmd+f"], ["wait", 300], ["type", "apples"]], tries: false } ] },
  { name: "podcasts", app: "com.apple.podcasts", limit: 60, states: [
    { name: "first page", do: [["wait", 1500]], need: window },
    { name: "search", do: [["keys", "cmd+f"], ["wait", 300], ["type", "science"], ["wait", 1200]], tries: false } ] },
  { name: "books", app: "com.apple.iBooksX", limit: 60, states: [
    { name: "first page", do: [["wait", 1500]], need: window },
    { name: "pdfs", do: [["click", { name: "PDFs", role: /^AX(?:StaticText|Row|Cell|Button)$/ }]], tries: false } ] },
  { name: "dictionary", app: "com.apple.Dictionary", limit: 50, states: [
    { name: "first page", do: [], need: window },
    { name: "a word", do: [["keys", "cmd+alt+f"], ["wait", 200], ["type", "atlas\n"], ["wait", 800]] } ] },
  { name: "font book", app: "com.apple.FontBook", limit: 80, states: [
    { name: "first page", do: [["wait", 800]], need: window },
    { name: "as list", do: [["menu", /^View$/, /^(?:as )?List$/]], tries: false },
    { name: "search", do: [["keys", "cmd+f"], ["wait", 300], ["type", "Helvetica"]], tries: false } ] },
  { name: "stickies", app: "com.apple.Stickies", limit: 45, states: [
    { name: "first page", do: [], need: window },
    { name: "new note", do: [["menu", /^File$/, /^New Note$/], ["wait", 300], ["type", "Apples and pears"]] } ] },
  { name: "terminal", app: "com.apple.Terminal", limit: 80, states: [
    // The name of the machine stands in front of every line until it is told not to.
    { name: "first page", do: [["wait", 800], ["type", "PS1='% '; clear\n"], ["wait", 400]], need: window },
    { name: "a command ran", do: [["type", "echo apples && ls /\n"]], need: { role: "AXTextArea", value: /apples/ }, tries: false },
    { name: "second tab", do: [["keys", "cmd+t"], ["wait", 800], ["type", "PS1='% '; clear\n"]] },
    { name: "find", do: [["keys", "cmd+f"], ["wait", 300], ["type", "apples"]], tries: false },
    settings ] },
  { name: "activity monitor", app: "com.apple.ActivityMonitor", limit: 80, states: [
    { name: "first page", do: [["wait", 1000]], need: window },
    ...["Memory", "Energy", "Disk", "Network"].map((name) => ({ name: name.toLowerCase(), do: [["click", { role: "AXRadioButton", name }]], tries: false })),
    { name: "search", do: [["keys", "cmd+f"], ["wait", 200], ["type", "finder"]], tries: false } ] },
  { name: "disk utility", app: "com.apple.DiskUtility", look: true, limit: 45, states: [
    { name: "first page", do: [["wait", 1000]], need: window },
    { name: "all devices", do: [["menu", /^View$/, /^Show All Devices$/]] } ] },
  { name: "screenshot", app: "com.apple.screenshot.launcher", shows: "com.apple.screencaptureui", over: true, limit: 45, states: [
    { name: "first page", do: [], need: { role: /^AX(?:Button|RadioButton|CheckBox)$/ }, or: [["keys", "cmd+shift+5"]], tries: false },
    { name: "options", do: [["press", { role: /^AX(?:MenuButton|PopUpButton|Button)$/, name: "Options" }]], menus: true, tries: false } ], after: [escape, escape] },
  { name: "shortcuts", app: "com.apple.shortcuts", limit: 70, states: [
    { name: "first page", do: [["wait", 800]], need: window },
    { name: "gallery", do: [["click", { name: "Gallery", role: /^AX(?:StaticText|Row|Cell|Button)$/ }], ["wait", 1200]], tries: false },
    { name: "new shortcut", do: [["menu", /^File$/, /^New Shortcut$/], ["wait", 600]] } ] },
  { name: "voice memos", app: "com.apple.VoiceMemos", limit: 40, states: [{ name: "first page", do: [["wait", 800]], need: window }] },
  { name: "freeform", app: "com.apple.freeform", limit: 70, states: [
    { name: "first page", do: [["wait", 800]], need: window },
    { name: "new board", do: [["menu", /^File$/, /^New Board$/], ["wait", 800]] } ] },
  { name: "mail", app: "com.apple.mail", first: true, look: true, limit: 40, states: [{ name: "first page", do: [["wait", 1500]], need: window }] },
  { name: "messages", app: "com.apple.MobileSMS", first: true, look: true, limit: 40, states: [{ name: "first page", do: [["wait", 1500]], need: window }] },
  { name: "spotlight", app: "com.apple.Spotlight", there: true, over: true, limit: 50, states: [
    { name: "open", do: [["keys", "cmd+space"], ["wait", 500]], need: { role: /^AX(?:TextField|ComboBox|TextArea)$/ }, tries: false },
    { name: "results", do: [["type", "calcul"], ["wait", 1200]], tries: false },
    { name: "a sum", do: [["keys", "cmd+a"], ["type", "12*3"], ["wait", 800]], tries: false } ], after: [escape, escape, escape] },
  { name: "menu bar", bars: true, over: true, look: true, limit: 45, states: [{ name: "right end", do: [] }] },
  { name: "control center", app: "com.apple.controlcenter", there: true, over: true, look: true, limit: 60, states: [
    { name: "open", do: [["press", { bars: true, id: /controlcenter/i }]], need: window, or: [["click", { bars: true, name: /^Control Cent(?:er|re)$/ }]] },
    { name: "clock", do: [escape, ["wait", 500], ["press", { bars: true, id: /clock/i }]], or: [["click", { bars: true, name: /^Clock$/ }]] } ], after: [escape, escape] },
  { name: "dock", app: "com.apple.dock", there: true, over: true, look: true, of: "AXChildren", limit: 60, states: [
    { name: "at rest", do: [], need: { role: "AXDockItem" } },
    { name: "menu of an app", do: [["right", { app: "com.apple.dock", of: "AXChildren", role: "AXDockItem", name: "Finder" }]], menus: true, need: { role: "AXMenuItem" } },
    { name: "mission control", do: [escape, ["wait", 400], ["keys", "ctrl+up"], ["wait", 800]] } ], after: [escape, escape] },
];

/** Shares the places out, so that every part has about the same time and none more than `most` seconds. The longest go first, each to the part with the most room; within a part the order of the list stays. */
function split(places = PLACES, parts = PARTS, most = MOST) {
  const out = Array.from({ length: parts }, () => ({ seconds: 0, places: [] }));
  for (const place of [...places].sort((a, b) => b.limit - a.limit)) { const to = out.reduce((a, b) => (b.seconds < a.seconds ? b : a)); to.places.push(place); to.seconds += place.limit; }
  for (const part of out) { part.places.sort((a, b) => places.indexOf(a) - places.indexOf(b)); if (part.seconds > most) throw Error(`a part needs ${part.seconds} s, more than ${most}: more parts, or shorter places`); }
  return out;
}
// A runner has 12 minutes for the visit. So every place gets the whole time it may take, also on a slow Mac, and most need much less.
const PARTS = 6, MOST = 600;

/** The places somebody asked for: "2" is a part, "finder,safari" are names, "all" is everything. */
function chosen(word = "all") {
  if (word === "all") return PLACES;
  if (/^\d+$/.test(word)) { const part = split()[+word - 1]; if (!part) throw Error(`there are ${PARTS} parts`); return part.places; }
  return word.split(",").map((name) => { const found = PLACES.find((p) => p.name === name.trim()); if (!found) throw Error(`no place is called "${name.trim()}". There are: ${PLACES.map((p) => p.name).join(", ")}`); return found; });
}
module.exports = { PLACES, PARTS, MOST, never, WAYS_ON, split, chosen };
if (require.main === module) for (const [i, part] of split().entries()) console.log(`${i + 1}: ${part.seconds} s at most, ${part.places.reduce((n, p) => n + p.states.length, 0)} states: ${part.places.map((p) => p.name).join(", ")}`);
