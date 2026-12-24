import AppKit

/// Does this program measure what it says? Everything in its own windows, which stay behind the others; the clicks are given to them from the inside.
/// Needs no right, moves no pointer, starts no app. What the window server, the tree and other apps do is not part of this check.
func check() -> Bool {
    var wrong = 0
    func be(_ what: String, _ true_: Bool, _ more: String = "") { if !true_ { wrong += 1 }; print((true_ ? "ok   " : "WRONG ") + what + (more.isEmpty ? "" : "  (" + more + ")")) }
    be("letters in order", rightLetters("abcdefgh") == 8 && rightLetters("abxcd") == 4 && rightLetters("bcd") == 0 && rightLetters("acb") == 2)
    let from = now(); wait(20); let took = now() - from
    be("waiting is exact", took >= 20 && took < 40, String(format: "20 ms took %.2f", took))
    be("a press that took too long isn't counted", Hands.kept(41, 40) && Hands.kept(3.9, 0) && !Hands.kept(20, 5))
    be("a click that came late counts under its real time", Bench.delay(meant: 0, real: 230) == 230 && Bench.delay(meant: 200, real: 206) == 200 && Bench.delay(meant: 20, real: 34) == 30)
    let doubles = ["double.gap.uncounted", "double.gap.counted", "double.far.uncounted", "double.far.counted"], half = Results(), order = half.turns(doubles, "raw")
    for (i, t) in order.prefix(10).enumerated() { half.tried(t, pauses: [(30, 31), (t.x, i == 0 ? t.x + 70 : t.x + 1)], arrived: 1) }
    be("a try that came later than meant is left out and noted", left(half) == 1 && doubles.reduce(0) { $0 + tries(half, $1, each: 1) } == 9)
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
    Hands.insideWindow = "kit"; windows.forget(); Hands.click(CGPoint(x: windows.places["raw"]!.minX - 8, y: windows.middle("raw").y), hold: 30); wait(200)
    be("a click beside it is none", windows.seen("up").isEmpty)
    windows.forget(); Hands.click(windows.middle("raw"), hold: 10); wait(20); Hands.click(windows.middle("raw"), hold: 10, clicks: 2); wait(200)
    be("double click is seen as one", windows.seen("down", "raw").compactMap { $0["n"] as? Int } == [1, 2])
    let a = windows.ask(["do": "look"], "look"); Hands.click(windows.middle("count"), hold: 30); wait(250); let b = windows.ask(["do": "look"], "look"), c = windows.ask(["do": "look"], "look")
    let marks = [a, b, c].map { $0?["mark"] as? String ?? "none" }
    be("a changed picture shows, the same one doesn't", !marks.contains("none") && marks[0] != marks[1] && marks[1] == marks[2], (b?["ms"] as? Double).map { String(format: "one look %.1f ms", $0) } ?? "")
    windows.ask(["do": "clear"], "clear"); windows.ask(["do": "focus"], "focus"); windows.forget(); let from8 = now(); wait(20); let pauses = Hands.letters(8, every: 10, after: 20, from: from8); wait(300)
    be("eight letters arrive", windows.seen("text", "text").last?["right"] as? Int == 8)
    be("the pauses before and between them are told", pauses.map(\.meant) == [20, 10, 10, 10, 10, 10, 10, 10] && pauses.allSatisfy { $0.real > $0.meant - 0.01 })
    windows.ask(["do": "clear"], "clear"); windows.forget(); Hands.click(windows.middle("sheet"), hold: 30)
    if let line = windows.next(1500, "sheet") {
        windows.learn(line); wait(700); if let l = windows.ask(["do": "places"], "places") { windows.learn(l) }
        Hands.insideWindow = "sheet"; Hands.click(windows.middle("ok"), hold: 30); be("the button of a sheet", windows.next(1500, "click", "ok") != nil); Hands.insideWindow = "kit"
    } else { be("a sheet opens", false) }
    windows.ask(["do": "clear"], "clear"); wait(200)
    for _ in 0..<3 { bench.hold("appkit", "a", window: "kit") }; bench.gap("appkit", "a", "b", window: "kit")
    let plain = results.plain()
    /// Every try is either counted or noted as one whose time wasn't kept.
    func tries(_ r: Results, _ habit: String, each: Int) -> Int { (r.plain()["counts"] as! [[String: Any]]).filter { $0["habit"] as? String == habit }.reduce(0) { $0 + ($1["sent"] as! Int) } / each }
    func left(_ r: Results) -> Int { (r.plain()["notes"] as! [[String: Any]]).reduce(0) { $0 + ($1["times"] as! Int) } }
    let all = Bench.holds.count * 3 + Bench.gaps.count * 2, played = tries(results, "click.hold", each: 1) + tries(results, "click.gap.other", each: 2) + tries(results, "click.gap.same", each: 2)
    be("every try of a pass is counted or noted", played + left(results) == all, "\(played) counted, \(left(results)) left out")
    be("the result can be written", json(plain).count > 100 && (json(thisMac()).contains("cores")))
    let sheets = Results(); Bench(results: sheets, windows: windows).sheets()
    be("a sheet is opened and clicked for every value", tries(sheets, "sheet.click", each: 1) == Bench.delays.count && (sheets.plain()["counts"] as! [[String: Any]]).contains { $0["arrived"] as? Int ?? 0 > 0 }, json(sheets.plain()["counts"]!))
    // A fault that the measuring must find: nothing arrives any more.
    let gone = Results(); Bench(results: gone, windows: windows).hold("appkit", "nothing", window: "kit")
    be("lost clicks are counted as lost", (gone.plain()["counts"] as! [[String: Any]]).allSatisfy { $0["arrived"] as? Int == 0 } && tries(gone, "click.hold", each: 1) + left(gone) == Bench.holds.count)
    print(wrong == 0 ? "All right." : "\(wrong) wrong."); return wrong == 0
}
