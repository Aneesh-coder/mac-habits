import AppKit

/// Does this program measure what it says? Everything in its own windows, which stay behind the others; the clicks are given to them from the inside.
/// Needs no right, moves no pointer, starts no app. What the window server, the tree and other apps do is not part of this check.
func check() -> Bool {
    var wrong = 0
    func be(_ what: String, _ true_: Bool, _ more: String = "") { if !true_ { wrong += 1 }; print((true_ ? "ok   " : "WRONG ") + what + (more.isEmpty ? "" : "  (" + more + ")")) }
    be("letters in order", rightLetters("abcdefgh") == 8 && rightLetters("abxcd") == 4 && rightLetters("bcd") == 0 && rightLetters("acb") == 2)
    /// Never too short, right in the middle, and even the worst of them no longer than a busy moment.
    func waits(_ when: String) {
        for ms in [5.0, 20, 100] {
            let late = Hand.does { (0..<20).map { _ -> Double in let from = now(); Hand.wait(until: from + ms); return now() - from - ms } }.sorted()
            be("waiting is exact, \(Int(ms)) ms" + when, late[0] >= 0 && late[10] < 1 && late[19] < 20, String(format: "20 times: %.2f in the middle, %.2f at worst", ms + late[10], ms + late[19]))
        }
    }
    keepAwake(); waits(""); be("macOS lets the hand go first", Hand.first)
    let busy = Process(); busy.executableURL = Bundle.main.executableURL ?? URL(fileURLWithPath: CommandLine.arguments[0]); busy.arguments = ["busy"]
    if (try? busy.run()) != nil { rest(300); waits(", all cores busy"); busy.terminate(); busy.waitUntilExit() } else { be("all cores can be made busy", false) }
    func tries(_ r: Results, _ habit: String) -> [[String: Any]] { (r.plain()["tries"] as! [[String: Any]]).filter { ($0["habit"] as! String).hasPrefix(habit) } }
    let doubles = ["double.gap.uncounted", "double.gap.counted", "double.far.uncounted", "double.far.counted"], half = Results(), order = half.turns(doubles, "raw")
    for t in order.prefix(10) { half.tried(t, real: [t.x + 70.004], beside: [Beside(meant: 30, real: [31], most: nil)], arrived: 1) }
    be("a try is stored with the time that it really was", tries(half, "double").count == 10 && zip(tries(half, "double"), order).allSatisfy { ($0["real"] as! [Double]) == [$1.x + 70] && $0["x"] as! Double == $1.x })
    let none = Results(); none.tried(order[0], real: [.nan], arrived: 1); be("without a real time none is written down", (tries(none, "double")[0]["real"] as! [Double]).isEmpty && json(none.plain()).count > 20)
    let done = Set(order.prefix(10).map { $0.habit + String($0.x) })
    be("what had no try yet comes first", order.count == 28 && half.turns(doubles, "raw").suffix(10).allSatisfy { done.contains($0.habit + String($0.x)) })
    sceneEnd = now() - 10_100; be("nothing waits when the time of a scene is over", until(5000) { false } == nil && now() - sceneEnd < 11_000); sceneEnd = .infinity
    guard let windows = Windows(quiet: true) else { be("test windows open", false); return false }
    defer { windows.quit() }
    be("test windows open", windows.places["raw"] != nil && windows.places["s-a"] != nil, windows.places.keys.sorted().joined(separator: " "))
    Hands.inside = windows
    let results = Results(), bench = Bench(results: results, windows: windows)
    func one(_ name: String, _ id: String, _ window: String, _ e: String) {
        Hands.insideWindow = window; windows.forget(); Hands.click(windows.middle(id), hold: 30); be(name, windows.next(1500, e, id) != nil)
    }
    one("click on a bare view", "raw", "kit", "up"); one("click on an AppKit button", "a", "kit", "click"); one("click on a SwiftUI button", "s-a", "swift", "click")
    let view = windows.places["window-swift"]!, spot = windows.places["s-a"]!
    be("a SwiftUI button says where it is", view.contains(spot) && spot.width > 20 && spot.minY - view.minY < 80, "\(Int(spot.minX - view.minX)),\(Int(spot.minY - view.minY)) \(Int(spot.width))x\(Int(spot.height))")
    Hands.insideWindow = "kit"; windows.forget(); Hands.click(CGPoint(x: windows.places["raw"]!.minX - 8, y: windows.middle("raw").y), hold: 30); rest(200)
    be("a click beside it is none", windows.seen("up").isEmpty)
    windows.forget(); Hands.click(windows.middle("raw"), hold: 10); rest(20); Hands.click(windows.middle("raw"), hold: 10, clicks: 2); rest(200)
    be("double click is seen as one", windows.seen("down", "raw").compactMap { $0["n"] as? Int } == [1, 2])
    let a = windows.ask(["do": "look"], "look"); Hands.click(windows.middle("count"), hold: 30); rest(250); let b = windows.ask(["do": "look"], "look"), c = windows.ask(["do": "look"], "look")
    let marks = [a, b, c].map { $0?["mark"] as? String ?? "none" }
    be("a changed picture shows, the same one doesn't", !marks.contains("none") && marks[0] != marks[1] && marks[1] == marks[2], (b?["ms"] as? Double).map { String(format: "one look %.1f ms", $0) } ?? "")
    windows.ask(["do": "clear"], "clear"); windows.ask(["do": "focus"], "focus"); windows.forget(); let from8 = now(), times = Hands.letters(8, every: 10, from: from8 + 20); rest(300)
    be("eight letters arrive", windows.seen("text", "text").last?["right"] as? Int == 8)
    be("the pauses before and between them are told", times.count == 8 && between([from8 + 10] + times).allSatisfy { $0 > 9.99 && $0 < 30 })
    windows.ask(["do": "clear"], "clear"); windows.forget(); Hands.click(windows.middle("sheet"), hold: 30)
    if let line = windows.next(1500, "sheet") {
        windows.learn(line); rest(700); if let l = windows.ask(["do": "places"], "places") { windows.learn(l) }
        Hands.insideWindow = "sheet"; Hands.click(windows.middle("ok"), hold: 30); be("the button of a sheet", windows.next(1500, "click", "ok") != nil); Hands.insideWindow = "kit"
    } else { be("a sheet opens", false) }
    windows.ask(["do": "clear"], "clear"); rest(200)
    for _ in 0..<3 { bench.hold("appkit", "a", window: "kit") }; bench.gap("appkit", "a", "b", window: "kit")
    let all = tries(results, "click.")
    be("every try of a pass is stored, none shorter than it was meant to be", all.count == Bench.holds.count * 3 + Bench.gaps.count * 2 && all.allSatisfy { ($0["real"] as! [Double]).first ?? -1 >= $0["x"] as! Double },
       "\(all.count) tries, " + String(format: "%.2f ms too late at worst", all.map { (($0["real"] as! [Double]).first ?? .infinity) - ($0["x"] as! Double) }.max() ?? .infinity))
    be("the result can be written", json(results.plain()).count > 100 && (json(thisMac()).contains("cores")))
    let sheets = Results(); Bench(results: sheets, windows: windows).sheets()
    let shown = tries(sheets, "sheet.click")
    be("a sheet is opened and clicked for every value", shown.count == Bench.delays.count && shown.contains { $0["arrived"] as! Int > 0 }, shown.map { "\($0["real"]!) \($0["arrived"]!)" }.joined(separator: ", "))
    // A fault that the measuring must find: nothing arrives any more.
    let gone = Results(); Bench(results: gone, windows: windows).hold("appkit", "nothing", window: "kit")
    be("lost clicks are counted as lost", tries(gone, "click.hold").count == Bench.holds.count && tries(gone, "click.hold").allSatisfy { $0["arrived"] as! Int == 0 })
    print(wrong == 0 ? "All right." : "\(wrong) wrong."); return wrong == 0
}
