import AppKit

let words = Array(CommandLine.arguments.dropFirst())
func value(_ name: String) -> String? { words.firstIndex(of: "--" + name).flatMap { $0 + 1 < words.count ? words[$0 + 1] : nil } }
setvbuf(stdout, nil, _IOLBF, 0)

/// Real clicks and other apps only on a machine that GitHub made for this one job, or where somebody says that it is there for tests.
func forTests() -> Bool {
    let e = ProcessInfo.processInfo.environment
    return (e["GITHUB_ACTIONS"] == "true" && e["RUNNER_ENVIRONMENT"] == "github-hosted") || words.contains("--this-mac-is-only-for-tests")
}

switch words.first {
case "windows": runWindows(quiet: words.contains("quiet"))
case "busy":
    // Keeps every core busy until whoever started it ends it, or at the latest after 20 minutes.
    let parent = getppid()
    for _ in 0..<(ProcessInfo.processInfo.activeProcessorCount * 2) { Thread.detachNewThread { var x = 1.0; while true { x = (x + 1.1).squareRoot() * 1.0001; if x < 0 { break } } } }
    until(20 * 60_000, every: 500) { getppid() != parent }
case "check": exit(check() ? 0 : 1)
case "rights": print(json(["rights": rights(), "mac": thisMac()] as [String: Any]))
case "measure":
    guard forTests() else { say("This clicks, types and starts apps. It runs only on a machine that is there for tests."); exit(2) }
    measure()
default: say("habits measure --out <file.json> [--minutes 7] [--web http://127.0.0.1:8123] [--load busy] [--only hold,gap]     measure.js starts it and watches it\nhabits rights     what this program may do here\nhabits check      only its own windows, no real click"); exit(64)
}

func write(_ results: Results, _ passes: Int, _ load: String) {
    var all = results.plain(); all["form"] = 3; all["tool"] = "mac-habits"; all["mac"] = thisMac(); all["load"] = load; all["passes"] = passes
    all["at"] = ISO8601DateFormatter().string(from: Date()); all["rights"] = rights()
    try? json(all).write(toFile: value("out") ?? "habits.json", atomically: true, encoding: .utf8)
}

/// `round`: so many ms every value of it takes once; the first pass gives it as much even when the time is short. `least`: a later pass begins it only when so much is left.
struct Scene { let name: String, round: Double, least: Double, run: (_ first: Bool) -> Void }

