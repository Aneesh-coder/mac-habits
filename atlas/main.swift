import AppKit

/* The hand and the eye of the atlas. One order a line in, one answer a line out, both JSON: {"n": 7, "do": "click", "ref": 12} → {"n": 7, "at": 5123.4}.
   It decides nothing. walk.js knows what is to be done, listens, and ends this program when it hangs. Without an order it does nothing, and it ends when nobody gives any more. */
setvbuf(stdout, nil, _IOLBF, 0)
// What looks goes before what keeps the Mac busy, and an app that doesn't answer is waited for one second, not the usual six.
pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE, 0); keepAwake()
_ = NSApplication.shared
AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), 1); Pixels.allowed = CGPreflightScreenCaptureAccess()

func take(_ o: [String: Any]) -> [String: Any] {
    func number(_ name: String, _ usual: Double) -> Double { (o[name] as? NSNumber)?.doubleValue ?? usual }
    func text(_ name: String) -> String { o[name] as? String ?? "" }
    let roots = o["roots"] as? [[String: Any]] ?? [], pid = pid_t((o["pid"] as? NSNumber)?.int32Value ?? 0)
    func one(_ name: String, _ all: [AXUIElement]) -> AXUIElement? { (o[name] as? NSNumber).flatMap { all.indices.contains($0.intValue) ? all[$0.intValue] : nil } }
    // Asking what is allowed harms nobody. Everything else opens, clicks or reads other apps.
    if text("do") == "hello" { return ["rights": rights(), "mac": thisMac()] }
    guard forTests() else { return ["error": "this Mac isn't there for tests"] }
    switch text("do") {
    case "open": return Act.open(text("app"), o["files"] as? [String] ?? [], limit: number("limit", 20_000))
    case "url": let t = now(); return URL(string: text("url")).map { NSWorkspace.shared.open($0) } == true ? ["at": t] : ["error": "could not be opened"]
    case "who": return ["pid": Act.pid(text("app")).map { Int($0) } ?? NSNull()]
    case "bars": return ["bars": Act.bars(limit: number("limit", 6000))]
    case "front":
        let was = Tree.read(Tree.app(pid), "AXFrontmost") as? Bool == true; return ["was": was, "front": was || Tree.raise(pid)]
    case "quit": return Act.quit(pid)
    case "settle": return Look.settle(roots, from: number("from", now()), before: o["before"] as? String, quiet: number("quiet", 400), patience: number("patience", 1500), least: number("least", 0), limit: number("limit", 8000))
    case "mark": return ["mark": Look.mark(Look.tops(roots)).mark]
    case "read": return Look.read(Look.tops(roots), most: Int(number("most", 1800)), each: Int(number("each", 80)), limit: number("limit", 6000))
    case "menus": return Look.menus(pid, apple: o["apple"] as? Bool == true, limit: number("limit", 5000))
    case "screen": return ["windows": onScreen()]
    case "picture":
        let p = o["place"] as? [Double] ?? [], all = NSScreen.screens.first?.frame ?? .zero
        return picture(text("file"), p.count == 4 ? CGRect(x: p[0], y: p[1], width: p[2], height: p[3]).intersection(all) : all, wide: Int(number("wide", 800)))
    case "keys": return Act.chord(text("keys"))
    case "type": return Act.type(text("text"), every: number("every", 24))
    // For explore/: a page from the order until it stands still, and several actions with exact pauses.
    case "clock": return ["at": now()]
    case "load": return Page.load(o, pid)
    case "links": return Page.links(pid, limit: number("limit", 5000))
    case "steps": return Steps.run(o["steps"] as? [[String: Any]] ?? [], watch: one("watch", Look.refs), pid: pid, roots: roots, quiet: number("quiet", 350), patience: number("patience", 900), limit: number("limit", 4000), menu: o["menu"] as? Bool == true, anyway: o["anyway"] as? Bool == true)
    case "choose":
        guard let item = one("ref", Look.items) else { return ["error": "no such menu item"] }
        let did = Act.perform(item, "AXPress"); return ["at": did.at, "code": did.code()]
    case "press":
        guard let e = one("ref", Look.refs) else { return ["error": "no such element"] }
        let did = Act.perform(e, text("action").isEmpty ? "AXPress" : text("action")); return ["at": did.at, "code": did.code()]
    case "click":
        guard let e = one("ref", Look.refs) else { return ["error": "no such element"] }
        guard let p = Act.middle(e), Act.onAScreen(p) else { return ["error": "not on the screen"] }
        let under = Act.under(e, p); return ["under": under, "at": Act.click(p, right: o["right"] as? Bool == true, twice: o["twice"] as? Bool == true)]
    case "try":
        guard let e = one("ref", Look.refs) else { return ["error": "no such element"] }
        return Act.attempt(e, one("watch", Look.refs) ?? e, action: o["action"] as? String, menu: o["menu"] as? Bool == true, limit: number("limit", 1500))
    default: return ["error": "unknown order"]
    }
}
while let line = readLine() {
    guard let order = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any] else { continue }
    // What macOS says about running apps stands still while no run loop turns.
    RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.001))
    var answer = autoreleasepool { take(order) }; answer["n"] = order["n"]
    print(json(JSONSerialization.isValidJSONObject(answer) ? answer : ["n": order["n"] as? Int ?? 0, "error": "the answer could not be written"]))
}