/// Plays the scenes one after the other, again and again. Before each it says on its output how long it may take, and afterwards that it is done: measure.js listens and ends it when it hangs.
/// --pass, --after, --without and --warm tell a new start where the last one was ended.
func measure() -> Never {
    // What looks goes before what keeps the Mac busy, and the hand before all (Hand.swift).
    pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE, 0); keepAwake()
    _ = NSApplication.shared
    // An app that doesn't answer is waited for one second, not the usual six.
    AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), 1)
    let results = Results(), load = value("load") ?? "quiet", end = now() + (Double(value("minutes") ?? "7") ?? 7) * 60_000
    let tree = AXIsProcessTrusted(), hands = tree && CGPreflightPostEventAccess(); Pixels.allowed = CGPreflightScreenCaptureAccess()
    if !hands { results.note("rights", "no right to click or to read the tree, so only the starts of apps were measured") }
    if !Pixels.allowed { results.note("rights", "no right to see the screen, so nothing was measured from pictures") }
    else if Pixels.mark(CGRect(x: 0, y: 0, width: 20, height: 20)) == nil { Pixels.allowed = false; results.note("pictures", "macOS gives none although the right is there, so nothing was measured from them") }
    let windows = hands ? Windows(quiet: false) : nil, bench = windows.map { Bench(results: results, windows: $0) }, apps = Apps(results: results, web: value("web"))
    if hands, windows == nil { results.note("tool", "its test windows did not open") }

    var scenes: [Scene] = []
    func own(_ name: String, _ window: String, round: Double, _ run: @escaping (Bench) -> Void) {
        guard let bench, let windows else { return }
        scenes.append(Scene(name: name, round: round * 1000, least: 6_000) { _ in
            windows.ask(["do": "clear"], "clear"); windows.ask(["do": "front", "window": window], "front")
            if !Tree.raise(windows.pid, window == "kit" ? "Habits AppKit" : "Habits SwiftUI") { results.note(window, "did not come to the front") }
            rest(250); if let l = windows.ask(["do": "places"], "places") { windows.learn(l) }
            run(bench)
        })
    }
    func app(_ name: String, round: Double, _ run: @escaping (_ first: Bool) -> Void) { scenes.append(Scene(name: name, round: round * 1000, least: 25_000, run: run)) }
    func top(_ title: String) -> AXUIElement? { windows.flatMap { w in Tree.windows(w.pid).first { Tree.text($0, "AXTitle") == title } } }
    if hands {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("habits-folder"); try? FileManager.default.createDirectory(at: folder.appendingPathComponent("habit-0folder"), withIntermediateDirectories: true)
        for n in 100..<300 { FileManager.default.createFile(atPath: folder.appendingPathComponent("habit-\(n).txt").path, contents: Data()) }
        // What matters most comes first, what mostly waits for apps to start comes last.
        app("calculator", round: 60) { apps.calculator(first: $0) }
        own("hold", "kit", round: 12) { b in for _ in 0..<3 { b.hold("raw", "raw", window: "kit"); b.hold("appkit", "a", window: "kit") } }
        own("hold-swiftui", "swift", round: 8) { b in for _ in 0..<3 { b.hold("swiftui", "s-a", window: "swift") } }
        own("gap", "kit", round: 15) { $0.gap("appkit", "a", "b", window: "kit") }
        own("gap-swiftui", "swift", round: 15) { $0.gap("swiftui", "s-a", "s-b", window: "swift") }
        own("double", "kit", round: 32) { $0.double() }
        own("keys", "kit", round: 14) { $0.keys() }
        own("sheets", "kit", round: 12) { $0.sheets() }
        own("menus", "kit", round: 12) { $0.menus() }
        own("behind", "kit", round: 10) { $0.behind(NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first) }
        own("late", "kit", round: 8) { b in let tree = top("Habits AppKit"); for _ in 0..<8 { b.late("appkit", count: "count", total: "total", patch: "patch", window: "kit", tree: tree) } }
        own("late-swiftui", "swift", round: 8) { b in let tree = top("Habits SwiftUI"); for _ in 0..<8 { b.late("swiftui", count: "s-count", total: "s-total", patch: "s-patch", window: "swift", tree: tree) } }
        app("textedit", round: 25) { apps.textEdit(first: $0) }
        app("finder", round: 25) { _ in apps.finder(folder: folder) }
        app("safari", round: 35) { apps.safari(first: $0) }
        app("settings", round: 25) { apps.settings(first: $0) }
    } else { app("starts", round: 25) { apps.starts(first: $0) } }

    let without = Set((value("without") ?? "").split(separator: ",").map(String.init)), only = value("only").map { Set($0.split(separator: ",").map(String.init)) }
    let all = scenes.filter { !without.contains($0.name) && only?.contains($0.name) ?? true }
    // `first`: no app has been started on this Mac yet. With --warm an earlier start of this tool has done that.
    var pass = Int(value("pass") ?? "") ?? 0, left = all
    if let after = value("after"), let at = scenes.firstIndex(where: { $0.name == after }) { let gone = Set(scenes[...at].map(\.name)); left = all.filter { !gone.contains($0.name) }; apps.tidy() }
    results.planned = Bench.plan.filter { p in all.contains { $0.name == p.scene } }; write(results, pass, load)
    while !all.isEmpty {
        var played = 0
        for (i, scene) in left.enumerated() {
            // The first pass begins everything, however short the time is: it shows what is missing. Later ones only begin what still fits in.
            if pass > 0, end - now() < scene.least { continue }
            let first = pass == 0 && !words.contains("--warm"), from = now(), share = max(pass == 0 ? scene.round : scene.least, (end - from) / Double(left.count - i)); sceneEnd = from + share
            print(json(["scene": scene.name, "pass": pass, "limit": share + 25_000])); scene.run(first); print(json(["done": scene.name]))
            results.scene(scene.name, pass, now() - from, cut: now() > sceneEnd); write(results, pass, load); played += 1
        }
        // Nothing fitted in any more, or a whole pass brought nothing at all.
        if played == 0 ? pass > 0 : results.empty { break }
        pass += 1; left = all
    }
    sceneEnd = .infinity; windows?.quit(); write(results, pass, load)
    exit(hands && Pixels.allowed ? 0 : 3)
}
